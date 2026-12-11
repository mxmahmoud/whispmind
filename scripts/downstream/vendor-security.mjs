// Compare security advisories for the *installed* Alpine source packages only.
// This is an additional drift signal, not exhaustive advisory clearance or a scanner waiver.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const need = (condition,message) => { if (!condition) throw Error(message); };
function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '['+v.map(canonical).join(',')+']';
  return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
}
const canonicalHash = v => createHash('sha256').update(canonical(v)).digest('hex');
const names=['main','community'],validName=/^[A-Za-z0-9][A-Za-z0-9+_.-]*$/;
const max=8*1024*1024;
function installedOrigins(scan){
  const alpine=scan.Results?.filter(r=>r.Type==='alpine');
  const version=scan.Metadata?.OS?.Name;
  need(alpine?.length===1&&Array.isArray(alpine[0].Packages)&&alpine[0].Packages.length>0&&scan.Metadata.OS.Family==='alpine'&&typeof version==='string'&&/^\d+\.\d+\.\d+$/.test(version),'Incomplete Alpine source inventory');
  const map=new Map();
  for(const p of alpine[0].Packages){
    need(typeof p.SrcName==='string'&&validName.test(p.SrcName)&&typeof p.SrcVersion==='string'&&p.SrcVersion.length>0,'Missing Alpine source package origin');
    need(!map.has(p.SrcName)||map.get(p.SrcName)===p.SrcVersion,'Ambiguous Alpine source version');
    map.set(p.SrcName,p.SrcVersion);
  }
  return {branch:'v'+version.split('.').slice(0,2).join('.'),map};
}
export function alpineSecuritySnapshot(scan,databases){
  const {branch,map}=installedOrigins(scan);
  need(Array.isArray(databases)&&databases.length===2,'Incomplete Alpine security databases');
  const result=[...map].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([name,version])=>({name,version,fixes:[]}));
  const byName=new Map(result.map(r=>[r.name,r]));
  for(let i=0;i<names.length;i++){
    const db=databases[i],repo=names[i];
    need(db?.distroversion===branch&&db.reponame===repo&&Array.isArray(db.packages)&&db.packages.length<=20000,'Wrong or incomplete vendor security database');
    const seen=new Set();
    for(const entry of db.packages){
      const p=entry?.pkg;
      need(typeof p?.name==='string'&&validName.test(p.name)&&!seen.has(p.name),'Invalid security database package');
      seen.add(p.name);
      const installed=byName.get(p.name);if(!installed)continue;
      need(p.secfixes&&typeof p.secfixes==='object'&&!Array.isArray(p.secfixes),'Missing installed-package security fixes');
      for(const [fixed,ids] of Object.entries(p.secfixes)){
        need(typeof fixed==='string'&&fixed.length>0&&Array.isArray(ids)&&ids.every(x=>typeof x==='string'&&x.length>0),'Malformed security fixes');
        installed.fixes.push([repo,fixed,[...new Set(ids)].sort()]);
      }
    }
  }
  for(const r of result)r.fixes.sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:JSON.stringify(a)>JSON.stringify(b)?1:0);
  return {branch,origins:result,sha256:canonicalHash({branch,origins:result})};
}
async function get(url){
  const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000),headers:{Accept:'application/json','User-Agent':'nootion-native-security-review'}});
  need(res.ok&&res.body,'Alpine security database unavailable');
  const reader=res.body.getReader(),chunks=[];let size=0;
  try{
    while(true){
      const {done,value}=await reader.read();if(done)break;
      size+=value.length;need(size<=max,'Alpine security database exceeds bound');chunks.push(Buffer.from(value));
    }
  }finally{await reader.cancel();}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function collectAlpineSecurity(scan){
  const {branch}=installedOrigins(scan);
  return alpineSecuritySnapshot(scan,await Promise.all(names.map(repo=>get('https://secdb.alpinelinux.org/'+branch+'/'+repo+'.json'))));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await collectAlpineSecurity(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2)); }
  catch(e) { console.error(e.message); process.exitCode = 1; }
}
