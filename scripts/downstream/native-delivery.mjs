// Small native delivery guards. No approval envelope or manifest protocol.
import {execFileSync} from 'node:child_process';
import {appendFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {inspectManifest,requireLocalIdentity} from './registry-manifest.mjs';
const repo='borotj/Nootion', image='ghcr.io/borotj/nootion', workflow='.github/workflows/ci.yml';
const sha=/^[a-f0-9]{40}$/, digest=/^sha256:[a-f0-9]{64}$/;
const need=(v,m)=>{if(!v)throw Error(m);};
const exec=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024}).trim();
const git=(...args)=>exec('git',args);
const api=path=>JSON.parse(exec('gh',['api',path]));
// Only an already-listed historical run/attempt may disappear during retrieval.
// Never use this adapter for current build evidence or registry/provenance checks.
export function historicalMetadata(path,call=api){
  try{
    const value=call(path);
    need(value&&typeof value==='object'&&!Array.isArray(value),'Invalid historical metadata response');
    return value;
  }catch(error){
    if(error.status!==1||!/^gh: Not Found \(HTTP 404\)\s*$/.test(String(error.stderr||'').trim()))throw error;
    let body;
    try{body=JSON.parse(String(error.stdout||''));}catch{throw error;}
    if(body?.message!=='Not Found'||String(body.status??404)!=='404'||
      typeof body.documentation_url!=='string'||
      !body.documentation_url.startsWith('https://docs.github.com/rest/actions/'))throw error;
    return null;
  }
}

