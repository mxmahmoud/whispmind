// One policy for complete native production audit and image scan reports.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const need = (condition, message) => { if (!condition) throw Error(message); };
const text = v => typeof v === 'string' && v.trim().length > 0;
const cve = /^CVE-\d{4}-\d{4,}$/;
const ghsa = /^GHSA-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}$/i;
const severity = v => {
  need(text(v), 'Missing severity');
  const s = v.toUpperCase().replace(/^MODERATE$/, 'MEDIUM');
  need(['UNKNOWN','INFO','LOW','MEDIUM','HIGH','CRITICAL'].includes(s), 'Invalid severity');
  return s;
};
export function knownExploited(feed) {
  need(text(feed?.catalogVersion) && Number.isFinite(Date.parse(feed.dateReleased)) &&
    Number.isInteger(feed.count) && feed.count > 0 && Array.isArray(feed.vulnerabilities) &&
    feed.vulnerabilities.length === feed.count, 'Invalid KEV feed');
  const ids = feed.vulnerabilities.map(v => v?.cveID);
  need(ids.every(id => cve.test(id)) && new Set(ids).size === ids.length, 'Invalid KEV identifiers');
  return new Set(ids);
}
export function auditFindings(report, exit) {
  need(report && !report.error && !report.message && report.advisories &&
    typeof report.advisories === 'object' && !Array.isArray(report.advisories) &&
    report.metadata?.vulnerabilities && [0,1].includes(exit), 'Production audit failed or returned invalid JSON');
  const counts = report.metadata.vulnerabilities;
  const levels = ['info','low','moderate','high','critical'];
  need(levels.every(s => Number.isSafeInteger(counts[s]) && counts[s] >= 0),
    'Invalid production audit summary');
  const entries = Object.values(report.advisories);
  need((entries.length > 0) === levels.some(s => counts[s] > 0) &&
    (exit === 0 || entries.length > 0), 'Inconsistent audit exit or summary');
  for (const level of levels) {
    const normalized = severity(level);
    need((counts[level] > 0) === entries.some(a => severity(a.severity) === normalized),
      'Inconsistent audit severity summary');
  }
  return entries.flatMap(a => {
    const id = a.github_advisory_id || a.url?.match(/GHSA-[a-z0-9-]+/i)?.[0] || String(a.id ?? '');
    need(text(id) && text(a.module_name) && Array.isArray(a.findings) && a.findings.length > 0 &&
      (a.cves === undefined || Array.isArray(a.cves) && a.cves.every(x => cve.test(x))), 'Invalid production advisory');
    // pnpm 10 legacy endpoint uses <0.0.0 for no fix; null is also explicit no fix.
    const fixed = a.patched_versions === null || a.patched_versions === '<0.0.0' ? false :
      text(a.patched_versions) ? true : null;
    return a.findings.map(f => {
      need(text(f.version) && Array.isArray(f.paths) && f.paths.length > 0, 'Missing installed advisory version');
      return { scanner: 'audit', id, component: a.module_name, version: f.version,
        severity: severity(a.severity), fixed, aliases: a.cves || [], known: a.known_exploited === true };
    });
  });
}
export function imageFindings(scan) {
  need(scan?.ArtifactType === 'container_image' && /^sha256:[a-f0-9]{64}$/.test(scan.Metadata?.ImageID || '') &&
    Array.isArray(scan.Results) && scan.Results.length === 2, 'Invalid image scan');
  return ['alpine','node-pkg'].flatMap(type => {
    const results = scan.Results.filter(r => r.Type === type);
    need(results.length === 1 && Array.isArray(results[0].Packages) && results[0].Packages.length > 0,
      'Missing image package inventory: ' + type);
    const vulnerabilities = results[0].Vulnerabilities;
    need(vulnerabilities === undefined || Array.isArray(vulnerabilities), 'Invalid image vulnerabilities');
    return (vulnerabilities || []).map(v => {
      need([v.VulnerabilityID,v.PkgName,v.InstalledVersion].every(text), 'Invalid image finding identity');
      need((v.FixedVersion === undefined || typeof v.FixedVersion === 'string') &&
        (v.Status === undefined || typeof v.Status === 'string'), 'Invalid fix metadata');
      // Trivy 0.69.3 emits fixed for a nonempty FixedVersion and affected
      // for an unknown advisory status with no reported fix. Missing Status
      // is not evidence that the finding is known unfixed.
      const fixed = v.Status === 'fixed' && text(v.FixedVersion) ? true :
        ['affected','will_not_fix','fix_deferred'].includes(v.Status) &&
        (v.FixedVersion === undefined || v.FixedVersion === '') ? false : null;
      const aliases = [...(Array.isArray(v.VendorIDs) ? v.VendorIDs : []),
        ...(Array.isArray(v.References) ? v.References.flatMap(x => typeof x === 'string' ? x.match(/CVE-\d{4}-\d{4,}/g) || [] : []) : [])];
      return { scanner: 'image:' + type, id: v.VulnerabilityID, component: v.PkgName,
        version: v.InstalledVersion, severity: severity(v.Severity),
        fixed, aliases, known: v.KnownExploited === true };
    });
  });
}
const key = f => JSON.stringify([f.scanner,f.id,f.component,f.version,f.severity,f.fixed,f.exploited]);
export function evaluate(findings, kev, exceptions, strict = false, extraAliases = {}) {
  need(Array.isArray(exceptions), 'Invalid exception list');
  const seen = new Set();
  for (const e of exceptions) {
    need([e.scanner,e.id,e.component,e.version,e.severity,e.evidence,e.restriction,e.approval].every(text) &&
      typeof e.exploited === 'boolean' && (typeof e.fixed === 'boolean' || e.fixed === null) &&
      /^https:\/\/github\.com\/borotj\/Nootion\/(?:issues|pull)\/\d+#issuecomment-\d+$/.test(e.approval) &&
      ![e.id,e.component,e.version].some(s => s.includes('*')) && !seen.has(key(e)), 'Invalid or duplicate scoped exception');
    seen.add(key(e));
  }
  return findings.map(f => {
    const exploited = f.known || [f.id,...f.aliases,...(extraAliases[f.id] || [])].some(id => kev.has(id));
    const finding = {...f, exploited};
    const high = f.severity === 'HIGH' || f.severity === 'CRITICAL';
    // Strict transition cannot use new exceptions or the unfixed HIGH rule.
    const blocked = f.severity === 'UNKNOWN' || exploited || f.severity === 'CRITICAL' ||
      (high && (strict || f.fixed !== false));
    const exception = !strict && exceptions.find(e => key(e) === key(finding));
    return {...finding, disposition: blocked ? exception ? 'accepted-exception' : 'block' : 'monitor'};
  });
}
function advisoryAliases(findings) {
  const aliases = Object.create(null);
  const ids = [...new Set(findings.flatMap(f => [f.id,...f.aliases]).filter(id => ghsa.test(id)))];
  need(ids.length <= 100, 'Too many GHSA lookups for bounded review');
  for (const id of ids) {
    const advisory = JSON.parse(execFileSync('gh',['api','advisories/'+id],{encoding:'utf8',timeout:15000}));
    need(advisory.ghsa_id === id && Array.isArray(advisory.identifiers) &&
      advisory.identifiers.some(i => i.type === 'GHSA' && i.value === id), 'Invalid GHSA alias response');
    const cves = advisory.identifiers.filter(i => i.type === 'CVE').map(i => i.value);
    need(cves.every(x => cve.test(x)), 'Invalid GHSA CVE mapping');
    aliases[id] = cves;
  }
  // An image advisory may carry a GHSA alias rather than a GHSA primary ID.
  for (const f of findings) aliases[f.id] = [...new Set([...(aliases[f.id] || []),
    ...f.aliases.flatMap(id => aliases[id] || [])])];
  return aliases;
}
function main() {
  const [kind, reportPath, exitText, mode, feedPath, policyPath] = process.argv.slice(2);
  need(['audit','image'].includes(kind) && ['strict','native'].includes(mode) && /^\d+$/.test(exitText), 'Invalid policy invocation');
  const read = p => JSON.parse(readFileSync(p,'utf8'));
  const report = read(reportPath), policy = read(policyPath), kev = knownExploited(read(feedPath));
  // Strict mode admits no exceptions; native mode uses the reviewed scoped policy.
  if (mode === 'native') need(policy.native_policy && Array.isArray(policy.native_policy.exceptions), 'Native risk policy missing');
  const findings = kind === 'audit' ? auditFindings(report, Number(exitText)) :
    (need(exitText === '0','Image scanner failed'), imageFindings(report));
  const dispositions = evaluate(findings,kev,mode === 'strict' ? [] : policy.native_policy.exceptions,
    mode === 'strict',advisoryAliases(findings));
  console.log(JSON.stringify(dispositions,null,2));
  if (dispositions.some(f => f.disposition === 'block')) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (e) { console.error(e.message); process.exitCode = 2; }
}
