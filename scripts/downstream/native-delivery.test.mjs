import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {planDelivery,invocationId,verifyBuildJobs,acceptanceStatus,channelAcceptance,historicalMetadata,requireChannelIdentity,requirePreviousChannel,verifyCopyPreview} from './native-delivery.mjs';
const source='a'.repeat(40), base={source,current:source,actor:'owner',trigger:'owner',owner:'owner',protectedRef:true,event:'push',transition:false,channel:{},exact:null};
test('bootstrap, retry and ordinary delivery distinguish absent and incomplete channels',()=>{
  const exact={source,digest:'sha256:'+'1'.repeat(64),platform_digest:'sha256:'+'2'.repeat(64),config:'sha256:'+'3'.repeat(64)};
  const prior={...exact,source:'b'.repeat(40)};
  assert.equal(planDelivery({...base,channel:prior,acceptance:'unavailable'}),'build');
  assert.equal(planDelivery({...base,channel:prior,exact,acceptance:'accepted'}),'reuse');
  assert.equal(planDelivery({...base,transition:true,channel:null}),'validate');
  const bootstrap={...base,event:'workflow_dispatch',purpose:'bootstrap',transition:true,channel:null};
  assert.equal(planDelivery(bootstrap),'build');
  assert.equal(planDelivery({...bootstrap,exact,acceptance:'incomplete'}),'reuse');
  assert.equal(planDelivery({...bootstrap,purpose:'retry',exact,acceptance:'incomplete'}),'reuse');
  assert.equal(planDelivery({...bootstrap,channel:exact,exact,acceptance:'incomplete'}),'reuse');
  assert.equal(planDelivery({...base,event:'workflow_dispatch',purpose:'retry',channel:exact,exact,acceptance:'incomplete'}),'reuse');
  assert.throws(()=>planDelivery({...bootstrap,exact,acceptance:'accepted'}));
  assert.throws(()=>planDelivery({...bootstrap,exact,acceptance:'unavailable'}));
  assert.throws(()=>planDelivery({...bootstrap,channel:exact,exact,acceptance:'accepted'}));
  assert.throws(()=>planDelivery({...base,channel:null}));
  assert.throws(()=>planDelivery({...base,event:'workflow_dispatch',purpose:'retry',channel:null,exact}));
  assert.throws(()=>planDelivery({...base,channel:prior,acceptance:'incomplete'}));
  assert.throws(()=>planDelivery({...base,channel:exact,exact:{...exact,digest:'wrong'},acceptance:'accepted'}));
  assert.throws(()=>planDelivery({...base,attempt:'2'}));
});
test('stale, unprotected, untrusted, or unsupported events cannot publish',()=>{
  for(const change of [{current:'b'.repeat(40)},{protectedRef:false},{actor:'bot'},{trigger:'other'},{event:'pull_request'},{event:'schedule'},{event:'workflow_dispatch',purpose:'validate'},{event:'workflow_dispatch',purpose:'monitor'}])
    assert.throws(()=>planDelivery({...base,...change}));
});
test('native provenance binds exact subject and single invocation',()=>{
  const digest='sha256:'+'b'.repeat(64);
  const statement={predicateType:'https://slsa.dev/provenance/v1',subject:[{name:'ghcr.io/borotj/nootion',digest:{sha256:digest.slice(7)}}],
    predicate:{runDetails:{metadata:{invocationId:'https://github.com/borotj/Nootion/actions/runs/10/attempts/1'}}}};
  assert.deepEqual(invocationId([{verificationResult:{statement}}],digest),{run:'10',attempt:'1'});
  assert.throws(()=>invocationId([{verificationResult:{statement}}],'sha256:'+'c'.repeat(64)));
  assert.throws(()=>invocationId([],digest));
});
test('native reuse requires original successful jobs, not historical artifact retention',()=>{
  const r={run:{id:10,run_attempt:1,head_sha:source,head_branch:'develop',path:'.github/workflows/ci.yml',
    repository:{full_name:'borotj/Nootion'},event:'push'},source,runId:'10',attempt:'1',
    jobs:[{name:'test',conclusion:'success'},{name:'delivery',conclusion:'success'}],
    artifacts:['audit-1','image-security-1'].map(name=>({name,expired:false,size_in_bytes:1,workflow_run:{id:10,head_sha:source}}))};
  verifyBuildJobs(r);
  assert.throws(()=>verifyBuildJobs({...r,jobs:r.jobs.slice(0,1)}));
  verifyBuildJobs({...r,artifacts:[]});
  verifyBuildJobs({...r,artifacts:r.artifacts.map(a=>({...a,expired:true}))});
  assert.throws(()=>verifyBuildJobs({...r,run:{...r.run,head_sha:'b'.repeat(40)}}));
});

