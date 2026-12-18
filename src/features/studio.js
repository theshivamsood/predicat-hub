import { Router } from 'express';
import { languageTag } from './policy.js';
import multer from 'multer';
import yazl from 'yazl';
import { z } from 'zod';
import { all,get,run,transaction } from '../db.js';
import { audit,dto,etag,fail,forbidden,guard,id,json,now,parse,sha,text,uuid } from '../shared.js';
import { canClient,needRole,studioRoles } from './auth.js';

const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:1}});
const hex=z.string().regex(/^#[0-9a-fA-F]{6}$/);
const animation=z.object({type:z.enum(['fade','slide','scale']),start:z.number().min(0).max(60),duration:z.number().min(.1).max(30)});
const layer=z.object({id:uuid,type:z.enum(['text','rectangle','image']),name:text(80),x:z.number().min(-4000).max(4000),y:z.number().min(-4000).max(4000),width:z.number().min(1).max(4000),height:z.number().min(1).max(4000),color:hex,background:hex,opacity:z.number().min(0).max(1),fontSize:z.number().min(6).max(300),content:z.string().max(800),assetId:uuid.optional(),animations:z.array(animation).max(8).default([])});
const configSchema=z.object({width:z.number().int().min(10).max(4000),height:z.number().int().min(10).max(4000),background:hex,duration:z.number().min(1).max(60),layers:z.array(layer).max(60)});
const htmlEscape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function ensureStudio(req){needRole(req.ctx,studioRoles,'Pro');if(!req.ctx.tenant.studio_enabled)forbidden('Creative Studio is not enabled for this workspace.')}
function client(req,db,cid){const c=get(db,'SELECT * FROM clients WHERE tenant_id=? AND id=?',req.ctx.tenant.id,cid);if(!c||!canClient(req.ctx,c,['ProductionManager','Developer','TenantAdmin','OrderingCustomer']))fail(404,'resource.not_found','Client not found.');return c}
function validateAssets(db,t,c,config){for(const l of config.layers)if(l.type==='image'){guard(!!l.assetId&&!!get(db,'SELECT 1 FROM brand_assets WHERE tenant_id=? AND client_id=? AND id=?',t,c,l.assetId),'Image layer requires a client-owned brand asset.')}}
export function renderCreative(config,variables={},assets=new Map()){
 const layers=config.layers.map((l,i)=>{
  const content=l.content.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g,(m,k)=>variables[k]??m);
  const a=l.animations.map((v,n)=>'layer'+i+'a'+n+' '+v.duration+'s '+v.start+'s both').join(',');
  const keyframes=l.animations.map((v,n)=>'@keyframes layer'+i+'a'+n+'{'+(v.type==='fade'?'from{opacity:0}to{opacity:'+l.opacity+'}':v.type==='slide'?'from{transform:translateX(-35px)}to{transform:translateX(0)}':'from{transform:scale(.7)}to{transform:scale(1)}')+'}').join('');
  const style='position:absolute;left:'+l.x+'px;top:'+l.y+'px;width:'+l.width+'px;height:'+l.height+'px;opacity:'+l.opacity+';color:'+l.color+';font-size:'+l.fontSize+'px;background:'+ (l.type==='rectangle'?l.background:'transparent')+';overflow:hidden;'+(a?'animation:'+a+';':'');
  const inside=l.type==='text'?htmlEscape(content):l.type==='image'?'<img alt="" style="width:100%;height:100%;object-fit:contain" src="'+htmlEscape(assets.get(l.assetId)??'')+'">':'';
  return '<style>'+keyframes+'</style><div style="'+style+'">'+inside+'</div>';
 }).join('');
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="ad.size" content="width='+config.width+',height='+config.height+'"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font:Arial,sans-serif;}#ad{position:relative;width:'+config.width+'px;height:'+config.height+'px;background:'+config.background+';overflow:hidden;}#ad div{box-sizing:border-box;font-family:Arial,sans-serif;white-space:pre-wrap;}</style></head><body><div id="ad">'+layers+'</div><script>var clickTag="";document.getElementById("ad").addEventListener("click",function(){if(clickTag&&/^https?:/.test(clickTag))window.open(clickTag,"_blank","noopener")});</script></body></html>';
}
export function studioRoutes(db){
 const r=Router(),t=req=>req.ctx.tenant.id;
 r.get('/brand-assets',(req,res)=>{const allowed=all(db,'SELECT * FROM clients WHERE tenant_id=?',t(req)).filter(c=>canClient(req.ctx,c,['TenantAdmin','ProductionManager','Developer','OrderingCustomer'])).map(c=>c.id);res.json(all(db,'SELECT id,client_id,name,mime,size,created_at FROM brand_assets WHERE tenant_id=? ORDER BY name',t(req)).filter(a=>allowed.includes(a.client_id)))});
 r.post('/brand-assets',upload.single('file'),(req,res)=>{needRole(req.ctx,['TenantAdmin','ProductionManager'],'Basic');const c=client(req,db,dto(uuid,req.body.clientId));const f=req.file;guard(!!f,'Select an image.');const sig=f.buffer.subarray(0,12);const mime=sig.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'image/png':sig[0]===255&&sig[1]===216&&sig[2]===255?'image/jpeg':sig.subarray(0,4).toString()==='RIFF'&&sig.subarray(8,12).toString()==='WEBP'?'image/webp':null;guard(!!mime,'Only verified PNG/JPEG/WebP images allowed.');const aid=id();
  transaction(db,()=>{const used=get(db,'SELECT coalesce(sum(size),0) n FROM artifacts WHERE tenant_id=?',t(req)).n+get(db,'SELECT coalesce(sum(size),0) n FROM brand_assets WHERE tenant_id=?',t(req)).n+get(db,'SELECT coalesce(sum(coalesce(length(initial_png),0)+coalesce(length(final_png),0)),0) n FROM qa_browser_runs WHERE tenant_id=?',t(req)).n;guard(used+f.size<=req.ctx.tenant.storage_limit,'Storage quota reached.');run(db,'INSERT INTO brand_assets VALUES(?,?,?,?,?,?,?,?,?)',t(req),aid,c.id,dto(text(200),req.body.name||f.originalname),mime,f.buffer,f.size,sha(f.buffer),now());audit(db,req.ctx,'brand.upload','brandAsset',aid)});res.status(201).json({id:aid})
 });
 r.get('/brand-assets/:id/content',(req,res)=>{const a=get(db,'SELECT * FROM brand_assets WHERE tenant_id=? AND id=?',t(req),req.params.id);if(!a)fail(404,'resource.not_found','Asset not found.');client(req,db,a.client_id);res.type(a.mime).set('Cache-Control','no-store').send(Buffer.from(a.bytes))});
 r.get('/studio/templates',(req,res)=>{ensureStudio(req);const allowed=all(db,'SELECT * FROM clients WHERE tenant_id=?',t(req)).filter(c=>canClient(req.ctx,c,studioRoles)).map(c=>c.id);res.json(all(db,'SELECT * FROM templates WHERE tenant_id=? ORDER BY updated_at DESC',t(req)).filter(a=>allowed.includes(a.client_id)).map(a=>({...a,config:parse(a.config)})))});
 r.post('/studio/templates',(req,res)=>{ensureStudio(req);const b=dto(z.object({clientId:uuid,name:text(120),config:configSchema}),req.body);const c=client(req,db,b.clientId);validateAssets(db,t(req),c.id,b.config);guard(new Set(b.config.layers.map(l=>l.id)).size===b.config.layers.length,'Layer IDs must be unique.');const tid=id();transaction(db,()=>{run(db,'INSERT INTO templates VALUES(?,?,?,?,?,1,?,?)',t(req),tid,c.id,b.name,json(b.config),now(),now());run(db,'INSERT INTO template_revisions VALUES(?,?,?,?,?,?)',t(req),tid,1,b.name,json(b.config),now());audit(db,req.ctx,'template.create','template',tid)});res.status(201).json({id:tid})});
 r.put('/studio/templates/:id',(req,res)=>{ensureStudio(req);const x=get(db,'SELECT * FROM templates WHERE tenant_id=? AND id=?',t(req),req.params.id);if(!x)fail(404,'resource.not_found','Template not found.');client(req,db,x.client_id);etag(req,{version:x.revision});const b=dto(z.object({name:text(120),config:configSchema}),req.body);validateAssets(db,t(req),x.client_id,b.config);guard(new Set(b.config.layers.map(l=>l.id)).size===b.config.layers.length,'Layer IDs must be unique.');transaction(db,()=>{run(db,'INSERT OR IGNORE INTO template_revisions VALUES(?,?,?,?,?,?)',t(req),x.id,x.revision,x.name,x.config,x.updated_at);run(db,'INSERT INTO template_revisions VALUES(?,?,?,?,?,?)',t(req),x.id,x.revision+1,b.name,json(b.config),now());run(db,'UPDATE templates SET name=?,config=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=? AND revision=?',b.name,json(b.config),now(),t(req),x.id,x.revision);audit(db,req.ctx,'template.update','template',x.id,{revision:x.revision+1})});res.json({revision:x.revision+1})});
 r.post('/studio/templates/:id/generate',(req,res)=>{
  ensureStudio(req);const x=get(db,'SELECT * FROM templates WHERE tenant_id=? AND id=?',t(req),req.params.id);if(!x)fail(404,'resource.not_found','Template not found.');client(req,db,x.client_id);
  const b=dto(z.object({variants:z.array(z.object({language:languageTag,variables:z.record(z.string().regex(/^[A-Za-z0-9_]+$/),z.string().max(1000))})).min(1).max(20)}),req.body);
  guard(new Set(b.variants.map(v=>v.language)).size===b.variants.length,'Duplicate language.');const config=parse(x.config),assetMap=new Map();
  for(const l of config.layers)if(l.type==='image'&&l.assetId){const a=get(db,'SELECT * FROM brand_assets WHERE tenant_id=? AND client_id=? AND id=?',t(req),x.client_id,l.assetId);guard(!!a,'Image asset missing.');assetMap.set(l.assetId,'data:'+a.mime+';base64,'+Buffer.from(a.bytes).toString('base64'))}
  const zip=new yazl.ZipFile();for(const v of b.variants)zip.addBuffer(Buffer.from(renderCreative(config,v.variables,assetMap)),v.language+'/'+config.width+'x'+config.height+'/index.html');zip.end();
  transaction(db,()=>{run(db,'INSERT INTO usage_events VALUES(?,?,?,?,?)',t(req),id(),'generation.variants',b.variants.length,now());audit(db,req.ctx,'generation.draft','template',x.id,{revision:x.revision,count:b.variants.length})});
  res.type('application/zip').attachment('creative-drafts.zip');zip.outputStream.on('error',e=>res.destroy(e));zip.outputStream.pipe(res);
 });
 return r;
}
