import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inspectManifest,requireLocalIdentity} from './registry-manifest.mjs';
const source='a'.repeat(40), leaf='application/vnd.oci.image.manifest.v1+json', index='application/vnd.oci.image.index.v1+json';
const hash=s=>'sha256:'+createHash('sha256').update(s).digest('hex');
const make=(value,mediaType)=>{const body=JSON.stringify(value);return {body,mediaType,digest:hash(body),size:Buffer.byteLength(body)};};
const cfg=make({os:'linux',architecture:'amd64',config:{Labels:{
  'org.opencontainers.image.source':'https://github.com/borotj/Nootion',
  'org.opencontainers.image.revision':source,'org.opencontainers.image.licenses':'AGPL-3.0-only'}}});
const image=make({schemaVersion:2,mediaType:leaf,config:{digest:cfg.digest,size:cfg.size},
  layers:[{digest:'sha256:'+'b'.repeat(64),size:12}]},leaf);
const descriptor={digest:image.digest,size:image.size,mediaType:leaf,platform:{os:'linux',architecture:'amd64'}};
const root=make({schemaVersion:2,mediaType:index,manifests:[descriptor]},index);
const ok=m=>new Response(m.body,{headers:{'content-type':m.mediaType||'application/json','docker-content-digest':m.digest}});
const absent=()=>new Response(JSON.stringify({errors:[{code:'MANIFEST_UNKNOWN',message:'manifest unknown'}]}),{status:404});
const mock=(entries={})=>async url=>{
  if(url.includes('/token?'))return new Response(JSON.stringify({token:'fixture'}));
  const ref=url.split('/').at(-1), value=entries[ref];
  return value instanceof Response ? value : value ? ok(value) : absent();
};
test('exact tag, channel and immutable digest identify same root and runtime',async()=>{
  for(const ref of ['develop-'+source,'develop',root.digest]){
    const r=await inspectManifest(ref,mock({[ref]:root,[image.digest]:image,[cfg.digest]:cfg}));
    assert.deepEqual(r,{digest:root.digest,platform_digest:image.digest,config:cfg.digest,source});
  }
  const r=await inspectManifest('develop-'+source,mock({['develop-'+source]:image,[cfg.digest]:cfg}));
  assert.equal(r.digest,image.digest);
});
test('only explicit complete-negotiation absence permits initialization',async()=>{
  assert.equal(await inspectManifest('develop',mock()),null);
  await assert.rejects(inspectManifest(root.digest,mock()),/request failed/);
  const ambiguous=new Response(JSON.stringify({errors:[{code:'MANIFEST_UNKNOWN',message:'unsupported media'}]}),{status:404});
  await assert.rejects(inspectManifest('develop',mock({develop:ambiguous})),/Ambiguous/);
});
test('rejects source, unexpected descriptor, root and config mismatch',async()=>{
  await assert.rejects(inspectManifest('develop-'+'c'.repeat(40),mock({['develop-'+'c'.repeat(40)]:image,[cfg.digest]:cfg})),/tag\/source/);
  const bad=make({schemaVersion:2,mediaType:index,manifests:[descriptor,descriptor]},index);
  await assert.rejects(inspectManifest('develop',mock({develop:bad})),/descriptor/);
  await assert.rejects(inspectManifest(root.digest,mock({[root.digest]:image})),/digest mismatch/);
  const wrong=make({os:'linux',architecture:'arm64'});
  await assert.rejects(inspectManifest('develop',mock({develop:image,[cfg.digest]:wrong})),/Configuration/);
});

test('native Docker stores may identify local images by config, root or platform digest',()=>{
  const identity={digest:root.digest,platform_digest:image.digest,config:cfg.digest};
  for(const id of Object.values(identity))requireLocalIdentity(id,identity);
  assert.throws(()=>requireLocalIdentity('sha256:'+'f'.repeat(64),identity));
  assert.throws(()=>requireLocalIdentity(cfg.digest,null));
});
