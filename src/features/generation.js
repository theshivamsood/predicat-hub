import {Router} from 'express';
import {z} from 'zod';
import {all,get,run,transaction} from '../db.js';
import {audit,dto,etag,fail,forbidden,guard,id,json,now,parse,sha,uuid,url} from '../shared.js';
import {jobWriteAccess,jobRoles,needRole,studioRoles} from './auth.js';
import {requirePermission} from './permissions.js';
import {artifact,requiredCreativePairs,storeCreativeVersion} from './creative.js';
import {checkPackage} from './qa-static.js';
import {jobProfiles,qaReady} from './qa-policy.js';
import {simulationTimestamp,simulatedHtml} from './preview-clock.js';
import {renderCreative} from './studio.js';
import {PRESETS,renderPreset} from './generation-renderer.js';

const color=z.string().regex(/^#[0-9a-fA-F]{6}$/),utc=z.string().refine(v=>!!simulationTimestamp(v),'Use canonical UTC timestamps (2000–2100).');
const copy=z.string().max(400),asset=uuid.nullable().default(null);
const phase=z.object({from:utc,to:utc,headline:copy.min(1),body:copy.default(''),cta:copy.min(1),heroAssetId:asset}).strict();
const locale=z.object({lang:z.string().min(1).max(35),headline:copy.default(''),body:copy.default(''),cta:copy.default(''),headlineFallback:z.boolean().default(false),heroAssetId:asset,logoAssetId:asset,phases:z.array(phase).max(12).default([]),countdownEndText:z.string().max(120).default(''),variables:z.record(z.string().regex(/^[A-Za-z0-9_]+$/).max(80),z.string().max(1000)).default({})}).strict();
const inputSchema=z.object({
 schemaVersion:z.literal(1),template:z.enum(['offer','image-led','studio']),templateVersion:z.literal(1),
 background:color.default('#152d58'),foreground:color.default('#ffffff'),accent:color.default('#f8cf56'),ctaColor:color.default('#172b4d'),
 clickUrl:url.or(z.literal('')).default(''),countdown:z.object({target:utc}).strict().nullable().default(null),
 templateRefs:z.array(z.object({format:z.string().regex(/^\d{2,4}x\d{2,4}$/),id:uuid,revision:z.number().int().positive()}).strict()).max(30).default([]),
 localized:z.array(locale).max(30)
}).strict();
const pairSchema=z.object({lang:z.string().min(1).max(35),format:z.string().regex(/^\d{2,4}x\d{2,4}$/)}).strict();
const previewSchema=z.object({config:inputSchema,pair:pairSchema,simulateAt:utc.optional()}).strict();
const variableKeys=c=>[...new Set(c.layers.flatMap(l=>l.type==='text'?[...l.content.matchAll(/\{\{([A-Za-z0-9_]+)\}\}/g)].map(m=>m[1]):[]))].sort();
function access(db,req,checkVersion=false){
 const ctx=requirePermission(requirePermission(req.ctx,'studio.manage'),'creatives.upload');
 needRole(ctx,studioRoles,'Pro');if(!ctx.tenant.studio_enabled)forbidden('Creative generation requires the enabled Pro Studio module.');
 const j=jobWriteAccess(db,ctx,req.params.id,studioRoles);if(checkVersion)etag(req,j);
 return {ctx,j,tid:ctx.tenant.id};
}
function stage(db,j,tid){
 if(j.type==='Static')fail(409,'generation.unsupported_type','This generator creates HTML5 creatives. Static image production is not supported yet.');
 const kind=j.status==='InProgress'?'master':j.status==='AccTest'&&j.approved_master_id?'candidate':null;
 guard(!!kind,'Start production after the estimate is approved and developer assigned, or return to localization after master approval.');
 const estimate=get(db,"SELECT id FROM estimates WHERE tenant_id=? AND job_id=? AND id=? AND state='approved'",tid,j.id,j.estimate_id);
 guard(!!estimate&&!!j.developer_id,'Approved estimate and assigned developer required.');
 if(kind==='candidate'){const master=get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND job_id=? AND id=?',tid,j.id,j.approved_master_id);guard(qaReady(db,j,master),'Approved master or passing QA missing.')}
 const pairs=requiredCreativePairs(j,kind);
 guard(pairs.length>0&&pairs.length<=30,'Generation requires 1–30 new language/format variants. For a single-language candidate use the existing candidate upload flow.');
 return {kind,pairs};
}
function verifyConfig(db,j,tid,config,pairs){
 const langs=[...new Set(pairs.map(p=>p.lang))],formats=[...new Set(pairs.map(p=>p.format))];
 if(config.localized.length!==langs.length||new Set(config.localized.map(v=>v.lang)).size!==langs.length||!config.localized.every(l=>langs.includes(l.lang)))fail(422,'generation.languages','Provide one localized input for every required language; no silent translation fallback.');
 const templates=new Map(),assets=new Map();let totalAssets=0;
 function addAsset(aid){if(!aid||assets.has(aid))return;const meta=get(db,'SELECT size FROM brand_assets WHERE tenant_id=? AND client_id=? AND id=?',tid,j.client_id,aid);if(!meta)fail(404,'resource.not_found','Brand asset not found for this client.');totalAssets+=meta.size;guard(totalAssets<=16*1024*1024,'Selected brand assets exceed 16 MiB. Choose smaller assets.');const a=get(db,'SELECT * FROM brand_assets WHERE tenant_id=? AND client_id=? AND id=?',tid,j.client_id,aid);if(!a)fail(404,'resource.not_found','Brand asset not found for this client.');guard(sha(a.bytes)===a.hash,'Brand asset checksum mismatch.');assets.set(aid,a)}
 if(config.template==='studio'){
  if(config.templateRefs.length!==formats.length||new Set(config.templateRefs.map(r=>r.format)).size!==formats.length||!config.templateRefs.every(r=>formats.includes(r.format)))fail(422,'generation.formats','Choose one exact client template revision per required format.');
  if(config.countdown||config.localized.some(l=>l.phases.length||l.heroAssetId||l.logoAssetId||l.headlineFallback))fail(422,'generation.modules','Studio template revisions use their saved layout and assets. Preset phase/countdown/asset overrides are not supported for Studio templates.');
  for(const ref of config.templateRefs){const r=get(db,'SELECT tr.*,t.client_id FROM template_revisions tr JOIN templates t ON t.tenant_id=tr.tenant_id AND t.id=tr.template_id WHERE tr.tenant_id=? AND tr.template_id=? AND tr.revision=? AND t.client_id=?',tid,ref.id,ref.revision,j.client_id);if(!r)fail(404,'resource.not_found','Template revision not found for this client.');const c=parse(r.config);if(c.width+'x'+c.height!==ref.format)fail(422,'generation.format_mismatch','Template dimensions do not match '+ref.format+'.');templates.set(ref.format,{ref,config:c,keys:variableKeys(c),name:r.name});for(const l of c.layers)if(l.type==='image')addAsset(l.assetId)}
  const keys=[...new Set([...templates.values()].flatMap(t=>t.keys))];
  for(const l of config.localized){const missing=keys.filter(k=>typeof l.variables[k]!=='string'||!l.variables[k].trim());if(missing.length)fail(422,'translation.missing',l.lang+': '+missing.join(', '));if(Object.keys(l.variables).some(k=>!keys.includes(k)))fail(422,'generation.variables','Unknown variable in '+l.lang+'.')}
 }else{
  if(config.templateRefs.length)fail(422,'generation.templates','Presets cannot reference Studio template revisions.');
  for(const l of config.localized){
   if(!l.headline.trim()||!l.cta.trim())fail(422,'translation.missing',l.lang+': headline and CTA are required.');
   if(l.headlineFallback)fail(422,'generation.fallback','Explicit localized copy is required; automatic fallback is not enabled.');
   if(config.countdown&&!l.countdownEndText.trim())fail(422,'translation.missing',l.lang+': countdown end text is required.');
   if(Object.keys(l.variables).length)fail(422,'generation.variables','Studio variable inputs are not supported on presets.');
   addAsset(l.heroAssetId);addAsset(l.logoAssetId);
   l.phases.sort((a,b)=>a.from.localeCompare(b.from));
   for(let i=0;i<l.phases.length;i++){const p=l.phases[i];if(p.from>=p.to||i>0&&l.phases[i-1].to>p.from)fail(422,'phases.overlap',l.lang+': phases must have positive durations and not overlap.');if(!p.headline.trim()||!p.cta.trim())fail(422,'translation.missing',l.lang+': phase headline and CTA required.');addAsset(p.heroAssetId)}
  }
 }
 const assetUrl=aid=>{const a=assets.get(aid);return a?'data:'+a.mime+';base64,'+Buffer.from(a.bytes).toString('base64'):''};
 const assetMap=new Map([...assets].map(([aid])=>[aid,assetUrl(aid)]));
 return {config,templates,assets,assetMap,assetUrl};
}
function variant(j,p,resolved){
 const {config,templates,assets,assetMap,assetUrl}=resolved,l=config.localized.find(x=>x.lang===p.lang);
 let html,template,usedAssets;
 if(config.template==='studio'){
  const t=templates.get(p.format),keys=t.keys,variables=Object.fromEntries(keys.map(k=>[k,l.variables[k]]));
  html=renderCreative(t.config,variables,assetMap).replace('<html lang="en">','<html lang="'+p.lang.toLowerCase()+'">');
  // renderCreative escapes variable text; replace only its own fixed clickTag initializer with safe JSON.
  if(config.clickUrl)html=html.replace('var clickTag="";','var clickTag='+JSON.stringify(config.clickUrl).replace(/[<>&]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))+';');
  template={code:'studio',id:t.ref.id,revision:t.ref.revision,name:t.name};usedAssets=t.config.layers.filter(x=>x.type==='image').map(x=>x.assetId);
 }else{
  html=renderPreset(config,l,p.format,assetUrl,p.lang);template={code:config.template,revision:1};usedAssets=[l.heroAssetId,l.logoAssetId,...l.phases.map(x=>x.heroAssetId)].filter(Boolean);
 }
 const bytes=Buffer.from(html);guard(bytes.length<=8*1024*1024,'A generated HTML file exceeds 8 MiB. Use smaller brand assets.');
 const item={...artifact('index.html',bytes),...p};
 const qa={...p,profiles:jobProfiles(j).map(p=>({code:p.code,version:p.version})),...checkPackage([item],p.format,j.type,jobProfiles(j))};
 const trace={...p,template,configSchema:1,inputs:l,assets:[...new Set(usedAssets)].map(aid=>({id:aid,sha256:assets.get(aid).hash})),hash:item.hash};
 return {item,qa,trace};
}
export function generationRoutes(db){
 const r=Router(),cache=new Map(),TTL=5*60*1000,MAX_CACHE=16*1024*1024;
 function cleanup(){for(const [k,v] of cache)if(v.until<=Date.now())cache.delete(k)}
 r.get('/jobs/:id/generation',(req,res)=>{
  const {ctx,j,tid}=access(db,req);const history=all(db,`SELECT g.version_id,g.template_code,g.template_version,g.config_schema,g.config_json,g.variant_trace,g.created_at,v.number,v.kind FROM creative_generation_runs g JOIN creative_versions v ON v.tenant_id=g.tenant_id AND v.id=g.version_id WHERE g.tenant_id=? AND g.job_id=? ORDER BY v.number DESC LIMIT 20`,tid,j.id).map(x=>({versionId:x.version_id,template:x.template_code,templateVersion:x.template_version,configSchema:x.config_schema,config:parse(x.config_json),trace:parse(x.variant_trace),createdAt:x.created_at,number:x.number,kind:x.kind}));
  let eligible=null,reason=null;try{eligible=stage(db,j,tid)}catch(e){if(e.status===409||e.status===422)reason=e.message;else throw e}
  const templates=all(db,`SELECT t.id,r.revision,r.name,r.config FROM templates t JOIN template_revisions r ON r.tenant_id=t.tenant_id AND r.template_id=t.id WHERE t.tenant_id=? AND t.client_id=? ORDER BY t.name,r.revision DESC`,tid,j.client_id).map(t=>{const c=parse(t.config);return {id:t.id,revision:t.revision,name:t.name,format:c.width+'x'+c.height,variables:variableKeys(c)}});
  // Reuse a previous configuration, not its approvals or creative version. Developers
  // only see configurations from jobs still readable under their scoped assignment.
  const readable=new Set(all(db,'SELECT * FROM jobs WHERE tenant_id=? AND client_id=? AND id!=?',tid,j.client_id,j.id).filter(x=>jobRoles(db,ctx,x).some(r=>studioRoles.includes(r))).map(x=>x.id));
  const reusable=all(db,`SELECT g.job_id,g.version_id,g.template_code,g.config_json,g.created_at,v.number,j.title,j.reference FROM creative_generation_runs g JOIN creative_versions v ON v.tenant_id=g.tenant_id AND v.id=g.version_id JOIN jobs j ON j.tenant_id=g.tenant_id AND j.id=g.job_id WHERE g.tenant_id=? AND j.client_id=? AND j.id!=? AND j.id IN (SELECT value FROM json_each(?)) ORDER BY g.created_at DESC LIMIT 20`,tid,j.client_id,j.id,json([...readable])).map(g=>({versionId:g.version_id,title:g.title,reference:g.reference,number:g.number,template:g.template_code,config:parse(g.config_json),createdAt:g.created_at}));
  res.json({eligible,reason,version:j.version,presets:PRESETS,templates,reusable,assets:all(db,'SELECT id,name,mime,size FROM brand_assets WHERE tenant_id=? AND client_id=? ORDER BY name',tid,j.client_id),history});
 });
 r.post('/jobs/:id/generation/preview',(req,res)=>{
  const {ctx,j,tid}=access(db,req,true),{pairs}=stage(db,j,tid),b=dto(previewSchema,req.body);
  guard(pairs.some(p=>p.lang===b.pair.lang&&p.format===b.pair.format),'Choose a required language and format.');
  const result=variant(j,b.pair,verifyConfig(db,j,tid,b.config,pairs)),token=id();
  cleanup();const bytes=b.simulateAt?simulatedHtml(result.item.bytes,simulationTimestamp(b.simulateAt)):result.item.bytes;
  for(const [k,v] of cache)if(v.tenant===tid&&v.actor===ctx.user.id&&v.job===j.id)cache.delete(k);
  while(cache.size&&([...cache.values()].reduce((s,v)=>s+v.bytes.length,0)+bytes.length>MAX_CACHE||cache.size>=32))cache.delete(cache.keys().next().value);
  cache.set(token,{tenant:tid,actor:ctx.user.id,job:j.id,version:j.version,bytes,until:Date.now()+TTL});
  res.json({previewUrl:'/api/v1/t/'+tid+'/jobs/'+j.id+'/generation/preview/'+token,qa:result.qa,hash:result.item.hash,simulated:!!b.simulateAt});
 });
 r.get('/jobs/:id/generation/preview/:token',(req,res)=>{
  const {ctx,j,tid}=access(db,req);stage(db,j,tid);cleanup();const v=cache.get(req.params.token);
  if(!v||v.tenant!==tid||v.actor!==ctx.user.id||v.job!==j.id||v.version!==j.version)fail(404,'resource.not_found','Draft preview expired or unavailable.');
  res.set({'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; frame-src 'none'; base-uri 'none'; frame-ancestors 'self'",'Cross-Origin-Resource-Policy':'cross-origin','Cache-Control':'no-store','X-Frame-Options':'SAMEORIGIN','Referrer-Policy':'no-referrer'}).send(v.bytes);
 });
 r.post('/jobs/:id/generation',(req,res)=>{
  const {ctx,j,tid}=access(db,req,true),{kind,pairs}=stage(db,j,tid),b=dto(inputSchema,req.body);
  // Synchronous bounded batch. No external calls. Entire job version and provenance commit atomically.
  const resolved=verifyConfig(db,j,tid,b,pairs),items=[],qa=[],traces=[];let size=0;
  for(const p of pairs){const v=variant(j,p,resolved);size+=v.item.size;guard(size<=32*1024*1024,'Generated batch exceeds 32 MiB. Use smaller assets.');items.push(v.item);qa.push(v.qa);traces.push(v.trace)}
  const result=transaction(db,()=>{
   const stored=storeCreativeVersion(db,ctx,j,kind,items,qa,{source:'generation'});
   run(db,'INSERT INTO creative_generation_runs VALUES(?,?,?,?,?,?,?,?,?,?)',tid,stored.id,j.id,b.template,1,1,json(b),json(traces),ctx.user.id,now());
   run(db,'INSERT INTO usage_events VALUES(?,?,?,?,?)',tid,id(),'generation.variants',pairs.length,now());audit(db,ctx,'generation.commit','job',j.id,{version:stored.id,count:pairs.length,template:b.template,templateVersion:1});
   return stored;
  });
  res.status(201).json({...result,count:pairs.length});
 });
 return r;
}
