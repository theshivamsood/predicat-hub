import {Router} from 'express';
import yazl from 'yazl';
import {all,get,run,transaction} from '../db.js';
import {audit,etag,fail,guard,id,json,now,parse,sha} from '../shared.js';
import {jobAccess,jobWriteAccess,isStudio,tenantContext} from './auth.js';
import {jobProfiles,expectedPairs,deliveryConfig} from './qa-policy.js';
import {dimensions} from './qa-static.js';

const MAX_ZIP=160*1024*1024,MAX_BUNDLE=320*1024*1024;
const safePart=s=>/^[A-Za-z0-9_-]+$/.test(s)&&s.length<=200;
const fallbackRe=/^fallback\.(png|jpe?g|gif)$/i,staticRe=/^index\.(png|jpe?g|gif)$/i;
const verify=(ok,msg)=>{if(!ok)fail(409,'export.integrity',msg)};
function readArtifacts(db,j,v){
 const files=all(db,'SELECT lang,format,filename,hash,size,mime,bytes FROM artifacts WHERE tenant_id=? AND version_id=? ORDER BY lang,format,filename',j.tenant_id,v.id);
 const manifest=files.map(({lang,format,filename,hash,size})=>({lang,format,filename,hash,size}));
 verify(files.length&&files.every(a=>a.size===a.bytes.length&&sha(a.bytes)===a.hash)&&sha(json(manifest))===v.hash,'Approved creative manifest or file checksum mismatch.');
 return files;
}
const descriptor=(a,filename,source)=>({filename,sha256:sha(a.bytes),bytes:a.bytes.length,source});
const key=(lang,format,filename)=>lang+'|'+format+'|'+filename;
function liveFrame(db,j,v,pair){
 const row=get(db,'SELECT id,passed,final_png FROM qa_browser_runs WHERE tenant_id=? AND job_id=? AND version_id=? AND version_hash=? AND lang=? AND format=? AND simulated_at IS NULL ORDER BY created_at DESC,rowid DESC LIMIT 1',j.tenant_id,j.id,v.id,v.hash,pair.lang,pair.format);
 return row?.passed&&row.final_png?{id:row.id,mime:'image/png',bytes:row.final_png}:null;
}
function variantName(pattern,j,v,p,pair){
 return pattern.replace(/\{(job|version|target|language|format)\}/g,(_,k)=>({job:j.reference,version:'v'+v.number,target:p.code,language:pair.lang,format:pair.format})[k]);
}
// Pure plan creation against the exact candidate. No rendering, mutation or provider call.
// Plans are evaluated before submission and frozen atomically with the release.
export function planDelivery(db,j,v){
 if(!v)return {ready:false,issues:['No candidate has been uploaded.'],plans:[]};
 const files=readArtifacts(db,j,v),issues=[],plans=[];
 let total=0;
 for(const p of jobProfiles(j)){
  const d=deliveryConfig(p),variants=[],seen=new Set();
  for(const pair of expectedPairs(j,v)){
   const label=p.code+' / '+pair.lang+' / '+pair.format,issue=message=>issues.push(label+': '+message);
   const name=variantName(d.variantNaming,j,v,p,pair);
   if(!safePart(name)||seen.has(name.toLowerCase())){issue('Invalid or duplicate variant name.');continue}
   seen.add(name.toLowerCase());
   const items=files.filter(a=>a.lang===pair.lang&&a.format===pair.format);
   if(!items.length){issue('Creative variant missing.');continue}
   const entries=items.map(a=>descriptor(a,a.filename,{kind:'artifact',filename:a.filename}));
   const supplied=items.filter(a=>fallbackRe.test(a.filename));
   let fallback=null;
   if(supplied.length>1)issue('Multiple fallback files; supply exactly one.');
   else if(supplied.length===1){const a=supplied[0];fallback={a,entry:entries.find(e=>e.filename===a.filename),origin:'uploaded'}}
   else {
    const a=items.find(a=>staticRe.test(a.filename));
    if(a){const filename='fallback.'+a.filename.split('.').pop();fallback={a,entry:descriptor(a,filename,{kind:'artifact',filename:a.filename}),origin:'static creative'};}
    else if(d.fallback==='generateIfMissing'){
     const a=liveFrame(db,j,v,pair);if(a)fallback={a,entry:descriptor(a,'fallback.png',{kind:'qaFrame',runId:a.id}),origin:'generated from live QA end-frame'};
    }
   }
   if(!fallback&&d.fallback!=='optional')issue(d.fallback==='generateIfMissing'?'Fallback missing. Run successful live QA with end-frame screenshot, or upload a valid fallback.':'Required uploaded fallback missing.');
   if(fallback){
    if(dimensions(fallback.a)?.join('x')!==pair.format||fallback.a.bytes.length>d.maxFallbackKiB*1024)issue('Fallback dimensions or size invalid (limit '+d.maxFallbackKiB+' KiB).');
    else if(!entries.some(e=>e.filename===fallback.entry.filename))entries.push(fallback.entry);
   }
   const size=entries.reduce((s,e)=>s+e.bytes,0);total+=size;
   variants.push({...pair,name,entries,fallback:fallback?{filename:fallback.entry.filename,origin:fallback.origin,sha256:fallback.entry.sha256,bytes:fallback.entry.bytes}:null});
  }
  const bytes=variants.reduce((sum,v)=>sum+v.entries.reduce((n,e)=>n+e.bytes,0),0);
  if(bytes>MAX_ZIP-8*1024*1024)issues.push(p.code+': target expanded delivery size exceeds 152 MiB.');
  plans.push({target:p.code,profileVersion:p.version,configuration:d,jobNumber:j.reference,versionId:v.id,versionNumber:v.number,creativeHash:v.hash,variants});
 }
 if(total>MAX_BUNDLE-16*1024*1024)issues.push('Combined target expanded delivery size exceeds 304 MiB.');
 return {ready:issues.length===0&&plans.length>0,issues,plans};
}
export function requireDeliveryPlan(db,j,v){
 const result=planDelivery(db,j,v);
 if(!result.ready)fail(422,'export.invalid',result.issues.join(' ').slice(0,2000));
 return result.plans;
}
export function freezeDelivery(db,j,v,releaseId,createdAt){
 for(const p of requireDeliveryPlan(db,j,v)){const manifest=json({...p,releaseId,lockedAt:createdAt});run(db,'INSERT INTO release_packages VALUES(?,?,?,?,?,?)',j.tenant_id,releaseId,p.target,p.profileVersion,manifest,sha(manifest))}
}
export function packageSummary(db,j,rel){
 return all(db,'SELECT target,profile_version,manifest,manifest_hash FROM release_packages WHERE tenant_id=? AND release_id=? ORDER BY target',j.tenant_id,rel.id).map(r=>{const p=parse(r.manifest);return {target:r.target,profileVersion:r.profile_version,manifestHash:r.manifest_hash,layout:p.configuration.layout,variants:p.variants.length,fallbacks:p.variants.filter(v=>v.fallback).length,generated:p.variants.filter(v=>v.fallback?.origin.startsWith('generated')).length}});
}
export function deliveryReadiness(db,j,v){
 try {const result=planDelivery(db,j,v);return {...result,plans:result.plans.map(p=>({target:p.target,profileVersion:p.profileVersion,layout:p.configuration.layout,variants:p.variants.map(({lang,format,name,fallback})=>({lang,format,name,fallback}))}))}}
 catch(e){return {ready:false,issues:['Creative integrity verification failed.'],plans:[]}}
}
function verifiedRelease(db,j,rel){
 const v=get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND id=? AND job_id=?',j.tenant_id,rel.version_id,j.id);
 verify(v&&v.kind==='candidate'&&v.hash===rel.hash&&sha(rel.manifest)===rel.hash&&rel.manifest===v.manifest,'Locked release manifest does not match approved creative.');
 verify(!!get(db,"SELECT 1 FROM approvals WHERE tenant_id=? AND job_id=? AND version_id=? AND kind='acc' AND hash=?",j.tenant_id,j.id,v.id,v.hash),'Final approval evidence missing.');
 const files=readArtifacts(db,j,v),sources=new Map(files.map(a=>[key(a.lang,a.format,a.filename),a]));
 const rows=all(db,'SELECT * FROM release_packages WHERE tenant_id=? AND release_id=? ORDER BY target',j.tenant_id,rel.id);
 // V8.3.4 and earlier already-locked releases retain their original bundle.
 const plans=rows.map(r=>{
  verify(sha(r.manifest)===r.manifest_hash,'Target manifest checksum mismatch.');const p=parse(r.manifest);
  verify(p.target===r.target&&p.profileVersion===r.profile_version&&p.releaseId===rel.id&&p.versionId===v.id&&p.creativeHash===v.hash,'Invalid target manifest relation.');
  return {...p,manifestHash:r.manifest_hash,variants:p.variants.map(pair=>({...pair,entries:pair.entries.map(e=>{
   let bytes;
   if(e.source.kind==='artifact')bytes=sources.get(key(pair.lang,pair.format,e.source.filename))?.bytes;
   else if(e.source.kind==='qaFrame'){const row=get(db,'SELECT final_png FROM qa_browser_runs WHERE tenant_id=? AND job_id=? AND version_id=? AND version_hash=? AND id=? AND lang=? AND format=? AND passed=1 AND simulated_at IS NULL',j.tenant_id,j.id,v.id,v.hash,e.source.runId,pair.lang,pair.format);bytes=row?.final_png}
   verify(bytes&&bytes.length===e.bytes&&sha(bytes)===e.sha256,'Delivery source checksum mismatch.');
   return {...e,data:Buffer.from(bytes)};
  })}))};
 });
 if(rows.length)verify(plans.length===jobProfiles(j).length&&jobProfiles(j).every(p=>plans.some(x=>x.target===p.code&&x.profileVersion===p.version)),'Missing required locked target plan.');
 return {v,files,plans};
}
export function verifyDeliverable(db,j,rel){verifiedRelease(db,j,rel)}
function zipBuffers(entries,max=MAX_ZIP){
 return new Promise((resolve,reject)=>{
  const zip=new yazl.ZipFile(),chunks=[];let size=0;
  zip.outputStream.on('data',c=>{size+=c.length;if(size>max){zip.outputStream.destroy(Error('Delivery archive exceeds size limit.'));return}chunks.push(c)});
  zip.outputStream.once('error',reject);zip.once('error',reject);zip.outputStream.once('end',()=>resolve(Buffer.concat(chunks)));
  try{for(const e of entries)zip.addBuffer(e.data,e.path,{mtime:new Date('2000-01-01T12:00:00Z'),mode:0o100644});zip.end()}catch(e){reject(e)}
 });
}
async function targetZip(p){
 const entries=[],fileList=[],archives=[];
 for(const pair of p.variants){
  for(const e of pair.entries)fileList.push({path:p.configuration.layout==='variantZip'?pair.name+'.zip!/'+e.filename:pair.name+'/'+e.filename,sha256:e.sha256,bytes:e.bytes,source:e.source});
  if(p.configuration.layout==='variantZip'){
   const data=await zipBuffers(pair.entries.map(e=>({path:e.filename,data:e.data})));entries.push({path:pair.name+'.zip',data});archives.push({path:pair.name+'.zip',sha256:sha(data),bytes:data.length});
  }else for(const e of pair.entries)entries.push({path:pair.name+'/'+e.filename,data:e.data});
 }
 const manifest={jobNumber:p.jobNumber,versionId:p.versionId,versionNumber:p.versionNumber,target:p.target,profileVersion:p.profileVersion,creativeHash:p.creativeHash,releaseId:p.releaseId,lockedAt:p.lockedAt,configuration:p.configuration,manifestHash:p.manifestHash,files:fileList,variantArchives:archives,fallbacks:p.variants.map(({lang,format,fallback})=>({lang,format,fallback}))};
 entries.unshift({path:'manifest.json',data:Buffer.from(json(manifest))});return zipBuffers(entries);
}
export function deliveryRoutes(db){
 const r=Router(),t=req=>req.ctx.tenant.id;
 function visibleRelease(req){
  const j=jobAccess(db,req.ctx,req.params.id),rel=get(db,'SELECT * FROM releases WHERE tenant_id=? AND job_id=? AND id=?',t(req),j.id,req.params.rid);
  if(!rel||!isStudio(j)&&(!rel.delivered_at||!get(db,'SELECT 1 FROM delivery_shares WHERE tenant_id=? AND release_id=? AND audience=? AND revoked_at IS NULL AND expires_at>?',t(req),rel.id,j.roles.includes('OrderingCustomer')?'ordering':'customer',now())))fail(404,'resource.not_found','Release not found.');
  return {j,rel};
 }
 let active=false;
 const download=async(req,res)=>{
  let {j,rel}=visibleRelease(req);
  if(active)fail(409,'export.busy','Another export is in progress. Retry shortly.');
  const target=req.params.target||'*';
  const verified=verifiedRelease(db,j,rel),{v,files,plans}=verified;
  if(req.params.target&&!plans.some(p=>p.target===target))fail(404,'resource.not_found','Target package not found.');
  active=true;
  try{
   const base=j.reference+'_v'+v.number;
   let archive,filename;
   if(!plans.length){
    filename=j.reference+'-release.zip';archive=await zipBuffers([{path:'manifest.json',data:Buffer.from(json({job:j.reference,version:rel.version_id,sha256:rel.hash,files:parse(rel.manifest)}))},...files.map(a=>({path:a.lang+'/'+a.format+'/'+a.filename,data:Buffer.from(a.bytes)}))]);
   }else if(req.params.target){filename=base+'_'+target+'.zip';archive=await targetZip(plans.find(p=>p.target===target))}
   else{
    filename=base+'_all.zip';const entries=[],manifest=[];
    for(const p of plans){const data=await targetZip(p),path=base+'_'+p.target+'.zip';entries.push({path,data});manifest.push({target:p.target,profileVersion:p.profileVersion,path,sha256:sha(data),bytes:data.length,manifestHash:p.manifestHash})}
    entries.unshift({path:'manifest.json',data:Buffer.from(json({jobNumber:j.reference,versionId:v.id,versionNumber:v.number,creativeHash:rel.hash,releaseId:rel.id,targets:manifest}))});archive=await zipBuffers(entries,MAX_BUNDLE);
   }
   // Re-check current session membership, resource access and sharing before returning.
   if(!req.cookies.hub_session||!get(db,'SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.user_id=? AND s.expires_at>? AND u.active=1',sha(req.cookies.hub_session),req.user.id,now()))fail(401,'auth.required','Sign in to continue.');
   tenantContext(db,req,res,()=>{});
   ({j,rel}=visibleRelease(req));
   const checksum=sha(archive),attempt=transaction(db,()=>{const n=get(db,'SELECT coalesce(max(attempt),0)+1 n FROM release_exports WHERE tenant_id=? AND release_id=? AND target=?',t(req),rel.id,target).n;run(db,'INSERT INTO release_exports VALUES(?,?,?,?,?,?,?,?,?,?)',t(req),id(),rel.id,target,n,filename,checksum,archive.length,req.user.id,now());audit(db,req.ctx,'release.download','job',j.id,{release:rel.id,target,attempt:n,sha256:checksum});return n});
   res.set({'X-Release-SHA256':checksum,'X-Export-Attempt':String(attempt),'Cache-Control':'no-store'}).type('application/zip').attachment(filename).send(archive);
  }finally{active=false}
 };
 r.get('/jobs/:id/releases/:rid/download',download);
 r.get('/jobs/:id/releases/:rid/targets/:target/download',download);
 r.get('/jobs/:id/releases/:rid/exports',(req,res)=>{const {j,rel}=visibleRelease(req);if(!isStudio(j))fail(403,'auth.forbidden','Studio access required.');res.json(all(db,'SELECT target,attempt,filename,sha256,size,created_at FROM release_exports WHERE tenant_id=? AND release_id=? ORDER BY created_at DESC,rowid DESC LIMIT 100',t(req),rel.id))});
 r.post('/jobs/:id/releases/:rid/revoke',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['OrderingCustomer']);etag(req,j);
  const rel=get(db,'SELECT id FROM releases WHERE tenant_id=? AND job_id=? AND id=? AND delivered_at IS NOT NULL',t(req),j.id,req.params.rid);
  if(!rel||j.workflow!=='ThreeParty')fail(404,'resource.not_found','Release not found.');
  transaction(db,()=>{run(db,"UPDATE delivery_shares SET revoked_at=? WHERE tenant_id=? AND release_id=? AND audience='customer' AND revoked_at IS NULL",now(),t(req),rel.id);run(db,'UPDATE jobs SET version=version+1,updated_at=? WHERE tenant_id=? AND id=? AND version=?',now(),t(req),j.id,j.version);audit(db,req.ctx,'release.share.revoke','job',j.id,{release:rel.id})});res.json({ok:true});
 });
 return r;
}
