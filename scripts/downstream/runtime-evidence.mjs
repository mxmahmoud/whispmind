import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const fail = message => { throw Error(message); };
const need = (condition, message) => { if (!condition) fail(message); };
const digest = s => createHash('sha256').update(s).digest('hex');
const sortedUnique = (values, name) => {
  need(values.length > 0 && values.every(v => typeof v === 'string' && v.length) && new Set(values).size === values.length, 'Invalid ' + name);
  return [...values].sort();
};
const single = (lines, re, name) => {
  const matches = lines.map(l => l.match(re)).filter(Boolean);
  need(matches.length === 1, 'Missing or ambiguous ' + name);
  return matches[0][1];
};
export function normalizeRuntimeEvidence({ imageText, runtimeText, scan, source, upstream, allowFindings = false }) {
  need(/^[0-9a-f]{40}$/.test(source) && /^[0-9a-f]{40}$/.test(upstream), 'Invalid source evidence');
  const image = imageText.match(/^(sha256:[0-9a-f]{64}) ([0-9a-f]{40})\n?$/);
  need(image && image[2] === source && scan?.Metadata?.ImageID === image[1], 'Image/source mismatch');
  const cfg = scan.Metadata.ImageConfig, labels = cfg?.config?.Labels;
  need(cfg?.architecture === 'amd64' && cfg.os === 'linux' && labels?.['org.opencontainers.image.revision'] === source &&
    labels['io.nootion.upstream.revision'] === upstream && labels['org.opencontainers.image.source'] === 'https://github.com/borotj/Nootion', 'Unexpected platform or source labels');
  need(scan.ArtifactType === 'container_image' && Array.isArray(scan.Results) && scan.Results.length === 2, 'Unexpected scan evidence');
  const result = type => {
    const rs = scan.Results.filter(r => r.Type === type);
    need(rs.length === 1 && Array.isArray(rs[0].Packages) && rs[0].Packages.length > 0 &&
      (rs[0].Vulnerabilities === undefined || (Array.isArray(rs[0].Vulnerabilities) && (allowFindings || !rs[0].Vulnerabilities.length))), 'Missing or failed ' + type + ' scan');
    return rs[0].Packages;
  };
  const lines = runtimeText.trimEnd().split('\n');
  const alpine = single(lines, /^VERSION_ID="?([0-9.]+)"?$/, 'Alpine version');
  need(lines.includes('ID=alpine') && scan.Metadata.OS?.Family === 'alpine' && scan.Metadata.OS.Name === alpine, 'OS evidence mismatch');
  const apk = sortedUnique(lines.filter(l => /^[A-Za-z0-9][A-Za-z0-9+_.-]*-[0-9][A-Za-z0-9._+~-]*-r[0-9]+$/.test(l)), 'APK inventory');
  const scannedApk = sortedUnique(result('alpine').map(p => {
    need(typeof p.Name === 'string' && typeof p.Version === 'string' && p.Arch === 'x86_64', 'Invalid APK identity');
    return p.Name + '-' + p.Version;
  }), 'scanned APK inventory');
  need(JSON.stringify(apk) === JSON.stringify(scannedApk), 'Runtime and scanned APK inventories differ');
  const nodePackages = sortedUnique(result('node-pkg').map(p => {
    need([p.Name, p.Version, p.FilePath, p.Identifier?.PURL].every(v => typeof v === 'string' && v.length), 'Invalid Node package identity');
    return JSON.stringify([p.Name, p.Version, p.FilePath, p.Identifier.PURL]);
  }), 'Node package identities');
  const ocr = {};
  for (const path of ['/usr/bin/tesseract', '/usr/share/tessdata/eng.traineddata', '/usr/share/tessdata/fra.traineddata']) {
    const matches = lines.filter(l => l.endsWith('  ' + path));
    need(matches.length === 1 && /^[0-9a-f]{64} {2}/.test(matches[0]), 'Missing OCR fingerprint');
    ocr[path] = matches[0].slice(0, 64);
  }
  const loader = sortedUnique(lines.filter(l => /^\s*\S+.*\(0x[0-9a-f]+\)$/.test(l)).map(l => l.trim().replace(/\s*\(0x[0-9a-f]+\)$/, '')), 'OCR linked libraries');
  const compile = sortedUnique(lines.filter(l => l.includes('compile_options:')).map(l => {
    const m = l.match(/^\s*\{ compile_options: '([A-Za-z0-9_.=+-]+)' \},?$/);
    need(m, 'Invalid SQLite compile option'); return m[1];
  }), 'SQLite compile options');
  const facts = { alpine, apk_count: apk.length, apk_sha256: digest(apk.join('\n') + '\n'),
    node_count: nodePackages.length, node_packages_sha256: digest(nodePackages.join('\n') + '\n'),
    ocr_version: single(lines, /^tesseract ([0-9.]+)$/, 'OCR version'), ocr,
    ocr_linkage_sha256: digest(loader.join('\n') + '\n'),
    node_version: single(lines, /^(v[0-9]+\.[0-9]+\.[0-9]+)$/, 'Node version'),
    openssl: single(lines, /^([0-9]+\.[0-9]+\.[0-9]+)$/, 'OpenSSL version'),
    embedded_sqlite: single(lines, /^\{ version: '([0-9.]+)' \}$/, 'SQLite version'),
    sqlite_compile_sha256: digest(compile.join('\n') + '\n') };
  return { source_sha: source, upstream_sha: upstream, image_id: image[1], runtime: facts, runtime_sha256: digest(JSON.stringify(facts)) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, source, upstream] = process.argv.slice(2);
  const read = name => readFileSync(join(dir, name), 'utf8');
  console.log(JSON.stringify(normalizeRuntimeEvidence({ imageText: read('image.txt'), runtimeText: read('runtime.txt'), scan: JSON.parse(read('trivy.json')), source, upstream, allowFindings: process.argv.includes('--allow-findings') }), null, 2));
}
