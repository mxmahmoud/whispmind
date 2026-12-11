import test from 'node:test';
import assert from 'node:assert/strict';
import { knownExploited, auditFindings, imageFindings, evaluate } from './native-security.mjs';
const id = 'CVE-2026-12345';
const f = { scanner:'image:alpine',id,component:'fixture',version:'1-r0',severity:'HIGH',fixed:false,aliases:[],known:false };
const run = (x,kev=[],exceptions=[],strict=false) => evaluate([x],new Set(kev),exceptions,strict)[0].disposition;
test('policy precedence and strict transition',()=>{
  assert.equal(run(f),'monitor');
  assert.equal(run(f,[],[],true),'block');
  assert.equal(run({...f,fixed:true}),'block');
  assert.equal(run({...f,fixed:null}),'block');
  assert.equal(run({...f,severity:'CRITICAL'}),'block');
  assert.equal(run({...f,severity:'LOW'},[id]),'block');
  assert.equal(run({...f,severity:'LOW',known:true}),'block');
  assert.equal(run({...f,severity:'UNKNOWN'}),'block');
  assert.equal(run({...f,severity:'MEDIUM'}),'monitor');
});
test('exceptions bind finding, fix state, exploitation and installed version',()=>{
  const x = {...f,fixed:true};
  const e = {...x,exploited:false,evidence:'synthetic review',restriction:'synthetic scope',
    approval:'https://github.com/borotj/Nootion/issues/2#issuecomment-1'};
  assert.equal(run(x,[],[e]),'accepted-exception');
  assert.equal(run(x,[id],[e]),'block');
  assert.equal(run({...x,version:'2-r0'},[],[e]),'block');
  assert.equal(run(x,[],[e],true),'block');
  assert.throws(()=>run(x,[],[{...e,version:'*'}]));
});
test('invalid or inconsistent audit and KEV data fail closed',()=>{
  const feed = {catalogVersion:'fixture',dateReleased:'2026-01-01',count:1,vulnerabilities:[{cveID:id}]};
  assert.ok(knownExploited(feed).has(id));
  assert.throws(()=>knownExploited({...feed,count:2}));
  const report = {advisories:{},metadata:{vulnerabilities:{info:0,low:0,moderate:0,high:0,critical:0}}};
  assert.deepEqual(auditFindings(report,0),[]);
  assert.throws(()=>auditFindings(report,1));
  assert.throws(()=>auditFindings({...report,error:'registry unavailable'},0));
  const advisory = {id:123,module_name:'fixture',severity:'high',cves:[id],patched_versions:'<0.0.0',findings:[{version:'1',paths:['fixture']}]};
  const r = {...report,advisories:{123:advisory},metadata:{vulnerabilities:{...report.metadata.vulnerabilities,high:1}}};
  assert.equal(auditFindings(r,1)[0].fixed,false);
  assert.throws(()=>auditFindings({...r,advisories:{}},1));
  assert.throws(()=>auditFindings({...r,metadata:{vulnerabilities:{...report.metadata.vulnerabilities,low:1}}},1));
});
test('image report requires both inventories and preserves every severity',()=>{
  const s = {ArtifactType:'container_image',Metadata:{ImageID:'sha256:'+'a'.repeat(64)},Results:[
    {Type:'alpine',Packages:[{}],Vulnerabilities:[{VulnerabilityID:id,PkgName:'fixture',InstalledVersion:'1',Severity:'LOW'}]},
    {Type:'node-pkg',Packages:[{}]}]};
  assert.equal(imageFindings(s)[0].severity,'LOW');
  assert.throws(()=>imageFindings({...s,Results:s.Results.slice(0,1)}));
  assert.throws(()=>imageFindings({...s,Results:[{...s.Results[0],Vulnerabilities:{}},s.Results[1]]}));
});

test('Trivy status and fixed version jointly determine native HIGH disposition',()=>{
  const finding={VulnerabilityID:id,PkgName:'fixture',InstalledVersion:'1',Severity:'HIGH'};
  const scan=v=>({ArtifactType:'container_image',Metadata:{ImageID:'sha256:'+'a'.repeat(64)},Results:[
    {Type:'alpine',Packages:[{}],Vulnerabilities:[{...finding,...v}]},{Type:'node-pkg',Packages:[{}]}]});
  for(const [fields,fixed,disposition] of [
    [{Status:'affected'},false,'monitor'],
    [{Status:'affected',FixedVersion:''},false,'monitor'],
    [{Status:'will_not_fix'},false,'monitor'],
    [{Status:'fix_deferred'},false,'monitor'],
    [{Status:'fixed',FixedVersion:'2'},true,'block'],
    [{},null,'block'],
    [{FixedVersion:'2'},null,'block'],
    [{Status:'fixed'},null,'block'],
    [{Status:'affected',FixedVersion:'2'},null,'block'],
    [{Status:'affected',FixedVersion:' '},null,'block'],
    [{Status:'unknown'},null,'block'],
    [{Status:'under_investigation'},null,'block'],
    [{Status:'not_affected'},null,'block'],
    [{Status:'end_of_life'},null,'block'],
    [{Status:'unrecognized'},null,'block']
  ]){
    const normalized=imageFindings(scan(fields))[0];
    assert.equal(normalized.fixed,fixed,JSON.stringify(fields));
    assert.equal(run(normalized),disposition);
    assert.equal(run(normalized,[],[],true),'block');
    assert.equal(run(normalized,[id]),'block');
  }
  assert.throws(()=>imageFindings(scan({Status:'affected',FixedVersion:3})));
  assert.throws(()=>imageFindings(scan({Status:null})));
  assert.throws(()=>imageFindings(scan({Status:2})));
});
