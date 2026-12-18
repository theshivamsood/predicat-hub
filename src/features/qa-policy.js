import {Router} from 'express';
import {z} from 'zod';
import {all,get,run,transaction} from '../db.js';
import {audit,dto,etag,fail,forbidden,json,parse,now} from '../shared.js';
import {needRole} from './auth.js';
const code=z.string().regex(/^[A-Z][A-Z0-9_-]{0,29}$/);
export const profileRef=z.object({code,version:z.number().int().positive()}).strict();
const format=z.string().regex(/^\d{2,4}x\d{2,4}$/);
export const DEFAULT_DELIVERY=Object.freeze({layout:'variantZip',variantNaming:'{language}_{format}',fallback:'optional',maxFallbackKiB:8192});
export const deliveryConfig=p=>({...DEFAULT_DELIVERY,...p?.delivery});
const delivery=z.object({
 layout:z.enum(['variantZip','folders']),
 variantNaming:z.string().min(1).max(100).refine(v=>v.includes('{language}')&&v.includes('{format}')&&/^[A-Za-z0-9_-]+$/.test(v.replace(/\{(?:job|version|target|language|format)\}/g,'X')),'Use both {language} and {format}, optional {job}, {version}, {target}, and only letters, numbers, underscores or hyphens.'),
 fallback:z.enum(['optional','required','generateIfMissing']),
 maxFallbackKiB:z.number().int().min(1).max(8192)
}).strict();
const profileInput=z.object({
 name:z.string().trim().min(1).max(100),
 maxPackageKiB:z.number().int().min(1).max(24576),
 formatLimits:z.array(z.object({format,maxKiB:z.number().int().min(1).max(24576)}).strict()).max(50).default([]),
 safeZones:z.array(z.object({format,top:z.number().int().min(0).max(4000),right:z.number().int().min(0).max(4000),bottom:z.number().int().min(0).max(4000),left:z.number().int().min(0).max(4000)}).strict()).max(50).default([]),
 clickTag:z.string().regex(/^[A-Za-z_$][A-Za-z0-9_$]{0,39}$/),
 requireFallback:z.boolean(),
 requireRuntime:z.boolean(),
 observeMs:z.number().int().min(250).max(10000).default(1000),
 delivery:delivery.default({...DEFAULT_DELIVERY})
}).strict();
export const HUB_PROFILE=Object.freeze({code:'HUB',version:1,name:'HUB baseline (internal)',maxPackageKiB:24576,formatLimits:[],safeZones:[],clickTag:'clickTag',requireFallback:false,requireRuntime:false,observeMs:1000,delivery:{...DEFAULT_DELIVERY}});
const decode=r=>({code:r.code,version:r.version,...parse(r.configuration),createdAt:r.created_at});
export function currentProfiles(db,tid){
 const list=all(db,'SELECT p.* FROM qa_profile_versions p WHERE p.tenant_id=? AND p.version=(SELECT max(q.version) FROM qa_profile_versions q WHERE q.tenant_id=p.tenant_id AND q.code=p.code) ORDER BY p.code',tid).map(decode);
 if(!list.some(p=>p.code==='HUB'))list.unshift({...HUB_PROFILE});
 return list;
}
export function jobProfiles(j){const ps=parse(j.qa_profiles||'[]');return ps.length?ps:[{...HUB_PROFILE}]}
export function snapshotProfiles(db,tid,refs,internalCodes){
 const current=currentProfiles(db,tid);
 if(internalCodes)refs=internalCodes.map(code=>{const p=current.find(x=>x.code===code);if(!p)fail(409,'qa.profile_missing','QA profile is no longer available.');return {code:p.code,version:p.version}});
 if(!refs)refs=[{code:'HUB',version:current.find(p=>p.code==='HUB').version}];
 if(!refs.length||refs.length>5||new Set(refs.map(x=>x.code)).size!==refs.length)fail(422,'qa.profile_selection','Choose 1–5 different QA profiles.');
 return refs.map(r=>{const p=current.find(p=>p.code===r.code);if(!p)fail(422,'qa.profile_missing','Unknown QA profile.');if(p.version!==r.version)fail(409,'qa.profile_changed','QA profile changed. Reopen the job form and review its current version.');return p});
}
function admin(req){needRole(req.ctx,['TenantAdmin'],'Basic');if(!req.ctx.grants.some(g=>g.role==='TenantAdmin'&&!g.client_id))forbidden('Full workspace administration is required.')}
export function qaPolicyRoutes(db){
 const r=Router(),t=req=>req.ctx.tenant.id;
 r.get('/qa/profiles',(req,res)=>res.json(currentProfiles(db,t(req))));
 r.get('/qa/profiles/:code/history',(req,res)=>{admin(req);const target=dto(code,req.params.code),rows=all(db,'SELECT * FROM qa_profile_versions WHERE tenant_id=? AND code=? ORDER BY version DESC',t(req),target).map(decode);if(target==='HUB')rows.push({...HUB_PROFILE});res.json(rows)});
 r.put('/qa/profiles/:code',(req,res)=>{
  admin(req);const target=dto(code,req.params.code),input=dto(profileInput,req.body);
  if(new Set(input.formatLimits.map(x=>x.format)).size!==input.formatLimits.length||new Set(input.safeZones.map(x=>x.format)).size!==input.safeZones.length)fail(422,'qa.duplicate_format','Use one limit and safe zone per format.');
  for(const z of input.safeZones){const [w,h]=z.format.split('x').map(Number);if(z.left+z.right>=w||z.top+z.bottom>=h)fail(422,'qa.safe_zone_invalid','Safe-zone margins must leave a visible area inside the format.');}
  const result=transaction(db,()=>{const old=currentProfiles(db,t(req)).find(p=>p.code===target);etag(req,{version:old?.version||0});const version=(old?.version||0)+1;run(db,'INSERT INTO qa_profile_versions VALUES(?,?,?,?,?,?)',t(req),target,version,json(input),req.user.id,now());audit(db,req.ctx,'qa.profile.version','tenant',t(req),{code:target,version});return {code:target,version,...input}});
  res.json(result);
 });
 return r;
}
export const variantKey=(lang,format)=>lang+'|'+format;
export function expectedPairs(j,v){
 const langs=v.kind==='master'?[j.master_lang]:parse(j.languages);
 return langs.flatMap(lang=>parse(j.formats).map(format=>({lang,format})));
}
export function browserRuns(db,j,v){return all(db,'SELECT id,version_id,version_hash,lang,format,simulated_at,checks,passed,actor_id,created_at,initial_png IS NOT NULL has_initial,final_png IS NOT NULL has_final FROM qa_browser_runs WHERE tenant_id=? AND job_id=? AND version_id=? AND version_hash=? ORDER BY created_at DESC,rowid DESC',j.tenant_id,j.id,v.id,v.hash).map(r=>({...r,checks:parse(r.checks)}))}
export function runtimeSummary(db,j,v){
 const runs=browserRuns(db,j,v),required=jobProfiles(j).some(p=>p.requireRuntime);
 const cells=expectedPairs(j,v).map(p=>{const latest=runs.find(r=>r.lang===p.lang&&r.format===p.format&&!r.simulated_at);return {...p,latest:latest||null,status:latest?(latest.passed?'pass':'fail'):(required?'missing':'optional')}});
 return {required,cells,ready:cells.every(c=>c.status==='pass'||c.status==='optional'),runs};
}
export function qaReady(db,j,v){return !!v?.passed&&runtimeSummary(db,j,v).ready}
export function accMatrix(db,j,v){
 if(!v)return {required:!!j.qa_matrix_required,cells:[],ready:false,legacy:false};
 const records=all(db,'SELECT * FROM acc_evidence WHERE tenant_id=? AND job_id=? AND version_id=? ORDER BY created_at DESC,rowid DESC',j.tenant_id,j.id,v.id);
 const cells=jobProfiles(j).flatMap(p=>expectedPairs(j,v).map(pair=>{const latest=records.find(r=>r.target===p.code&&r.lang===pair.lang&&r.format===pair.format&&r.version_hash===v.hash);return {...pair,target:p.code,profileVersion:p.version,status:latest?.result||'missing',latest:latest||null}}));
 const legacy=!j.qa_matrix_required&&records.find(r=>r.target==='HUB'&&!r.lang&&!r.format)?.result==='pass';
 // If any individual evidence has been recorded, it must be complete; no aggregate overrides it.
 const hasCells=records.some(r=>r.lang!=null||r.format!=null);
 return {required:!!j.qa_matrix_required,cells,legacy:!!legacy&&!hasCells,ready:cells.length>0&&(cells.every(c=>c.status==='pass')||legacy&&!hasCells)};
}
