// GHCR has mutable tags. Verify actual manifest bytes, not a local tag or CLI display.
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const digestPattern = /^sha256:[a-f0-9]{64}$/;
const shaPattern = /^[a-f0-9]{40}$/;
const leafMedia = ['application/vnd.oci.image.manifest.v1+json','application/vnd.docker.distribution.manifest.v2+json'];
const indexMedia = ['application/vnd.oci.image.index.v1+json','application/vnd.docker.distribution.manifest.list.v2+json'];
const media = [...leafMedia,...indexMedia];
const registry = 'https://ghcr.io';
const repository = 'borotj/nootion';
const need = (condition,message) => { if (!condition) throw Error(message); };
const hash = bytes => 'sha256:'+createHash('sha256').update(bytes).digest('hex');
const validDigest = d => typeof d === 'string' && digestPattern.test(d);
const validDescriptor = d => validDigest(d?.digest) && Number.isSafeInteger(d?.size) && d.size > 0;
async function manifest(ref, request, token, allowMissing=false) {
  const response = await request(registry+'/v2/'+repository+'/manifests/'+ref,{
    headers:{Authorization:'Bearer '+token,Accept:media.join(', ')},redirect:'error',signal:AbortSignal.timeout(15000)});
  if (response.status === 404 && allowMissing) {
    const body = await response.json();
    need(Array.isArray(body.errors) && body.errors.length === 1 && body.errors[0]?.code === 'MANIFEST_UNKNOWN' &&
      /^manifest unknown$/i.test(body.errors[0]?.message?.trim()),'Ambiguous registry not-found response');
    return null;
  }
  need(response.ok,'Registry manifest request failed: '+response.status);
  const bytes = Buffer.from(await response.arrayBuffer()), digest = hash(bytes), data = JSON.parse(bytes.toString('utf8'));
  need(response.headers.get('docker-content-digest') === digest && (!validDigest(ref) || ref === digest),'Registry manifest digest mismatch');
  need(media.includes(data.mediaType) && data.schemaVersion === 2 &&
    response.headers.get('content-type')?.split(';')[0].trim() === data.mediaType,'Invalid manifest media type');
  return {data,digest,size:bytes.length};
}
export async function inspectManifest(ref, request=fetch) {
  need(ref === 'develop' || /^develop-[a-f0-9]{40}$/.test(ref) || validDigest(ref),'Invalid native image reference');
  // Anonymous access deliberately proves public visibility; no credentials on the read path.
  const auth = await request(registry+'/token?service=ghcr.io&scope=repository%3A'+repository+'%3Apull',
    {redirect:'error',signal:AbortSignal.timeout(15000)});
  need(auth.ok,'Public registry token unavailable: '+auth.status);
  const {token} = await auth.json();
  need(typeof token === 'string' && token.length > 0,'Missing registry token');
  const root = await manifest(ref,request,token,!validDigest(ref));
  if (!root) return null;
  let runtime = root;
  if (indexMedia.includes(root.data.mediaType)) {
    const descriptors = root.data.manifests;
    // Native GitHub provenance is separate. Only a single runnable platform is supported.
    need(Array.isArray(descriptors) && descriptors.length === 1 && validDescriptor(descriptors[0]) &&
      leafMedia.includes(descriptors[0].mediaType) && descriptors[0].platform?.os === 'linux' &&
      descriptors[0].platform?.architecture === 'amd64' && !descriptors[0].annotations?.['vnd.docker.reference.type'],
      'Unexpected index platform or descriptor set');
    const d = descriptors[0];
    runtime = await manifest(d.digest,request,token);
    need(runtime.size === d.size && runtime.data.mediaType === d.mediaType,'Runtime descriptor mismatch');
  }
  need(leafMedia.includes(runtime.data.mediaType) && validDescriptor(runtime.data.config) &&
    Array.isArray(runtime.data.layers) && runtime.data.layers.length > 0 &&
    runtime.data.layers.every(validDescriptor),'Invalid runtime manifest');
  const cfg = runtime.data.config;
  const response = await request(registry+'/v2/'+repository+'/blobs/'+cfg.digest,{
    headers:{Authorization:'Bearer '+token},redirect:'follow',signal:AbortSignal.timeout(15000)});
  need(response.ok,'Registry configuration unavailable');
  const bytes = Buffer.from(await response.arrayBuffer());
  need(bytes.length === cfg.size && hash(bytes) === cfg.digest,'Configuration digest/size mismatch');
  const config = JSON.parse(bytes.toString('utf8')), labels = config.config?.Labels;
  const source = labels?.['org.opencontainers.image.revision'];
  need(config.os === 'linux' && config.architecture === 'amd64' && shaPattern.test(source || '') &&
    labels['org.opencontainers.image.source'] === 'https://github.com/borotj/Nootion' &&
    labels['org.opencontainers.image.licenses'] === 'AGPL-3.0-only','Invalid runtime platform or OCI source identity');
  need(!ref.startsWith('develop-') || ref === 'develop-'+source,'Immutable tag/source mismatch');
  return {digest:root.digest,platform_digest:runtime.digest,config:cfg.digest,source};
}
// Docker classic reports the config digest; containerd may report the manifest digest.
// A pulled platform may report its child digest. The exact registry root is checked
// separately against the push result or previously attested immutable digest.
export function requireLocalIdentity(local,identity){
  need(validDigest(local)&&identity&&[identity.digest,identity.platform_digest,identity.config].includes(local),
    'Registry root/platform/config does not identify the tested local image');
}
async function main(){
  const [ref] = process.argv.slice(2);
  const result = await inspectManifest(ref);
  if (!result && process.argv.includes('--require')) throw Error('Required native image reference missing');
  if (process.env.EXPECTED_LOCAL_ID) requireLocalIdentity(process.env.EXPECTED_LOCAL_ID,result);
  if (process.env.GITHUB_OUTPUT) {
    const values = result || {digest:'',platform_digest:'',config:'',source:''};
    appendFileSync(process.env.GITHUB_OUTPUT,Object.entries(values).map(([k,v])=>k+'='+v+'\n').join(''));
  }
  console.log(JSON.stringify(result));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(e=>{console.error(e.message);process.exitCode=1;});