export function planDelivery({event,purpose,current,source,actor,trigger,owner,protectedRef,transition,channel,exact,acceptance,attempt='1'}){
  need(sha.test(source)&&source===current&&actor===owner&&trigger===owner&&protectedRef&&attempt==='1',
    'Untrusted, stale or rerun develop delivery; use a fresh exact-head dispatch');
  if(channel?.source===source) requireChannelIdentity(channel,exact);
  if(event==='push'){
    if(!channel){
      need(transition&&!exact,'Missing established develop channel or partial bootstrap; explicit reconciliation required');
      return 'validate';
    }
    need(!transition&&acceptance!=='incomplete','Incomplete channel; owner retry required');
  }else{
    need(event==='workflow_dispatch'&&['bootstrap','retry'].includes(purpose),'Invalid native delivery event');
    if(!channel){
      need(transition&&acceptance!=='accepted','Missing established develop channel; explicit reconciliation required');
      need(purpose==='bootstrap'||exact,'No partial native image to retry');
      if(exact)need(acceptance==='incomplete','Missing first channel without known incomplete publication; reconcile');
    }else if(purpose==='bootstrap'){
      need(transition&&channel.source===source&&acceptance==='incomplete','Channel already initialized');
    }
    if(acceptance==='incomplete')
      need(exact&&(!channel||channel.source===source),'Only the exact incomplete current image may be retried');
  }
  return exact?'reuse':'build';
}
export function requireChannelIdentity(actual,expected){
  need(actual&&expected&&['digest','platform_digest','config','source'].every(k=>actual[k]===expected[k]),
    'Channel root/platform/config/source identity differs');
}
export function requirePreviousChannel(before,previousDigest){
  need((before?.digest||'')===previousDigest,'Channel changed during delivery');
}
export function verifyCopyPreview(preview,expectedDigest){
  const hash=bytes=>'sha256:'+createHash('sha256').update(bytes).digest('hex');
  need(hash(preview)===expectedDigest||(preview.at(-1)===10&&hash(preview.subarray(0,-1))===expectedDigest),
    'Native manifest copy would change root bytes');
}
export function invocationId(verified,sourceDigest){
  need(Array.isArray(verified)&&verified.length>0&&digest.test(sourceDigest),'Missing verified provenance');
  const ids=new Set();
  for(const v of verified){
    const s=v.verificationResult?.statement;
    need(s?.predicateType==='https://slsa.dev/provenance/v1'&&Array.isArray(s.subject)&&
      s.subject.some(x=>x.name===image&&x.digest?.sha256===sourceDigest.slice(7)),'Provenance subject mismatch');
    const invocation=s.predicate?.runDetails?.metadata?.invocationId;
    const match=/^https:\/\/github\.com\/borotj\/Nootion\/actions\/runs\/([1-9]\d*)\/attempts\/([1-9]\d*)$/.exec(invocation||'');
    need(match,'Invalid native build invocation');
    ids.add(match[1]+'/'+match[2]);
  }
  need(ids.size===1,'Ambiguous build provenance');
  const [run,attempt]=[...ids][0].split('/');return {run,attempt};
}
// Reusing an exact image requires its original successful build/test jobs, not
// expiring ZIPs. Every current delivery separately checks fresh full reports.
export function verifyBuildJobs({run,jobs,source,runId,attempt}){
  need(String(run?.id)===runId&&String(run.run_attempt)===attempt&&run.head_sha===source&&
    run.head_branch==='develop'&&run.path===workflow&&run.repository?.full_name===repo&&
    ['push','workflow_dispatch'].includes(run.event),'Wrong build run identity');
  need(Array.isArray(jobs)&&['test','delivery'].every(name=>jobs.filter(j=>j.name===name&&j.conclusion==='success').length===1),
    'Missing successful native test or delivery job');
}
export function acceptanceStatus(history){
  let incomplete=false;
  for(const {run,jobs} of history){
    const successful=name=>jobs.filter(j=>j.name===name&&j.conclusion==='success').length===1;
    if(run.conclusion==='success'&&['test','delivery','verify','channel'].every(successful))return 'accepted';
    if(jobs.some(j=>['delivery','verify','channel'].includes(j.name)&&!['skipped','cancelled',null].includes(j.conclusion)))
      incomplete=true;
  }
  return incomplete?'incomplete':'unavailable';
}
function checkHead(source){
  need(sha.test(source)&&git('rev-parse','HEAD')===source&&
    api('repos/'+repo+'/branches/develop').commit?.sha===source,'Develop source is no longer current');
}
function transition(source){
  const parents=git('rev-list','--parents','-n','1',source).split(' ');
  if(parents.length!==3)return false;
  const previous=JSON.parse(git('show',parents[1]+':docs/downstream/security-review.json'));
  return !previous.native_policy&&Boolean(JSON.parse(readFileSync('docs/downstream/security-review.json','utf8')).native_policy);
}
function ownerIntegration(source,owner){
  const prs=api('repos/'+repo+'/commits/'+source+'/pulls');
  const merged=prs.filter(p=>p.merge_commit_sha===source&&p.base?.ref==='develop'&&p.merged_at);
  need(merged.length===1,'Source is not a unique protected PR merge');
  const p=api('repos/'+repo+'/pulls/'+merged[0].number);
  need(p.merged===true&&p.merged_by?.login===owner&&p.merge_commit_sha===source,'Integration was not merged by owner');
}
export async function verifyProvenance(identity, requireBuild=false){
  need(identity&&digest.test(identity.digest)&&sha.test(identity.source),'Invalid image identity');
  const verified=JSON.parse(exec('gh',['attestation','verify','oci://'+image+'@'+identity.digest,
    '--repo',repo,'--signer-workflow',repo+'/'+workflow,'--source-ref','refs/heads/develop',
    '--source-digest',identity.source,'--deny-self-hosted-runners','--predicate-type','https://slsa.dev/provenance/v1','--format','json']));
  const {run,attempt}=invocationId(verified,identity.digest);
  if(requireBuild){
    const root='repos/'+repo+'/actions/runs/'+run;
    const metadata=api(root+'/attempts/'+attempt), jobList=api(root+'/attempts/'+attempt+'/jobs?per_page=100');
    need(jobList.total_count===jobList.jobs?.length,'Incomplete native build evidence');
    verifyBuildJobs({run:metadata,jobs:jobList.jobs,source:identity.source,runId:run,attempt});
  }
  return {run,attempt};
}
export function channelAcceptance(source,read=api,list=(path)=>JSON.parse(exec('gh',['api','--paginate','--slurp',path]))){
  const path='repos/'+repo+'/actions/workflows/ci.yml/runs?head_sha='+source+'&branch=develop&per_page=100';
  const history=[];
  // Only writer events; native writes are restricted to attempt 1. Do not
  // substitute inherited rerun results or make historical report age a gate.
  for(const event of ['push','workflow_dispatch']){
    const pages=list(path+'&event='+event);
    need(Array.isArray(pages)&&pages.length>0&&pages.every(p=>Array.isArray(p.workflow_runs)),'Incomplete channel history listing');
    for(const run of pages.flatMap(p=>p.workflow_runs)){
      need(run.head_sha===source&&run.head_branch==='develop'&&run.path===workflow&&
        run.repository?.full_name===repo&&run.event===event,'Conflicting channel run identity');
      const root='repos/'+repo+'/actions/runs/'+run.id+'/attempts/1';
      const original=run.run_attempt===1?run:historicalMetadata(root,read);
      if(original===null)continue;
      need(original.id===run.id&&original.run_attempt===1&&original.head_sha===source&&
        original.head_branch==='develop'&&original.path===workflow&&original.repository?.full_name===repo&&original.event===event,
        'Conflicting original channel attempt');
      if(original.status!=='completed')continue;
      const jobs=historicalMetadata(root+'/jobs?per_page=100',read);
      if(jobs===null)continue;
      need(jobs.total_count===jobs.jobs?.length,'Incomplete channel job history');
      history.push({run:original,jobs:jobs.jobs});
      if(acceptanceStatus(history)==='accepted')return 'accepted';
    }
  }
  return acceptanceStatus(history);
}
async function channelState(source){
  const channel=await inspectManifest('develop');
  if(channel){
    // Historical ordering uses durable signed provenance, not old job/artifact retention.
    await verifyProvenance(channel);
    git('merge-base','--is-ancestor',channel.source,source);
    requireChannelIdentity(channel,await inspectManifest('develop-'+channel.source));
  }
  return channel;
}
function plannedMode(source,channel,exact,acceptance){
  return planDelivery({event:process.env.GITHUB_EVENT_NAME,purpose:process.env.PURPOSE,current:source,source,
    actor:process.env.GITHUB_ACTOR,trigger:process.env.TRIGGERING_ACTOR,owner:process.env.OWNER,
    protectedRef:process.env.PROTECTED_REF==='true',transition:transition(source),channel,exact,acceptance,
    attempt:process.env.GITHUB_RUN_ATTEMPT});
}
const output=values=>appendFileSync(process.env.GITHUB_OUTPUT,Object.entries(values).map(([k,v])=>k+'='+v+'\n').join(''));
async function main(){
  const [command,source,expectedDigest,expectedConfig,expectedLocal]=process.argv.slice(2);
  checkHead(source);
  if(command==='plan'){
    const owner=process.env.OWNER;
    ownerIntegration(source,owner);
    const channel=await channelState(source), exact=await inspectManifest('develop-'+source);
    const acceptance=channelAcceptance(channel?.source||source);
    const mode=plannedMode(source,channel,exact,acceptance);
    if(channel&&acceptance==='unavailable')console.warn('Historical channel acceptance unavailable; verified provenance and ancestry only');
    if(mode==='reuse')await verifyProvenance(exact,true);
    output({mode,digest:exact?.digest||'',config:exact?.config||'',platform:exact?.platform_digest||'',channel:channel?.digest||''});
  }else if(command==='verify'){
    const exact=await inspectManifest('develop-'+source);
    need(exact?.digest===expectedDigest&&exact.config===expectedConfig,'Published image identity differs from tested image');
    requireLocalIdentity(expectedLocal,exact);
    const provenance=await verifyProvenance(exact,true);
    output({digest:exact.digest,config:exact.config,run:provenance.run,attempt:provenance.attempt});
    console.log(JSON.stringify({...exact,...provenance}));
  }else if(command==='monitor'){
    const channel=await channelState(source);
    need(channel,'No accepted native channel; qualification or reconciliation required');
    const acceptance=channelAcceptance(channel.source);
    need(acceptance!=='incomplete','Native channel has an incomplete publication; owner reconciliation required');
    if(acceptance==='unavailable')console.warn('Historical channel acceptance unavailable; provenance verified, not a historical pass');
    const current=JSON.parse(readFileSync('security-evidence/normalized.json','utf8'));
    need(current.source_sha===source,'Current evidence belongs to another source');
    console.log('Fresh current-source evidence collected; channel provenance verified: '+channel.digest+' (historical reports not retrieved)');
  }else if(command==='advance'){
    const exact=await inspectManifest('develop-'+source);
    need(exact?.digest===expectedDigest&&exact.config===expectedConfig,'Exact image changed before channel update');
    const before=await channelState(source);
    requirePreviousChannel(before,process.env.PREVIOUS_CHANNEL);
    const acceptance=channelAcceptance(before?.source||source);
    // Recheck the plan's original state, not the tag just created by this run.
    const mode=process.env.DELIVERY_MODE;
    need(['build','reuse'].includes(mode)&&plannedMode(source,before,mode==='reuse'?exact:null,acceptance)===mode,
      'Native delivery plan changed before channel advance');
    await verifyProvenance(exact,true);
    checkHead(source);
    if(before?.digest!==exact.digest){
      const args=['buildx','imagetools','create','--prefer-index=false','--tag',image+':develop',image+'@'+exact.digest];
      const preview=execFileSync('docker',[...args,'--dry-run'],{timeout:60000});
      verifyCopyPreview(preview,exact.digest);
      checkHead(source);
      exec('docker',args);
    }
    const after=await inspectManifest('develop');
    requireChannelIdentity(after,exact);
    checkHead(source);
    console.log('Accepted '+image+'@'+exact.digest+' from '+source);
  }else throw Error('Unknown native delivery operation');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(e=>{console.error(e.message);process.exitCode=1;});
