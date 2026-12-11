import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRuntimeEvidence } from './runtime-evidence.mjs';
const source = 'a'.repeat(40), upstream = 'b'.repeat(40), image = 'sha256:' + 'c'.repeat(64);
function fixture() {
  const runtimeText = [
    'ID=alpine', 'VERSION_ID=3.24.4', 'fixture-1.0-r0', 'tesseract 5.5.2',
    'd'.repeat(64) + '  /usr/bin/tesseract',
    'e'.repeat(64) + '  /usr/share/tessdata/eng.traineddata',
    'f'.repeat(64) + '  /usr/share/tessdata/fra.traineddata',
    'libfixture => /usr/lib/libfixture (0x1234)', 'v26.13.1', '3.5.9',
    "{ version: '3.54.1' }", "{ compile_options: 'COMPILER=gcc-15.2.0' }"
  ].join('\n') + '\n';
  return { source, upstream, imageText: image + ' ' + source + '\n', runtimeText,
    scan: { ArtifactType: 'container_image', Metadata: { ImageID: image, OS: { Family: 'alpine', Name: '3.24.4' },
      ImageConfig: { architecture: 'amd64', os: 'linux', config: { Labels: { 'org.opencontainers.image.revision': source,
        'io.nootion.upstream.revision': upstream, 'org.opencontainers.image.source': 'https://github.com/borotj/Nootion' } } } },
      Results: [{ Type: 'alpine', Packages: [{ Name: 'fixture', Version: '1.0-r0', Arch: 'x86_64' }] },
        { Type: 'node-pkg', Packages: [{ Name: 'fixture', Version: '1.0', FilePath: 'app/fixture/package.json', Identifier: { PURL: 'pkg:npm/fixture@1.0' } }] }] } };
}
test('normalizes exact inventory while ignoring randomized loader addresses', () => {
  const input = fixture(), expected = normalizeRuntimeEvidence(input);
  assert.equal(expected.runtime.apk_count, 1);
  assert.equal(expected.runtime.node_count, 1);
  assert.equal(normalizeRuntimeEvidence({ ...input, runtimeText: input.runtimeText.replace('0x1234', '0x5678') }).runtime_sha256, expected.runtime_sha256);
  for (const text of [input.runtimeText.replace('d'.repeat(64), '1'.repeat(64)), input.runtimeText.replace('gcc-15.2.0','gcc-15.3.0')]) {
    assert.notEqual(normalizeRuntimeEvidence({ ...input, runtimeText: text }).runtime_sha256, expected.runtime_sha256);
  }
  input.scan.Results[1].Packages[0].Version = '1.1';
  assert.notEqual(normalizeRuntimeEvidence(input).runtime_sha256, expected.runtime_sha256);
});
test('rejects source, platform, APK mismatch, missing evidence and findings', () => {
  for (const change of [
    i => i.imageText = 'sha256:' + '1'.repeat(64) + ' ' + source,
    i => i.scan.Metadata.ImageConfig.architecture = 'arm64',
    i => i.runtimeText = i.runtimeText.replace('fixture-1.0-r0','fixture-1.1-r0'),
    i => i.scan.Results.pop(),
    i => i.scan.Results[0].Vulnerabilities = [{ Severity: 'HIGH' }],
    i => i.runtimeText = i.runtimeText.replace('d'.repeat(64), ''),
    i => i.scan.Results[1].Packages[0].FilePath = ''
  ]) {
    const i = fixture(); change(i); assert.throws(() => normalizeRuntimeEvidence(i));
  }
});

test('native evidence normalization permits findings only after separate policy evaluation', () => {
  const input = fixture();
  input.scan.Results[0].Vulnerabilities = [{Severity:'LOW'}];
  assert.throws(() => normalizeRuntimeEvidence(input));
  assert.equal(normalizeRuntimeEvidence({...input,allowFindings:true}).runtime.apk_count,1);
});
