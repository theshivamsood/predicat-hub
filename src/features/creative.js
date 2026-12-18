import { requirePermission } from './permissions.js';
import { tenantContext } from './auth.js';
import { Router } from 'express';
import multer from 'multer';
import yauzl from 'yauzl';
import { z } from 'zod';
import { extname, posix } from 'node:path';
import { all,get,run,transaction } from '../db.js';
import { audit,dto,etag,fail,forbidden,guard,id,json,now,parse,sha,text,url } from '../shared.js';
import { canVersion,isStudio,jobAccess,jobWriteAccess,sharedTo } from './auth.js';
import { touch,notifyJob } from './jobs.js';
import { simulationTimestamp,simulatedHtml } from './preview-clock.js';
import { checkPackage } from './qa-static.js';
import { jobProfiles,expectedPairs,qaReady } from './qa-policy.js';
import { runBrowserQA,runtimeAvailability } from './qa-runtime.js';

const MAX_FILE=8*1024*1024,MAX_PACKAGE=24*1024*1024,MAX_COUNT=150;
const MIME={'.html':'text/html; charset=utf-8','.htm':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.png':'image/png','.jpeg':'image/jpeg','.jpg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.json':'application/json; charset=utf-8'};
const imageMime=x=>x.startsWith('image/');
const validName=name=>name.length<=180&&name.split('/').every(s=>s!=='.'&&s!=='..'&&/^[a-zA-Z0-9][a-zA-Z0-9_. -]*$/.test(s))&&!name.includes('\\');
const mediaUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:MAX_FILE,files:30,fields:3,fieldSize:100000,parts:35}});
const asBuffer=x=>Buffer.from(x);
function validImage(bytes,mime){
 if(mime==='image/png')return bytes.length>=24&&Buffer.from(bytes.subarray(0,8)).equals(Buffer.from('89504e470d0a1a0a','hex'));
 if(mime==='image/jpeg')return bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
 if(mime==='image/gif')return ['GIF87a','GIF89a'].includes(bytes.subarray(0,6).toString());
 if(mime==='image/webp')return bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
 return false;
}
export function artifact(name,bytes){
 const mime=MIME[extname(name).toLowerCase()];
 guard(validName(name)&&!!mime,'Unsupported or unsafe file: '+name);
 if(imageMime(mime))guard(validImage(bytes,mime),'Image signature is invalid: '+name);
 return {filename:name,mime,bytes,hash:sha(bytes),size:bytes.length};
}
export function unpackZip(buffer){
 return new Promise((resolve,reject)=>{
  let done=false,zip,expanded=0;const items=[],names=new Set();
  const abort=e=>{if(done)return;done=true;try{zip?.close()}catch{}reject(e)};
  yauzl.fromBuffer(buffer,{lazyEntries:true,validateEntrySizes:true,strictFileNames:true},(err,zf)=>{
   if(err)return abort(err);zip=zf;if(zip.entryCount>MAX_COUNT)return abort(new Error('ZIP has too many entries'));
   zip.on('error',abort);zip.on('end',()=>{if(!done){done=true;resolve(items)}});
   zip.on('entry',entry=>{
    try {
     const name=entry.fileName;
     if(name.endsWith('/')){if(!validName(name.slice(0,-1)))throw Error('Unsafe directory');zip.readEntry();return}
     if(!validName(name)||names.has(name.toLowerCase())||((entry.externalFileAttributes>>>16)&0xf000)===0xa000)throw Error('Unsafe or duplicate ZIP path');
     names.add(name.toLowerCase());expanded+=entry.uncompressedSize;
     if(expanded>MAX_PACKAGE||entry.uncompressedSize>MAX_FILE||entry.uncompressedSize>Math.max(entry.compressedSize,1)*200)throw Error('ZIP expansion limit exceeded');
     zip.openReadStream(entry,(e,stream)=>{if(e)return abort(e);const chunks=[];let total=0;stream.on('error',abort);stream.on('data',chunk=>{total+=chunk.length;if(total>MAX_FILE){stream.destroy();abort(Error('ZIP entry too large'))}else chunks.push(chunk)});stream.on('end',()=>{if(done)return;try{items.push(artifact(name,Buffer.concat(chunks)));zip.readEntry()}catch(e){abort(e)}})});
    }catch(e){abort(e)}
   });zip.readEntry();
  });
 });
}
export async function inspectPackage(file,format,type,profiles){
 let items;
 const ext=extname(file.originalname).toLowerCase();
 if(ext==='.zip'){try{items=await unpackZip(file.buffer)}catch(e){fail(422,'package.unsafe','ZIP rejected: '+e.message)}}
 else if(['.html','.htm'].includes(ext))items=[artifact('index.html',file.buffer)];
 else if(imageMime(MIME[ext]||''))items=[artifact('index'+ext,file.buffer)];
 else fail(422,'package.unsupported','Upload HTML, ZIP or PNG/JPEG/GIF/WebP.');
 return {items,...checkPackage(items,format,type,profiles)};
}
function asManifest(items){return items.map(({lang,format,filename,hash,size})=>({lang,format,filename,hash,size})).sort((a,b)=>a.lang.localeCompare(b.lang)||a.format.localeCompare(b.format)||a.filename.localeCompare(b.filename,'en',{sensitivity:'variant'}))}
function storageBytes(db,t){return get(db,'SELECT coalesce(sum(size),0) n FROM artifacts WHERE tenant_id=?',t).n+get(db,'SELECT coalesce(sum(size),0) n FROM brand_assets WHERE tenant_id=?',t).n+get(db,'SELECT coalesce(sum(coalesce(length(initial_png),0)+coalesce(length(final_png),0)),0) n FROM qa_browser_runs WHERE tenant_id=?',t).n}
// Caller owns the transaction and must have checked current authorization and If-Match.
export function storeCreativeVersion(db,ctx,j,kind,collected,qa,{vid=id(),source='upload'}={}){
 const tid=ctx.tenant.id;
 guard(kind==='master'?j.status==='InProgress':kind==='candidate'&&j.status==='AccTest'&&!!j.approved_master_id,'Creative creation not permitted at this stage.');
 const required=requiredCreativePairs(j,kind);
 const actual=new Set(collected.map(a=>a.lang+'|'+a.format));
 guard(actual.size===required.length&&required.every(p=>actual.has(p.lang+'|'+p.format)),'Create every required language/format pair exactly once.');
 guard(collected.reduce((n,a)=>n+a.size,0)<=64*1024*1024,'Expanded creative set exceeds 64 MiB.');
   if(kind==='candidate'){
    const master=get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND id=? AND job_id=?',tid,j.approved_master_id,j.id);guard(qaReady(db,j,master),'Approved master or passing QA missing.');
    const masterFiles=all(db,'SELECT lang,format,filename,mime,bytes,hash,size FROM artifacts WHERE tenant_id=? AND version_id=?',tid,master.id);collected.push(...masterFiles);for(const p of expectedPairs(j,master)){const result=checkPackage(masterFiles.filter(a=>a.lang===p.lang&&a.format===p.format),p.format,j.type,jobProfiles(j));qa.push({...p,profiles:jobProfiles(j).map(p=>({code:p.code,version:p.version})),...result})}
   }
   const used=storageBytes(db,tid),size=collected.reduce((s,a)=>s+a.size,0);guard(size<=64*1024*1024,'Expanded creative set exceeds 64 MiB.');guard(used+size<=ctx.tenant.storage_limit,'Tenant storage quota reached.');
   // SQL binary collation matches the deterministic query order used at lock time.
   const manifest=collected.map(({lang,format,filename,hash,size})=>({lang,format,filename,hash,size})).sort((a,b)=>{for(const k of ['lang','format','filename']){if(a[k]<b[k])return -1;if(a[k]>b[k])return 1}return 0});
   const number=get(db,'SELECT coalesce(max(number),0)+1 n FROM creative_versions WHERE tenant_id=? AND job_id=?',tid,j.id).n;
   const passed=qa.length>0&&qa.every(a=>a.passed);
   run(db,'INSERT INTO creative_versions VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',tid,vid,j.id,number,kind,kind==='candidate'?j.approved_master_id:null,json(manifest),sha(json(manifest)),json(qa),+passed,ctx.user.id,now());
   for(const a of collected)run(db,'INSERT INTO artifacts VALUES(?,?,?,?,?,?,?,?,?,?)',tid,id(),vid,a.lang,a.format,a.filename,a.mime,a.bytes,a.hash,a.size);
   touch(db,ctx,j,kind==='master'?{master_id:vid}:{candidate_id:vid});audit(db,ctx,source==='generation'?'version.generate':'version.upload','job',j.id,{version:vid,number,passed});run(db,'INSERT INTO usage_events VALUES(?,?,?,?,?)',tid,id(),'storage.bytes',size,now());notifyJob(db,ctx,j.id,j.reference+': new creative version','studio',{kind:'version',versionId:vid});
 return {id:vid,qa,passed:qa.every(x=>x.passed)};
}
export function requiredCreativePairs(j,kind){
 return (kind==='master'?[j.master_lang]:parse(j.languages).filter(l=>l!==j.master_lang)).flatMap(lang=>parse(j.formats).map(format=>({lang,format})));
}