test('concurrent channel changes and nonidentical root copies stop',()=>{
  const identity={digest:'sha256:'+'b'.repeat(64),platform_digest:'sha256:'+'c'.repeat(64),config:'sha256:'+'d'.repeat(64),source};
  requirePreviousChannel(null,'');
  requirePreviousChannel(identity,identity.digest);
  assert.throws(()=>requirePreviousChannel(identity,''));
  assert.throws(()=>requirePreviousChannel(null,identity.digest));
  requireChannelIdentity({...identity},identity);
  for(const key of Object.keys(identity))assert.throws(()=>requireChannelIdentity({...identity,[key]:'wrong'},identity));
  const raw=Buffer.from('{"schemaVersion":2}');
  const digest='sha256:'+createHash('sha256').update(raw).digest('hex');
  verifyCopyPreview(raw,digest);
  verifyCopyPreview(Buffer.concat([raw,Buffer.from('\n')]),digest);
  assert.throws(()=>verifyCopyPreview(Buffer.from('{"schemaVersion":2,"manifests":[]}'),digest));
});

test('historical acceptance is never invented from absent or failed runs',()=>{
  const jobs=['test','delivery','verify','channel'].map(name=>({name,conclusion:'success'}));
  assert.equal(acceptanceStatus([]),'unavailable');
  assert.equal(acceptanceStatus([{run:{conclusion:'failure'},jobs}]),'incomplete');
  assert.equal(acceptanceStatus([{run:{conclusion:'success'},jobs}]),'accepted');
  assert.equal(acceptanceStatus([{run:{conclusion:'success'},jobs:jobs.slice(2)}]),'incomplete');
  assert.equal(acceptanceStatus([{run:{conclusion:'success'},jobs:[{name:'delivery',conclusion:'skipped'}]}]),'unavailable');
});

test('historical attempt or job absence is unavailable, not acceptance or an outage waiver',()=>{
  const prior='b'.repeat(40);
  const channel={source:prior};
  const run={id:10,run_attempt:1,head_sha:prior,head_branch:'develop',path:'.github/workflows/ci.yml',
    repository:{full_name:'borotj/Nootion'},event:'push',status:'completed',conclusion:'success'};
  const absent=endpoint=>Object.assign(Error('gh failed'),{status:1,stderr:'gh: Not Found (HTTP 404)\n',
    stdout:JSON.stringify({message:'Not Found',status:'404',documentation_url:'https://docs.github.com/rest/actions/'+endpoint})});
  const list=records=>path=>[{workflow_runs:path.endsWith('event=push')?records:[]}];
  const missingJobs=()=>{throw absent('workflow-jobs#list-jobs-for-a-workflow-run-attempt');};
  const missingAttempt=()=>{throw absent('workflow-runs#get-a-workflow-run-attempt');};
  for(const [record,read] of [[run,missingJobs],[{...run,run_attempt:2},missingAttempt]]){
    const acceptance=channelAcceptance(prior,read,list([record]));
    assert.equal(acceptance,'unavailable');
    assert.equal(planDelivery({...base,channel,acceptance}),'build');
  }
  const jobs=['test','delivery','verify','channel'].map(name=>({name,conclusion:'success'}));
  assert.equal(channelAcceptance(prior,()=>({total_count:4,jobs}),list([run])),'accepted');
  assert.equal(channelAcceptance(prior,()=>({total_count:4,jobs}),list([{...run,conclusion:'failure'}])),'incomplete');
  assert.throws(()=>channelAcceptance(prior,()=>({total_count:5,jobs}),list([run])));
  assert.throws(()=>channelAcceptance(prior,()=>({total_count:4,jobs}),list([{...run,head_sha:source}])));
  for(const error of [
    Object.assign(absent('workflow-runs'),{stderr:'gh: Forbidden (HTTP 403)'}),
    Object.assign(absent('workflow-runs'),{stderr:'gh: Server Error (HTTP 500)'}),
    Object.assign(absent('workflow-runs'),{stdout:'not JSON'}),
    Object.assign(absent('workflow-runs'),{stdout:'{"message":"Not Found","status":"404"}'}),
    Object.assign(absent('workflow-runs'),{code:'ETIMEDOUT',status:null})
  ])assert.throws(()=>channelAcceptance(prior,()=>{throw error;},list([run])));
  for(const invalid of [null,[],false,'not an object'])
    assert.throws(()=>channelAcceptance(prior,()=>invalid,list([run])));
  assert.throws(()=>channelAcceptance(prior,missingJobs,()=>{throw absent('workflow-runs');}));
  assert.equal(historicalMetadata('historical',missingJobs),null);
  // A missing original build is never accepted by the exact-current reuse path.
  assert.throws(()=>verifyBuildJobs({run:null,jobs:[],source,runId:'10',attempt:'1'}));
});
