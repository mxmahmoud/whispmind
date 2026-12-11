import test from 'node:test';
import assert from 'node:assert/strict';
import {alpineSecuritySnapshot} from './vendor-security.mjs';
test('installed vendor evidence changes only for relevant origins',()=>{
  const scan={Metadata:{OS:{Family:'alpine',Name:'3.24.4'}},Results:[{Type:'alpine',Packages:[
    {SrcName:'fixture',SrcVersion:'1-r0'}]}]};
  const db=(repo,packages)=>({distroversion:'v3.24',reponame:repo,packages});
  const pkg=(name,secfixes)=>({pkg:{name,secfixes}});
  const main=db('main',[pkg('fixture',{'1-r1':['CVE-SYNTHETIC-1']}),pkg('unrelated',{'2-r0':['CVE-SYNTHETIC-2']})]);
  const community=db('community',[]);
  const first=alpineSecuritySnapshot(scan,[main,community]);
  const different=structuredClone(main);
  different.packages[1].pkg.secfixes['3-r0']=['CVE-SYNTHETIC-3'];
  assert.deepEqual(alpineSecuritySnapshot(scan,[different,community]),first);
  different.packages[0].pkg.secfixes['1-r2']=['CVE-SYNTHETIC-4'];
  assert.notDeepEqual(alpineSecuritySnapshot(scan,[different,community]),first);
  assert.throws(()=>alpineSecuritySnapshot(scan,[main]));
  assert.throws(()=>alpineSecuritySnapshot(scan,[{...main,distroversion:'v3.23'},community]));
});