export function creativeRoutes(db,config){
 const r=Router(),t=req=>req.ctx.tenant.id;
 r.post('/jobs/:id/versions',mediaUpload.array('files',30),async(req,res)=>{
  let j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','Developer']);etag(req,j);
  const b=dto(z.object({kind:z.enum(['master','candidate']),pairs:z.array(z.object({lang:text(35),format:text(10)})).max(30)}),{kind:req.body.kind,pairs:JSON.parse(req.body.pairs||'[]')});
  const files=req.files??[];guard(files.length===b.pairs.length,'Each upload must have one language/format pair.');
  guard(files.reduce((a,f)=>a+f.size,0)<=32*1024*1024,'Upload batch exceeds 32 MiB.');
  const langs=parse(j.languages),formats=parse(j.formats),kind=b.kind;
  guard(kind==='master'?j.status==='InProgress':j.status==='AccTest'&&!!j.approved_master_id,'Upload not permitted at this stage.');
  const expected=(kind==='master'?[j.master_lang]:langs.filter(l=>l!==j.master_lang)).flatMap(lang=>formats.map(format=>lang+'|'+format));
  guard(b.pairs.length===expected.length&&new Set(b.pairs.map(p=>p.lang+'|'+p.format)).size===expected.length&&b.pairs.every(p=>expected.includes(p.lang+'|'+p.format)),'Upload every required language/format pair exactly once.');
  let collected=[],qa=[];
  for(let i=0;i<files.length;i++){const p=b.pairs[i];const inspected=await inspectPackage(files[i],p.format,j.type,jobProfiles(j));for(const a of inspected.items)collected.push({...a,...p});qa.push({lang:p.lang,format:p.format,profiles:jobProfiles(j).map(p=>({code:p.code,version:p.version})),checks:inspected.checks,passed:inspected.passed});guard(collected.reduce((s,a)=>s+a.size,0)<=64*1024*1024,'Expanded creative set exceeds 64 MiB.')}
  const vid=id();
  transaction(db,()=>{
   tenantContext(db,req,res,()=>{});req.ctx=requirePermission(req.ctx,'creatives.upload');
   j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','Developer']);etag(req,j);
   storeCreativeVersion(db,req.ctx,j,kind,collected,qa,{vid});
  });
  res.status(201).json({id:vid,qa,passed:qa.every(x=>x.passed)});
 });
 r.get('/jobs/:id/versions/:vid/preview/:lang/:format/*path',(req,res)=>{
  const j=jobAccess(db,req.ctx,req.params.id);
  if(!canVersion(db,req.ctx,j,req.params.vid))fail(404,'resource.not_found','Version not found.');
  const v=get(db,'SELECT id FROM creative_versions WHERE tenant_id=? AND job_id=? AND id=?',t(req),j.id,req.params.vid);if(!v)fail(404,'resource.not_found','Version not found.');
  const name=Array.isArray(req.params.path)?req.params.path.join('/'):req.params.path;
  const a=get(db,'SELECT bytes,mime,filename,hash FROM artifacts WHERE tenant_id=? AND version_id=? AND lang=? AND format=? AND filename=?',t(req),v.id,req.params.lang,req.params.format,name);
  if(!a)fail(404,'resource.not_found','Artifact not found.');
  const prefix=config.publicUrl+'/api/v1/t/'+t(req)+'/jobs/'+j.id+'/versions/'+v.id+'/preview/'+req.params.lang+'/'+req.params.format+'/';
  // Sandbox origin is opaque; only files within this exact immutable creative variant can load.
  res.set({'Content-Type':a.mime,'Content-Security-Policy':"sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' "+prefix+"; style-src 'unsafe-inline' "+prefix+"; img-src data: blob: "+prefix+"; font-src data: "+prefix+"; media-src "+prefix+"; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; frame-ancestors 'self'; object-src 'none'","Cross-Origin-Resource-Policy":"cross-origin","Cache-Control":"no-store","X-Frame-Options":"SAMEORIGIN","Referrer-Policy":"no-referrer"});
  if(req.query.simulateAt!==undefined){
   const at=simulationTimestamp(req.query.simulateAt);
   if(!at||a.filename!=='index.html'||!a.mime.startsWith('text/html'))fail(422,'preview.simulation_invalid','Simulation requires a valid UTC timestamp (2000–2100) and an HTML entry point.');
   res.set('X-Hub-Preview-Mode','simulation');res.send(simulatedHtml(a.bytes,at));return;
  }
  res.send(asBuffer(a.bytes));
 });
 r.get('/qa/runtime',(req,res)=>res.json(runtimeAvailability(config)));
 r.post('/jobs/:id/versions/:vid/qa/run',async(req,res)=>{
  let j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','Developer']);etag(req,j);
  const b=dto(z.object({lang:text(35),format:text(10),simulatedAt:z.string().optional()}).strict(),req.body);
  const v=get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND job_id=? AND id=?',t(req),j.id,req.params.vid);
  if(!v)fail(404,'resource.not_found','Version not found.');
  const current=()=>j.status==='InProgress'&&j.master_id===v.id||j.status==='AccTest'&&j.candidate_id===v.id;
  guard(current(),'Run QA on the current master or candidate before sharing or submitting it.');
  guard(expectedPairs(j,v).some(p=>p.lang===b.lang&&p.format===b.format),'Invalid creative variant.');
  const at=b.simulatedAt===undefined?null:simulationTimestamp(b.simulatedAt);if(b.simulatedAt!==undefined&&!at)fail(422,'qa.simulation_invalid','Use a canonical UTC simulation timestamp.');
  const files=all(db,'SELECT filename,mime,bytes,hash FROM artifacts WHERE tenant_id=? AND version_id=? AND lang=? AND format=?',t(req),v.id,b.lang,b.format);
  guard(files.length&&files.every(a=>sha(a.bytes)===a.hash),'Artifact checksum verification failed.');
  if(at&&!files.some(a=>a.filename==='index.html'))fail(422,'qa.simulation_invalid','Only HTML variants support date simulation.');
  const result=await runBrowserQA(config,files,b.format,Math.max(...jobProfiles(j).map(p=>p.observeMs)),at,jobProfiles(j)),rid=id();
  transaction(db,()=>{
   tenantContext(db,req,res,()=>{});req.ctx=requirePermission(req.ctx,'qa.perform');
   j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','Developer']);etag(req,j);guard(current(),'Creative changed during QA.');
   const bytes=(result.initial?.length||0)+(result.final?.length||0);
   guard(storageBytes(db,t(req))+bytes<=req.ctx.tenant.storage_limit,'Tenant storage quota reached.');
   run(db,'INSERT INTO qa_browser_runs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',t(req),rid,j.id,v.id,v.hash,b.lang,b.format,at?.toISOString()??null,json(result.checks),+result.passed,result.initial,result.final,req.user.id,now());
   if(bytes)run(db,'INSERT INTO usage_events VALUES(?,?,?,?,?)',t(req),id(),'storage.bytes',bytes,now());
   touch(db,req.ctx,j);audit(db,req.ctx,'qa.browser.run','job',j.id,{run:rid,version:v.id,hash:v.hash,lang:b.lang,format:b.format,simulatedAt:at?.toISOString()??null,passed:result.passed});
  });res.status(201).json({id:rid,passed:result.passed,checks:result.checks});
 });
 r.get('/jobs/:id/versions/:vid/qa/runs/:rid/:image',(req,res)=>{
  const j=jobAccess(db,req.ctx,req.params.id,['ProductionManager','Developer']);
  const runs=get(db,'SELECT initial_png,final_png FROM qa_browser_runs WHERE tenant_id=? AND job_id=? AND version_id=? AND id=?',t(req),j.id,req.params.vid,req.params.rid);
  if(!runs||!['initial','final'].includes(req.params.image)||!runs[req.params.image+'_png'])fail(404,'resource.not_found','QA image not found.');
  res.type('image/png').set('Cache-Control','no-store').send(Buffer.from(runs[req.params.image+'_png']));
 });
 r.post('/jobs/:id/acc',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','Developer']);etag(req,j);
  const b=dto(z.object({url,result:z.enum(['pass','fail']),versionId:z.string().uuid().optional(),target:text(30).optional(),lang:text(35).optional(),format:text(10).optional(),note:z.string().trim().max(2000).optional()}).strict(),req.body);
  guard(j.status==='AccTest'&&!!j.candidate_id,'Create final candidate before recording ACC evidence.');
  const v=get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND job_id=? AND id=?',t(req),j.id,j.candidate_id);guard(!!v,'Candidate not found.');
  const aggregate=!b.target&&!b.lang&&!b.format;
  if(aggregate){guard(!j.qa_matrix_required,'Select the target, language and format for every ACC result.');}
  else{
   guard(b.versionId===v.id,'Record ACC against the current exact candidate version.');
   guard(jobProfiles(j).some(p=>p.code===b.target)&&expectedPairs(j,v).some(p=>p.lang===b.lang&&p.format===b.format),'Invalid ACC target or creative variant.');
   if(b.result==='fail'&&!b.note)fail(422,'acc.reason_required','Describe the failed test.');
  }
  transaction(db,()=>{run(db,'INSERT INTO acc_evidence(tenant_id,id,job_id,version_id,target,url,result,actor_id,created_at,lang,format,version_hash,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',t(req),id(),j.id,v.id,b.target||'HUB',b.url,b.result,req.user.id,now(),b.lang??null,b.format??null,v.hash,b.note??null);touch(db,req.ctx,j);audit(db,req.ctx,'acc.record','job',j.id,{...b,version:v.id,hash:v.hash})});res.status(201).json({ok:true});
 });
 r.post('/jobs/:id/shares/:audience/revoke',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','OrderingCustomer']);etag(req,j);
  const a=req.params.audience;guard(['ordering','customer'].includes(a),'Invalid audience.');if(a==='ordering'&&!j.roles.includes('ProductionManager'))forbidden();
  transaction(db,()=>{run(db,'UPDATE shares SET revoked_at=? WHERE tenant_id=? AND job_id=? AND audience=? AND revoked_at IS NULL',now(),t(req),j.id,a);touch(db,req.ctx,j);audit(db,req.ctx,'share.revoke','job',j.id,{audience:a})});res.json({ok:true})
 });
 r.post('/jobs/:id/releases/:rid/share',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['OrderingCustomer']);etag(req,j);
  const rel=get(db,'SELECT * FROM releases WHERE tenant_id=? AND job_id=? AND id=? AND delivered_at IS NOT NULL',t(req),j.id,req.params.rid);
  guard(!!rel&&j.workflow==='ThreeParty','Only delivered three-party releases can be shared.');
  transaction(db,()=>{run(db,"INSERT INTO delivery_shares VALUES(?,?,?,'customer',?,NULL) ON CONFLICT(tenant_id,release_id,audience) DO UPDATE SET expires_at=excluded.expires_at,revoked_at=NULL",t(req),j.id,rel.id,new Date(Date.now()+90*86400000).toISOString());touch(db,req.ctx,j);audit(db,req.ctx,'release.share','job',j.id,{release:rel.id})});res.json({ok:true});
 });
 return r;
}
