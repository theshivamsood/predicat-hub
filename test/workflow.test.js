import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { openDb,get,all,run } from '../src/db.js';
import { createApp } from '../src/app.js';
import { id,now,sha } from '../src/shared.js';
import yazl from 'yazl';
import yauzl from 'yauzl';
import { unpackZip, inspectPackage } from '../src/features/creative.js';

async function readArchive(buffer){
 return new Promise((resolve,reject)=>yauzl.fromBuffer(buffer,{lazyEntries:true},(err,zip)=>{
  if(err)return reject(err);const files=new Map();zip.on('error',reject);zip.on('end',()=>resolve(files));
  zip.on('entry',e=>zip.openReadStream(e,(error,stream)=>{if(error)return reject(error);const chunks=[];stream.on('data',c=>chunks.push(c));stream.on('error',reject);stream.on('end',()=>{files.set(e.fileName,Buffer.concat(chunks));zip.readEntry()})}));zip.readEntry();
 }));
}
let dir,db,server,base,tid,otherTid,config,data={},sessions={};
const password='PredicatDemo!2026';
async function login(account){
 const r=await fetch(base+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:account+'@demo.test',password})});
 assert.equal(r.status,200,await r.clone().text());const {csrf}=await r.json();return {cookie:r.headers.get('set-cookie').split(';')[0],csrf}
}
async function request(account,path,{method='GET',body,version,tenant,expect=200,raw=false,csrf=true}={}){
 const s=sessions[account];const headers={Cookie:s.cookie};if(csrf)headers['X-CSRF-Token']=s.csrf;
 if(tenant!==false)headers['X-Tenant-ID']=tenant||tid;
 if(version!==undefined)headers['If-Match']='"'+version+'"';
 if(body!==undefined&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}
 const r=await fetch(base+'/api/v1'+path,{method,headers,body});
 assert.equal(r.status,expect,path+' '+await r.clone().text());
 if(raw)return r;return r.json();
}
const detail=(account,jid)=>request(account,'/jobs/'+jid);
async function mutate(account,jid,path,body={},expect=200,version){return request(account,'/jobs/'+jid+path,{method:'POST',body,version:version??(await detail(account,jid)).version,expect})}
async function createJob(workflow,client,campaign,lang=['EN','FR']){
 return (await request('agency','/jobs',{method:'POST',expect:201,body:{clientId:client,campaignId:campaign,title:'Verified '+workflow+' '+id().slice(0,5),type:'HTML5',brief:'Build display creatives',workflow,languages:lang,masterLang:'EN',formats:['300x250'],revisionLimit:1,supplementRequired:true}})).id;
}
function html(version='one'){return '<!doctype html><meta name="ad.size" content="width=300,height=250"><style>body{background:#234;color:white}</style><div>'+version+'</div><script>var clickTag="";</script>'}
function upload(kind,pairs,content=html()){const f=new FormData();f.append('kind',kind);f.append('pairs',JSON.stringify(pairs));for(const p of pairs)f.append('files',new Blob([content],{type:'text/html'}),'index.html');return f}
async function prepare(jid){
 const j=await detail('pm',jid);
 const eid=(await mutate('pm',jid,'/estimates',{lines:[{description:'Master and localized formats',minutes:300,amountCents:50000}]},201)).id;
 await mutate('pm',jid,'/estimates/'+eid+'/submit');
 await mutate('pm',jid,'/assign',{developerId:data.dev,pmId:data.agency});
 await mutate('pm',jid,'/actions/start',{},409);
 await mutate('agency',jid,'/estimates/'+eid+'/approve');
 const guidedManager=await detail('pm',jid),guidedDev=await detail('dev',jid);
 assert.equal(guidedManager.workflowGuide.cta,'action:start');assert.equal(guidedDev.workflowGuide.actor,'Production Manager');assert.equal(guidedDev.workflowGuide.cta,null);
 await mutate('dev',jid,'/actions/start',{},409);
 await mutate('pm',jid,'/actions/start');
 assert.equal((await detail('dev',jid)).workflowGuide.cta,'upload');
 return eid;
}
before(async()=>{
 dir=mkdtempSync(join(tmpdir(),'hub-tests-'));const path=join(dir,'test.sqlite');execFileSync(process.execPath,['scripts/demo.js'],{cwd:process.cwd(),env:{...process.env,DB_PATH:path,NODE_ENV:'test'}});
 db=openDb(path);tid=get(db,"SELECT id FROM tenants WHERE slug='predicat-demo'").id;otherTid=get(db,"SELECT id FROM tenants WHERE slug='north-demo'").id;
 data.client=get(db,"SELECT id FROM clients WHERE tenant_id=? AND name='Atlas'",tid).id;data.direct=get(db,"SELECT id FROM clients WHERE tenant_id=? AND name='Northstar'",tid).id;
 data.campaign=get(db,'SELECT id FROM campaigns WHERE tenant_id=? AND client_id=?',tid,data.client).id;data.directCampaign=get(db,'SELECT id FROM campaigns WHERE tenant_id=? AND client_id=?',tid,data.direct).id;
 for(const name of ['pm','dev','agency','agency2','review','owner','admin','other'])data[name]=get(db,'SELECT id FROM users WHERE email=?',name+'@demo.test').id;
 config={production:false,demo:true,publicUrl:'http://localhost',trustProxy:false};
 server=createApp({db,config}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;config.publicUrl=base;
 for(const name of ['pm','dev','agency','agency2','review','owner','admin','other'])sessions[name]=await login(name);
});
after(async()=>{await new Promise(r=>server?.close(r));db?.close();if(dir)rmSync(dir,{recursive:true,force:true})});

test('authentication, CSRF, tenant isolation, owner separation',async()=>{
 const unauth=await fetch(base+'/api/v1/jobs');assert.equal(unauth.status,401);
 await request('pm','/jobs',{tenant:otherTid,expect:403});
 await request('owner','/jobs',{expect:403});
 await request('pm','/owner/tenants',{tenant:false,expect:403});
 const list=await request('other','/jobs',{tenant:otherTid});assert.equal(list.total,1);assert.match(list.items[0].title,/Private job/);
 await request('pm','/jobs/'+list.items[0].id,{expect:404});
 await request('pm','/jobs',{method:'POST',body:{},csrf:false,expect:403});
 const d=await request('pm','/dashboard');assert.equal(d.jobs.length,5);assert(!d.jobs.some(j=>j.title.includes('Private job')));
 const tenant=await request('owner','/owner/tenants',{tenant:false});assert.equal(tenant.length,2);
 await request('review','/jobs',{expect:200}).then(r=>assert.equal(r.total,0));
 await request('admin','/jobs',{expect:200}).then(r=>assert.equal(r.total,0));
});
test('three-party workflow, distinct approvals, revisions, immutable deliverable and access',async()=>{
 const jid=await createJob('ThreeParty',data.client,data.campaign);
 await request('review','/jobs/'+jid,{expect:404});
 await mutate('pm',jid,'/versions',upload('master',[{lang:'EN',format:'300x250'}]),409);
 const eid=await prepare(jid);
 assert.equal((await detail('dev',jid)).status,'InProgress');
 const old=(await detail('pm',jid)).version;
 await mutate('pm',jid,'/assign',{developerId:data.dev});
 await mutate('pm',jid,'/assign',{developerId:data.dev},409,old);
 const master=await mutate('dev',jid,'/versions',upload('master',[{lang:'EN',format:'300x250'}]),201);assert(master.passed);
 await request('agency','/jobs/'+jid).then(d=>assert.equal(d.versions.length,0));
 await mutate('dev',jid,'/actions/publishMaster');
 await mutate('pm',jid,'/actions/shareOrdering');
 assert((await request('agency','/dashboard')).jobs.find(j=>j.id===jid).unreadNew);
 await request('agency','/jobs/'+jid+'/seen',{method:'POST'});
 assert(!(await request('agency','/dashboard')).jobs.find(j=>j.id===jid).unreadNew);
 await request('review','/jobs/'+jid,{expect:404});
 await mutate('agency',jid,'/actions/shareCustomer',{},409);
 await mutate('agency',jid,'/actions/agencyApprove');
 await mutate('agency',jid,'/actions/shareCustomer');
 const reviewer=await detail('review',jid);assert.equal(reviewer.versions.length,1);assert.equal(reviewer.estimates,undefined);
 const preview=await request('review','/t/'+tid+'/jobs/'+jid+'/versions/'+master.id+'/preview/EN/300x250/index.html',{raw:true,tenant:false});assert.match(await preview.text(),/clickTag/);assert.match(preview.headers.get('content-security-policy'),/sandbox allow-scripts/);
 const comment=(await mutate('review',jid,'/comments',{versionId:master.id,lang:'EN',format:'300x250',body:'Change the headline',audience:'all'},201)).id;
 await mutate('dev',jid,'/comments/'+comment+'/resolve',{},409);
 await mutate('review',jid,'/actions/approveMaster',{},409);
 await mutate('agency',jid,'/comments/'+comment+'/moderate',{decision:'accepted',reason:'Valid change'});
 await mutate('agency',jid,'/feedback/dispatch',{commentIds:[comment],classification:'CustomerChange',reason:'Approved feedback',masterChanged:true});
 assert.equal((await detail('pm',jid)).rounds_used,1);
 await mutate('dev',jid,'/comments/'+comment+'/resolve');
 const corrected=await mutate('dev',jid,'/versions',upload('master',[{lang:'EN',format:'300x250'}],html('Corrected')),201);
 await mutate('dev',jid,'/actions/publishMaster');await mutate('pm',jid,'/actions/shareOrdering');
 await mutate('agency',jid,'/actions/agencyApprove');await mutate('agency',jid,'/actions/shareCustomer');
 await mutate('review',jid,'/actions/approveMaster');
 const candidate=await mutate('dev',jid,'/versions',upload('candidate',[{lang:'FR',format:'300x250'}],html('French')),201);
 assert(candidate.passed);
 await mutate('pm',jid,'/actions/submitFinal',{},409);
 for(const lang of ['EN','FR'])await mutate('dev',jid,'/acc',{versionId:candidate.id,target:'HUB',lang,format:'300x250',url:'https://example.test/acc/fixture',result:'pass'},201);
 await mutate('pm',jid,'/actions/submitFinal');
 await mutate('review',jid,'/actions/approveAcc');
 const locked=await detail('pm',jid);assert.equal(locked.status,'Locked');assert.equal(locked.releases.length,1);assert.equal(locked.approvals.filter(a=>a.kind==='acc').length,1);
 assert.throws(()=>run(db,"UPDATE artifacts SET size=1 WHERE tenant_id=? AND version_id=?",tid,candidate.id),/immutable/);
 const rel=locked.releases[0].id;
 const path='/jobs/'+jid+'/releases/'+rel;
 const zip=await request('pm',path+'/download',{raw:true});const magic=Buffer.from(await zip.arrayBuffer());assert.equal(magic.subarray(0,2).toString(),'PK');
 assert.equal(zip.headers.get('x-release-sha256'),sha(magic));
 const bundle=await readArchive(magic),bundleManifest=JSON.parse(bundle.get('manifest.json'));assert.equal(bundleManifest.targets.length,1);
 const target=bundleManifest.targets[0];assert.equal(target.target,'HUB');assert.equal(sha(bundle.get(target.path)),target.sha256);
 const targetRes=await request('pm',path+'/targets/HUB/download',{raw:true});const targetBytes=Buffer.from(await targetRes.arrayBuffer());assert.equal(sha(targetBytes),target.sha256);
 const targetArchive=await readArchive(targetBytes),targetManifest=JSON.parse(targetArchive.get('manifest.json'));assert.equal(targetManifest.profileVersion,1);
 const en=await readArchive(targetArchive.get('EN_300x250.zip'));assert.match(en.get('index.html').toString(),/Corrected/);
 assert.equal(sha(en.get('index.html')),targetManifest.files.find(f=>f.path==='EN_300x250.zip!/index.html').sha256);
 const targetRepeat=await request('pm',path+'/targets/HUB/download',{raw:true});assert.equal(targetRepeat.headers.get('x-export-attempt'),'2');assert.equal(sha(Buffer.from(await targetRepeat.arrayBuffer())),target.sha256);
 assert.equal((await request('pm',path+'/exports')).length,3);
 assert.throws(()=>run(db,"UPDATE release_packages SET manifest='{}' WHERE tenant_id=? AND release_id=?",tid,rel),/immutable/);
 assert.throws(()=>run(db,"DELETE FROM release_exports WHERE tenant_id=? AND release_id=?",tid,rel),/immutable/);
 await request('agency',path+'/targets/HUB/download',{expect:404});
 await request('other',path+'/targets/HUB/download',{tenant:otherTid,expect:404});
 await request('pm',path+'/targets/UNKNOWN/download',{expect:404});
 await request('agency','/jobs/'+jid+'/releases/'+rel+'/download',{expect:404});
 await mutate('pm',jid,'/actions/deliver');
 await request('agency','/jobs/'+jid+'/releases/'+rel+'/download',{raw:true});
 await request('review','/jobs/'+jid+'/releases/'+rel+'/download',{expect:404});
 await mutate('agency',jid,'/releases/'+rel+'/share');
 await request('review','/jobs/'+jid+'/releases/'+rel+'/download',{raw:true});
 await request('review',path+'/targets/HUB/download',{raw:true});
 await request('review',path+'/exports',{expect:403});
 await mutate('agency',jid,'/releases/'+rel+'/revoke');
 await request('review',path+'/targets/HUB/download',{expect:404});
 await mutate('agency',jid,'/releases/'+rel+'/share');
 await mutate('dev',jid,'/time',{date:now().slice(0,10),minutes:60,description:'Creative production',billable:true},201);
 await mutate('pm',jid,'/actions/close');
 await request('pm','/invoices',{method:'POST',body:{clientId:data.client,period:now().slice(0,7)},expect:201});
 const inv=(await request('pm','/invoices'))[0];assert.equal(inv.total_cents,9500);
 await request('pm','/invoices/'+inv.id+'/action',{method:'POST',body:{action:'approve'}});
 const csv=await request('pm','/invoices/'+inv.id+'/export',{raw:true});assert.match(await csv.text(),/95\.00/);
 await mutate('pm',jid,'/actions/reopen',{reason:'New correction'});assert.equal((await detail('pm',jid)).status,'InProgress');
 await request('pm','/jobs/'+jid+'/releases/'+rel+'/download',{raw:true});
 // Security suspension denies new preview and download immediately.
 const t=get(db,'SELECT version FROM tenants WHERE id=?',tid);
 await request('owner','/owner/tenants/'+tid+'/lifecycle',{owner:true,tenant:false,method:'POST',version:t.version,body:{status:'suspended',reason:'Security test'}});
 await request('review','/t/'+tid+'/jobs/'+jid+'/versions/'+candidate.id+'/preview/FR/300x250/index.html',{tenant:false,expect:403});
 await request('pm','/jobs/'+jid+'/releases/'+rel+'/download',{expect:403});
 await request('owner','/owner/tenants/'+tid+'/lifecycle',{tenant:false,method:'POST',version:t.version+1,body:{status:'active',reason:'Test finished'}});
});
test('direct workflow does not require intermediary approval and supports one language',async()=>{
 const jid=await createJob('Direct',data.direct,data.directCampaign,['EN']);await prepare(jid);
 const bad=await mutate('dev',jid,'/versions',upload('master',[{lang:'EN',format:'300x250'}],'<html>No meta or click handling</html>'),201);assert.equal(bad.passed,false);
 await mutate('dev',jid,'/actions/publishMaster',{},409);
 await mutate('dev',jid,'/versions',upload('master',[{lang:'EN',format:'300x250'}]),201);
 await mutate('dev',jid,'/actions/publishMaster');await mutate('pm',jid,'/actions/shareOrdering');
 await mutate('agency',jid,'/actions/agencyApprove',{},409);await mutate('agency',jid,'/actions/shareCustomer',{},409);
 await mutate('agency',jid,'/actions/approveMaster');await mutate('dev',jid,'/versions',upload('candidate',[]),201);
 await mutate('dev',jid,'/acc',{versionId:(await detail('pm',jid)).candidate_id,target:'HUB',lang:'EN',format:'300x250',url:'https://example.test/acc',result:'pass'},201);await mutate('pm',jid,'/actions/submitFinal');await mutate('agency',jid,'/actions/approveAcc');
 assert.equal((await detail('pm',jid)).status,'Locked');
});
test('separation of duties cannot be overridden by combined roles, free roles denied production',async()=>{
 const jid=await createJob('Direct',data.direct,data.directCampaign);
 const eid=(await mutate('pm',jid,'/estimates',{lines:[{description:'Estimate',minutes:60,amountCents:10000}]},201)).id;
 await mutate('pm',jid,'/estimates/'+eid+'/submit');
 const org=get(db,'SELECT ordering_org FROM clients WHERE tenant_id=? AND id=?',tid,data.direct).ordering_org;
 const grant=id();run(db,'INSERT INTO grants VALUES(?,?,?,?,?,?,NULL)',tid,grant,data.pm,'OrderingCustomer',org,data.direct);
 await mutate('pm',jid,'/estimates/'+eid+'/approve',{},403);
 await mutate('pm',jid,'/assign',{pmId:data.pm,reason:'Test explicit account responsibility'});
 await mutate('pm',jid,'/estimates/'+eid+'/approve',{},409);
 await mutate('pm',jid,'/assign',{pmId:data.agency,reason:'Return account responsibility'});
 run(db,'DELETE FROM grants WHERE tenant_id=? AND id=?',tid,grant);
 await mutate('agency',jid,'/estimates/'+eid+'/approve');
 await mutate('agency',jid,'/actions/start',{},409);
 await request('agency','/studio/templates',{expect:403});
});
test('owner plans, assigned-seat invoice, no free billing, grant revocation and studio draft generation',async()=>{
 const r=await request('owner','/owner/plans',{tenant:false,method:'POST',body:{name:'Test Enterprise',base_price:1000,basic_price:2000,pro_price:5000,job_limit:1000,storage_limit:1073741824,studio_enabled:true},expect:201});
 const t=get(db,'SELECT version FROM tenants WHERE id=?',tid);
 await request('owner','/owner/tenants/'+tid+'/agreement',{tenant:false,method:'POST',body:{planId:r.id},version:t.version});
 const i=await request('owner','/owner/invoices',{tenant:false,method:'POST',body:{tenantId:tid,period:now().slice(0,7)},expect:201});
 const invoices=await request('owner','/owner/invoices',{tenant:false});const invoice=invoices.find(x=>x.id===i.id);assert.equal(invoice.total_cents,1000+2*2000+5000);
 const templates=await request('pm','/studio/templates');assert(templates.length);
 const generated=await request('pm','/studio/templates/'+templates[0].id+'/generate',{method:'POST',body:{variants:[{language:'EN',variables:{headline:'Test'}}]},raw:true});
 assert.equal(Buffer.from(await generated.arrayBuffer()).subarray(0,2).toString(),'PK');
 await request('admin','/members/'+data.dev+'/status',{method:'POST',body:{active:false}});
 await request('dev','/jobs',{expect:403});
 await request('admin','/members/'+data.dev+'/status',{method:'POST',body:{active:true}});
 await request('dev','/jobs');
});
test('unsafe packages rejected, migrations and audit protection',async()=>{
 const f={originalname:'index.html',buffer:Buffer.from('<meta name="ad.size" content="width=300,height=250"><script src="https://evil.example/x.js"></script><script>var clickTag;</script>')};
 const r=await inspectPackage(f,'300x250','HTML5');assert.equal(r.passed,false);
 const zip=new yazl.ZipFile();zip.addBuffer(Buffer.from('x'),'bad.exe');zip.end();
 const chunks=[];for await(const chunk of zip.outputStream)chunks.push(chunk);
 await assert.rejects(unpackZip(Buffer.concat(chunks)),/Unsupported/);
 assert.equal(get(db,'SELECT count(*) n FROM schema_migrations').n,12);
 assert.throws(()=>run(db,'DELETE FROM audit'),/immutable/);
});
test('versioned calendars and recurring occurrence are idempotent and create independent briefs',async()=>{
 const {processSchedules,addBusinessDays}=await import('../src/features/scheduling.js');
 const monday=new Date();monday.setUTCDate(monday.getUTCDate()+((8-monday.getUTCDay())%7||7));const date=monday.toISOString().slice(0,10);const plus=n=>{const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
 await request('admin','/calendar-settings',{method:'POST',body:{timezone:'Europe/Brussels',workingDays:[1,2,3,4,5],holidays:[plus(1)],openTime:'09:00',closeTime:'17:00'},expect:201});
 const cal=await request('admin','/calendar-settings');assert.equal(cal.version,1);
 assert.equal(addBusinessDays(date,2,{working_days:JSON.stringify(cal.working_days),holidays:JSON.stringify(cal.holidays)}),plus(3));
 const jid=await createJob('Direct',data.direct,data.directCampaign);
 const schedule=await mutate('agency',jid,'/recurring',{title:'Recurring monthly',frequency:'monthly',firstDate:date,leadDays:2},201);
 assert.equal(processSchedules(db,new Date(date+'T12:00:00Z')).created,1);
 assert.equal(processSchedules(db,new Date(date+'T12:00:00Z')).created,0);
 const s=(await request('agency','/recurring-schedules')).find(s=>s.id===schedule.id);assert.equal(s.occurrences.length,1);const j=await detail('agency',s.occurrences[0].job_id);assert.equal(j.status,'Brief');assert.equal(j.estimate_id,null);assert.equal(j.deadline,plus(3));assert(s.next_date>date);
});

test('tenant policy versions, configurable languages, authoritative defaults and immutable job snapshot',async()=>{
 const initial=await request('agency','/tenant/policy');assert.equal(initial.version,1);assert(initial.languageCatalog.includes('DE'));
 const oldId=await createJob('Direct',data.direct,data.directCampaign);
 const old=await detail('agency',oldId);assert.equal(old.policySnapshot.version,1);
 await request('agency','/tenant/policy',{method:'PATCH',version:1,body:{timezone:'UTC'},expect:403});
 await request('admin','/tenant/policy',{tenant:otherTid,expect:403});
 await request('admin','/tenant/policy',{method:'PATCH',body:{timezone:'UTC'},expect:428});
 for(const [body,code] of [[{timezone:'Not/AZone'},'policy.timezone_invalid'],[{defaultLanguages:[]},'policy.languages_required'],[{includedRevisionRoundsDefault:-1},'policy.rounds_invalid'],[{defaultLanguages:['JA']},'policy.languages_invalid'],[{languageCatalog:['en','EN']},'policy.languages_duplicate']]){
  const response=await request('admin','/tenant/policy',{method:'PATCH',version:1,body,expect:422});assert.equal(response.code,code);
 }
 const p=await request('admin','/tenant/policy',{method:'PATCH',version:1,body:{languageCatalog:['en','fr','nl','de','es','pt-BR'],defaultLanguages:['es','pt-BR'],timezone:'Europe/Madrid',includedRevisionRoundsDefault:4}});
 assert.equal(p.version,2);assert.deepEqual(p.defaultLanguages,['ES','PT-BR']);assert.equal(p.actorId,data.admin);
 assert.equal((await request('other','/tenant/policy',{tenant:otherTid})).version,1);
 await request('admin','/tenant/policy',{method:'PATCH',version:1,body:{timezone:'UTC'},expect:409});
 const create={clientId:data.direct,campaignId:data.directCampaign,title:'Localized new policy job',type:'HTML5',brief:'Build Spanish creative',workflow:'Direct',masterLang:'es',formats:['300x250']};
 await request('agency','/jobs',{method:'POST',body:{...create,expectedPolicyVersion:1},expect:409});
 await request('agency','/jobs',{method:'POST',body:{...create,masterLang:'EN'},expect:422});
 await request('agency','/jobs',{method:'POST',body:{...create,languages:['ES','JA']},expect:422});
 await request('agency','/jobs',{method:'POST',body:{...create,languages:['es','ES']},expect:422});
 const {id:jid}=await request('agency','/jobs',{method:'POST',body:{...create,expectedPolicyVersion:2},expect:201});
 const j=await detail('agency',jid);assert.equal(j.policySnapshot.version,2);assert.equal(j.revision_limit,4);assert.deepEqual(j.languages,['ES','PT-BR']);assert.equal(j.master_lang,'ES');
 assert.equal((await detail('agency',oldId)).revision_limit,1);assert.equal((await detail('agency',oldId)).policySnapshot.version,1);
 assert.throws(()=>run(db,'UPDATE jobs SET policy_version=2 WHERE tenant_id=? AND id=?',tid,oldId),/immutable/);
 assert.throws(()=>run(db,'UPDATE tenant_policy_versions SET timezone=? WHERE tenant_id=? AND version=1','UTC',tid),/immutable/);
 const history=await request('admin','/tenant/policy/history');assert.deepEqual(history.map(v=>v.version),[2,1]);
 assert.equal(history[0].actorName,'Studio Admin');
 await request('agency','/tenant/policy/history',{expect:403});
 // Exercise the configured tag through the real master and localized upload pipeline.
 await prepare(jid);const master=await mutate('dev',jid,'/versions',upload('master',[{lang:'ES',format:'300x250'}]),201);assert(master.passed);
 await mutate('pm',jid,'/actions/publishMaster');await mutate('pm',jid,'/actions/shareOrdering');await mutate('agency',jid,'/actions/approveMaster');
 const candidate=await mutate('dev',jid,'/versions',upload('candidate',[{lang:'PT-BR',format:'300x250'}]),201);assert(candidate.passed);
 const detail2=await detail('pm',jid);assert(detail2.versions.find(v=>v.id===candidate.id).manifest.some(a=>a.lang==='PT-BR'));
});

test('owner creative defaults seed future workspaces but never overwrite existing tenants',async()=>{
 const baseDefaults=await request('owner','/owner/creative-defaults',{tenant:false});
 await request('admin','/owner/creative-defaults',{tenant:false,expect:403});
 await request('owner','/owner/creative-defaults',{tenant:false,method:'PATCH',version:baseDefaults.version,body:{languageCatalog:['ja','en'],defaultLanguages:['ja']}});
 const tidNew=(await request('owner','/owner/tenants',{tenant:false,method:'POST',expect:201,body:{name:'New test tenant',slug:'test-policy-seed',admin:{name:'Temporary admin',email:'seed-admin@demo.test',password}}})).id;
 assert.deepEqual(JSON.parse(get(db,'SELECT default_languages FROM tenant_policy_versions WHERE tenant_id=? AND version=1',tidNew).default_languages),['JA']);
 assert.equal((await request('agency','/tenant/policy')).version,2);
});

test('independent grant administration, license changes, scoped revocation and preference preservation',async()=>{
 const ordering=get(db,'SELECT ordering_org FROM clients WHERE tenant_id=? AND id=?',tid,data.direct).ordering_org;
 const b={role:'OrderingCustomer',orgId:ordering,clientId:data.direct};
 await request('admin','/members/'+data.dev+'/license',{method:'PATCH',body:{license:'Free'},expect:422});
 await request('admin','/members/'+data.dev+'/license',{method:'PATCH',body:{license:'Pro'}});
 assert.equal((await request('dev','/workspace')).license,'Pro');
 await request('admin','/members/'+data.admin+'/license',{method:'PATCH',body:{license:'Pro'},expect:403});
 await request('pm','/members/'+data.dev+'/grants',{method:'POST',body:b,expect:403});
 await request('admin','/members/'+data.other+'/grants',{method:'POST',body:b,expect:404});
 const grant=await request('admin','/members/'+data.dev+'/grants',{method:'POST',body:b,expect:201});
 assert((await request('dev','/workspace')).roles.includes('OrderingCustomer'));
 await request('admin','/members/'+data.dev+'/grants',{method:'POST',body:b,expect:409});
 await request('admin','/members/'+data.dev+'/grants/'+grant.id,{method:'DELETE'});
 assert(!(await request('dev','/workspace')).roles.includes('OrderingCustomer'));
 await request('admin','/members/'+data.dev+'/license',{method:'PATCH',body:{license:'Basic'}});
 await request('pm','/preferences',{method:'PUT',body:{locale:'nl'}});
 await request('pm','/preferences',{method:'PUT',body:{view:'board',kpiScope:'global'}});
 assert.deepEqual(await request('pm','/preferences'),{locale:'nl',view:'board',kpiScope:'global'});
 assert.deepEqual(await request('agency','/preferences'),{});
});

test('PO account dashboard, permanent handover, history and read-only colleagues',async()=>{
 const jid=await createJob('ThreeParty',data.client,data.campaign);
 const j=await detail('agency',jid);assert.equal(j.pm_id,data.agency);
 assert((await request('agency','/dashboard?ownership=mine')).jobs.some(x=>x.id===jid));
 assert(!(await request('agency2','/dashboard?ownership=mine')).jobs.some(x=>x.id===jid));
 const team=await request('agency2','/dashboard?ownership=team');assert(team.jobs.some(x=>x.id===jid));assert.deepEqual(team.jobs.find(x=>x.id===jid).writeRoles,[]);
 const colleague=await detail('agency2',jid);assert.equal(colleague.title,j.title);assert.deepEqual(colleague.allowedActions,[]);
 await mutate('agency2',jid,'/actions/cancel',{reason:'Not my job'},403);
 await request('agency2','/jobs/'+jid,{method:'PATCH',version:j.version,body:{title:'No'},expect:403});
 await mutate('agency2',jid,'/assign',{pmId:data.agency2,reason:'Unauthorized claim'},403);
 await mutate('agency',jid,'/assign',{pmId:data.other,reason:'Foreign'},422);
 await mutate('agency',jid,'/assign',{pmId:data.agency2},422);
 await mutate('agency',jid,'/assign',{pmId:data.agency2,reason:'Holiday handover'});
 const updated=await detail('agency2',jid);assert.equal(updated.pm_id,data.agency2);assert.equal(updated.title,j.title);assert.equal(updated.policySnapshot.version,j.policySnapshot.version);assert.equal(updated.assignmentHistory[0].before_user_id,data.agency);assert.equal(updated.assignmentHistory[0].after_user_id,data.agency2);assert.equal(updated.assignmentHistory[0].actor_id,data.agency);
 assert((await request('agency2','/dashboard?ownership=mine')).jobs.some(x=>x.id===jid));assert(!(await request('agency','/dashboard?ownership=mine')).jobs.some(x=>x.id===jid));
 await request('agency','/jobs/'+jid,{method:'PATCH',version:updated.version,body:{title:'No'},expect:403});
 await request('agency2','/jobs/'+jid,{method:'PATCH',version:updated.version,body:{title:'Handed over job'}});
 assert.throws(()=>run(db,'DELETE FROM assignment_history WHERE tenant_id=? AND job_id=?',tid,jid),/immutable/);
 const exportData=await request('agency2','/jobs/export?ownership=mine&pmId='+data.agency2,{raw:true});assert.match(await exportData.text(),/Handed over job/);
 await request('other','/jobs/'+jid,{tenant:otherTid,expect:404});
});

test('PO planned absence grants temporary scoped command authority and routes new notifications',async()=>{
 const {activeCoverage,localDay,workspaceZone}=await import('../src/features/accounts.js');
 const date=localDay(workspaceZone(db,tid));
 const jid=await createJob('Direct',data.direct,data.directCampaign);
 const options=await request('agency','/account-absences');assert(options.candidates.some(x=>x.id===data.agency2));
 const b={substituteId:data.agency2,startDate:date,endDate:date};
 await request('agency','/account-absences',{tenant:otherTid,expect:403});
 await request('agency','/account-absences',{method:'POST',body:{...b,substituteId:data.agency},expect:422});
 await request('agency','/account-absences',{method:'POST',body:{...b,substituteId:data.other},expect:422});
 const {id:aid}=await request('agency','/account-absences',{method:'POST',body:b,expect:201});
 await request('agency','/account-absences',{method:'POST',body:b,expect:422});
 await request('agency2','/account-absences/'+aid,{method:'DELETE',expect:404});
 const covered=(await request('agency2','/dashboard?ownership=mine')).jobs.find(x=>x.id===jid);
 assert.equal(covered.coveringFor,data.agency);assert(covered.writeRoles.includes('OrderingCustomer'));
 const e=(await mutate('pm',jid,'/estimates',{lines:[{description:'Cover approval',minutes:60,amountCents:10000}]},201)).id;
 await mutate('pm',jid,'/estimates/'+e+'/submit');
 const messages=await request('agency2','/notifications');assert(messages.some(n=>n.job_id===jid&&n.redirected_from_user_id===data.agency&&n.message.includes('estimate submit')));
 await mutate('agency2',jid,'/estimates/'+e+'/approve');
 const j=await detail('agency2',jid);assert.equal(j.pm_id,data.agency);assert.equal(j.estimates[0].decided_by,data.agency2);
 const future=new Date(Date.now()+3*86400000);
 assert.equal(activeCoverage(db,tid,get(db,'SELECT * FROM jobs WHERE tenant_id=? AND id=?',tid,jid),future),null);
 // Revoking the substitute's scoped grant stops effective coverage immediately.
 const grant=get(db,"SELECT id FROM grants WHERE tenant_id=? AND user_id=? AND role='OrderingCustomer'",tid,data.agency2).id;
 run(db,'UPDATE grants SET client_id=? WHERE tenant_id=? AND id=?',data.client,tid,grant);
 await request('agency2','/jobs/'+jid,{expect:404});
 run(db,'UPDATE grants SET client_id=NULL WHERE tenant_id=? AND id=?',tid,grant);
 await request('agency','/account-absences/'+aid,{method:'DELETE'});
 assert(!(await request('agency2','/dashboard?ownership=mine')).jobs.some(x=>x.id===jid));
 assert.deepEqual((await detail('agency2',jid)).writeRoles,[]);
 await mutate('agency2',jid,'/actions/cancel',{reason:'Expired responsibility'},403);
});

test('PO deadline alerts are deduplicated and exports retain authorized filter scope',async()=>{
 const {processDeadlineAlerts}=await import('../src/features/deadline-alerts.js');
 const {localDay,workspaceZone}=await import('../src/features/accounts.js');
 const jid=await createJob('Direct',data.direct,data.directCampaign);
 const today=localDay(workspaceZone(db,tid));
 run(db,'UPDATE jobs SET deadline=?,title=? WHERE tenant_id=? AND id=?',today,'=Export test & scope',tid,jid);
 processDeadlineAlerts(db);processDeadlineAlerts(db);
 assert.equal(get(db,"SELECT count(*) n FROM deadline_alert_events WHERE tenant_id=? AND job_id=? AND kind='approaching'",tid,jid).n,1);
 assert((await request('agency','/notifications')).some(n=>n.job_id===jid&&n.kind==='deadline'));
 assert(!(await request('agency2','/notifications')).some(n=>n.job_id===jid&&n.kind==='deadline'));
 const qs='?ownership=mine&from='+today+'&to='+today+'&q=Export%20test';
 const rows=await request('agency','/dashboard'+qs);assert.deepEqual(rows.jobs.map(j=>j.id),[jid]);
 const csv=await request('agency','/jobs/export'+qs+'&format=csv',{raw:true});const csvText=await csv.text();assert.match(csvText,/"'=Export test & scope"/);assert(!csvText.includes('Approved estimate EUR'));
 const xlsx=await request('agency','/jobs/export'+qs+'&format=xlsx',{raw:true});assert.match(xlsx.headers.get('content-type'),/spreadsheetml/);
 const buf=Buffer.from(await xlsx.arrayBuffer());assert.equal(buf.subarray(0,2).toString(),'PK');
 const {default:yauzl}=await import('yauzl');
 const files=await new Promise((resolve,reject)=>yauzl.fromBuffer(buf,{lazyEntries:true},(err,z)=>{if(err)return reject(err);const items={};z.on('error',reject);z.on('end',()=>resolve(items));z.on('entry',entry=>z.openReadStream(entry,(err,stream)=>{if(err)return reject(err);const chunks=[];stream.on('data',c=>chunks.push(c));stream.on('error',reject);stream.on('end',()=>{items[entry.fileName]=Buffer.concat(chunks).toString();z.readEntry()})}));z.readEntry()}));
 assert.match(files['xl/worksheets/sheet1.xml'],/=Export test &amp; scope/);
 assert(!files['xl/worksheets/sheet1.xml'].includes('<f>'));
 assert.match(files['xl/workbook.xml'],/name="Jobs"/);
 await request('agency','/jobs/export?format=invalid',{expect:422});
 await request('agency','/jobs/'+jid+'/seen',{method:'POST'});
 assert(!(await request('agency','/notifications')).some(n=>n.job_id===jid&&!n.read_at));
 const month=await request('agency','/dashboard?period=month');assert(month.jobs.some(j=>j.id===jid));assert(month.filterRange.from<=today&&month.filterRange.to>=today);
});

test('PO review: simulation is read-only, scoped; anchored feedback records exact version and time',async()=>{
 const jid=await createJob('ThreeParty',data.client,data.campaign);
 await prepare(jid);
 const content=html('before');
 const v1=await mutate('dev',jid,'/versions',upload('master',[{lang:'EN',format:'300x250'}],content),201);
 const v2=await mutate('dev',jid,'/versions',upload('master',[{lang:'EN',format:'300x250'}],html('after')),201);
 const basePath='/t/'+tid+'/jobs/'+jid+'/versions/'+v1.id+'/preview/EN/300x250/index.html';
 const at='2028-03-15T12:30:00.000Z';
 const before=await request('pm',basePath,{tenant:false,raw:true});
 assert.equal(await before.text(),content);
 assert.match(before.headers.get('content-security-policy'),/sandbox allow-scripts/);
 const simulated=await request('pm',basePath+'?simulateAt='+encodeURIComponent(at),{tenant:false,raw:true});
 const text=await simulated.text();assert.equal(simulated.headers.get('x-hub-preview-mode'),'simulation');
 assert(text.startsWith('<!doctype html><script>'));assert(text.includes('const at='+Date.parse(at)));assert(text.includes(content.slice('<!doctype html>'.length)));
 assert.match(simulated.headers.get('content-security-policy'),/connect-src 'none'/);
 await request('agency',basePath+'?simulateAt='+encodeURIComponent(at),{tenant:false,expect:404});
 await request('other',basePath+'?simulateAt='+encodeURIComponent(at),{tenant:false,expect:403});
 await request('pm',basePath+'?simulateAt=2028-02-31T12%3A30%3A00.000Z',{tenant:false,expect:422});
 await request('pm',basePath+'?simulateAt='+encodeURIComponent('"><script>alert(1)</script>'),{tenant:false,expect:422});
 assert.equal(await (await request('pm',basePath,{tenant:false,raw:true})).text(),content);
 const j=await detail('pm',jid);
 assert(j.commentableVersionIds.includes(v1.id));assert.equal(j.reviewTargetVersionId,v2.id);
 const p={versionId:v1.id,lang:'EN',format:'300x250',body:'Review this timed headline',audience:'studio',x:.23,y:.81,simulatedAt:at};
 await mutate('pm',jid,'/comments',{...p,y:null},422);
 await mutate('pm',jid,'/comments',{...p,x:1.1},422);
 await mutate('pm',jid,'/comments',{...p,simulatedAt:'bad'},422);
 const {id:cid}=await mutate('pm',jid,'/comments',p,201);
 const comment=(await detail('dev',jid)).comments.find(c=>c.id===cid);assert.equal(comment.version_id,v1.id);assert.equal(comment.x,.23);assert.equal(comment.y,.81);assert.equal(comment.simulated_at,at);
 await mutate('pm',jid,'/actions/publishMaster');await mutate('pm',jid,'/actions/shareOrdering');
 const agency=await detail('agency',jid);assert.deepEqual(agency.commentableVersionIds,[v2.id]);assert.equal(agency.versions.length,1);assert(!agency.comments.some(c=>c.id===cid));
 assert.deepEqual((await detail('agency2',jid)).commentableVersionIds,[]);
 await mutate('agency',jid,'/comments',{...p,audience:'ordering'},404);
 await mutate('agency2',jid,'/comments',{...p,versionId:v2.id,audience:'ordering'},403);
 const {id:ordered}=await mutate('agency',jid,'/comments',{...p,versionId:v2.id,audience:'ordering'},201);
 assert.equal((await detail('pm',jid)).comments.find(c=>c.id===ordered).simulated_at,at);
 await request('review','/jobs/'+jid,{expect:404});
});

test('PO QA profiles snapshot, actual browser evidence and complete per-target ACC matrix gate',async()=>{
 const p={name:'Local acceptance target',maxPackageKiB:100,formatLimits:[],safeZones:[{format:'300x250',top:20,right:20,bottom:20,left:20}],clickTag:'clickTag',requireFallback:false,requireRuntime:true,observeMs:250,delivery:{layout:'folders',variantNaming:'{job}_{version}_{language}_{format}',fallback:'generateIfMissing',maxFallbackKiB:1024}};
 const profile=await request('admin','/qa/profiles/LOCAL_QA',{method:'PUT',version:0,body:p});assert.equal(profile.version,1);
 await request('agency','/qa/profiles/LOCAL_QA',{method:'PUT',version:1,body:p,expect:403});
 assert(!(await request('other','/qa/profiles',{tenant:otherTid})).some(x=>x.code==='LOCAL_QA'));
 const body={clientId:data.direct,campaignId:data.directCampaign,title:'Exact matrix '+id().slice(0,5),type:'HTML5',brief:'Test required QA and ACC targets',workflow:'Direct',languages:['EN','FR'],masterLang:'EN',formats:['300x250'],qaProfileRefs:[{code:'HUB',version:1},{code:'LOCAL_QA',version:1}]};
 const {id:jid}=await request('agency','/jobs',{method:'POST',body,expect:201});
 await request('admin','/qa/profiles/LOCAL_QA',{method:'PUT',version:1,body:{...p,maxPackageKiB:1,requireFallback:true,delivery:{...p.delivery,layout:'variantZip',fallback:'required',maxFallbackKiB:1}}});
 assert.equal((await request('admin','/qa/profiles/LOCAL_QA/history')).length,2);
 await request('agency','/jobs',{method:'POST',body,expect:409});
 const d=await detail('pm',jid);assert.equal(d.qaProfiles.find(x=>x.code==='LOCAL_QA').version,1);assert.throws(()=>run(db,"UPDATE jobs SET qa_profiles='[]' WHERE tenant_id=? AND id=?",tid,jid),/immutable/);
 await prepare(jid);
 const broken=await mutate('dev',jid,'/versions',upload('master',[{lang:'EN',format:'300x250'}],html('broken')+'<script>throw new Error("Runtime fixture failure");</script>'),201);
 assert(broken.passed);assert(!(await detail('pm',jid)).allowedActions.includes('publishMaster'));
 await mutate('dev',jid,'/versions/'+broken.id+'/qa/run',{lang:'EN',format:'300x250'},503);
 const bundled=(await import('@sparticuz/chromium')).default;
 config.qaBrowserPath=await bundled.executablePath();config.qaTestUnsandboxed=true;config.qaTestArgs=bundled.args;
 try{
  const bad=await mutate('dev',jid,'/versions/'+broken.id+'/qa/run',{lang:'EN',format:'300x250'},201);
  assert(!bad.passed,JSON.stringify(bad));
  assert(bad.checks.some(c=>c.name==='JavaScript / console errors'&&!c.passed&&c.detail.includes('Runtime fixture failure')));
  await mutate('pm',jid,'/actions/publishMaster',{},409);
  const good=await mutate('dev',jid,'/versions',upload('master',[{lang:'EN',format:'300x250'}],html('Corrected runtime')),201);
  assert(good.passed);await mutate('dev',jid,'/versions/'+broken.id+'/qa/run',{lang:'EN',format:'300x250'},409);
  const sim=await mutate('dev',jid,'/versions/'+good.id+'/qa/run',{lang:'EN',format:'300x250',simulatedAt:'2028-03-15T12:30:00.000Z'},201);assert(sim.passed,JSON.stringify(sim));await mutate('pm',jid,'/actions/publishMaster',{},409);
  const live=await mutate('dev',jid,'/versions/'+good.id+'/qa/run',{lang:'EN',format:'300x250'},201);assert(live.passed,JSON.stringify(live));assert(live.checks.some(c=>c.name==='Safe zone · LOCAL_QA'&&!c.passed&&c.severity==='warning'));assert(live.checks.some(c=>c.name==='Safe zone · HUB'&&c.status==='not_configured'));
  const evidence=await request('pm','/jobs/'+jid+'/versions/'+good.id+'/qa/runs/'+live.id+'/final',{raw:true});assert.equal(evidence.headers.get('content-type'),'image/png');const png=Buffer.from(await evidence.arrayBuffer());assert(png.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')));
  await request('agency','/jobs/'+jid+'/versions/'+good.id+'/qa/runs/'+live.id+'/final',{expect:403});
  await mutate('pm',jid,'/actions/publishMaster');await mutate('pm',jid,'/actions/shareOrdering');await mutate('agency',jid,'/actions/approveMaster');
  const zip=new yazl.ZipFile();zip.addBuffer(Buffer.from(html('French runtime')),'index.html');zip.addBuffer(png,'fallback.png');zip.end();const chunks=[];for await(const chunk of zip.outputStream)chunks.push(chunk);
  const fd=new FormData();fd.append('kind','candidate');fd.append('pairs',JSON.stringify([{lang:'FR',format:'300x250'}]));fd.append('files',new Blob(chunks,{type:'application/zip'}),'creative.zip');
  const cand=await mutate('dev',jid,'/versions',fd,201);assert(cand.passed,JSON.stringify(cand));
  assert.equal((await detail('pm',jid)).accMatrix.cells.length,4);
  await mutate('dev',jid,'/acc',{url:'https://example.test/legacy',result:'pass'},409);
  const record=async (target,lang,result='pass',versionId=cand.id)=>mutate('dev',jid,'/acc',{versionId,target,lang,format:'300x250',url:'https://example.test/acc/'+target+'/'+lang,result,note:result==='fail'?'Broken test':''},201);
  await mutate('dev',jid,'/acc',{versionId:good.id,target:'HUB',lang:'EN',format:'300x250',url:'https://example.test/stale',result:'pass'},409);
  for(const target of ['HUB','LOCAL_QA'])for(const lang of ['EN','FR'])await record(target,lang);
  assert((await detail('pm',jid)).accMatrix.ready);
  assert.equal((await detail('pm',jid)).deliveryReadiness.ready,false);
  // All manual ACC passes cannot bypass missing automated browser results.
  await mutate('pm',jid,'/actions/submitFinal',{},409);
  for(const lang of ['EN','FR']){const runResult=await mutate('dev',jid,'/versions/'+cand.id+'/qa/run',{lang,format:'300x250'},201);assert(runResult.passed,JSON.stringify(runResult));if(lang==='FR')assert(runResult.checks.some(c=>c.name==='Fallback decode'&&c.passed))}
  await record('LOCAL_QA','FR','fail');assert(!(await detail('pm',jid)).accMatrix.ready);
  await mutate('pm',jid,'/actions/submitFinal',{},409);
  await record('LOCAL_QA','FR');await mutate('pm',jid,'/actions/submitFinal');
  const ready=(await detail('agency',jid)).deliveryReadiness;assert(ready.ready);assert.equal(ready.plans.find(p=>p.target==='LOCAL_QA').variants.find(v=>v.lang==='EN').fallback.origin,'generated from live QA end-frame');
  await mutate('agency',jid,'/actions/approveAcc');const locked=await detail('pm',jid);assert.equal(locked.status,'Locked');
  const rel=locked.releases[0],lp=rel.packages.find(p=>p.target==='LOCAL_QA');assert.equal(lp.profileVersion,1);assert.equal(lp.layout,'folders');assert.equal(lp.fallbacks,2);assert.equal(lp.generated,1);
  const target=await request('pm','/jobs/'+jid+'/releases/'+rel.id+'/targets/LOCAL_QA/download',{raw:true});const files=await readArchive(Buffer.from(await target.arrayBuffer()));const manifest=JSON.parse(files.get('manifest.json'));
  assert.equal(manifest.profileVersion,1);assert.equal(manifest.configuration.fallback,'generateIfMissing');
  const english=manifest.files.find(f=>f.path.endsWith('_EN_300x250/fallback.png'));assert.equal(english.source.kind,'qaFrame');assert.equal(sha(files.get(english.path)),english.sha256);
  const frame=get(db,'SELECT final_png FROM qa_browser_runs WHERE tenant_id=? AND id=?',tid,english.source.runId);assert.equal(sha(frame.final_png),english.sha256);
  const french=manifest.files.find(f=>f.path.endsWith('_FR_300x250/fallback.png'));assert.equal(french.source.kind,'artifact');assert.equal(sha(files.get(french.path)),sha(png));
  const allZip=await request('pm','/jobs/'+jid+'/releases/'+rel.id+'/download',{raw:true});const bundles=await readArchive(Buffer.from(await allZip.arrayBuffer()));assert.equal(JSON.parse(bundles.get('manifest.json')).targets.length,2);
  assert.throws(()=>run(db,'DELETE FROM qa_browser_runs WHERE tenant_id=? AND version_id=?',tid,cand.id),/immutable/);
 }finally{config.qaBrowserPath=null;config.qaTestUnsandboxed=false;config.qaTestArgs=null}
});

test('delivery-only required fallback blocks final submission without browser requirement',async()=>{
 const p={name:'Local required fallback',maxPackageKiB:100,clickTag:'clickTag',requireFallback:false,requireRuntime:false,delivery:{layout:'folders',variantNaming:'{language}_{format}',fallback:'required',maxFallbackKiB:128}};
 await request('admin','/qa/profiles/LOCAL_FALLBACK',{method:'PUT',version:0,body:{...p,delivery:{...p.delivery,variantNaming:'../{language}_{format}'}},expect:422});
 await request('admin','/qa/profiles/LOCAL_FALLBACK',{method:'PUT',version:0,body:p});
 const {id:jid}=await request('agency','/jobs',{method:'POST',expect:201,body:{clientId:data.direct,campaignId:data.directCampaign,title:'Required fallback',type:'HTML5',brief:'Delivery fallback gate',workflow:'Direct',languages:['EN'],masterLang:'EN',formats:['300x250'],qaProfileRefs:[{code:'LOCAL_FALLBACK',version:1}]}});
 await prepare(jid);await mutate('dev',jid,'/versions',upload('master',[{lang:'EN',format:'300x250'}]),201);
 await mutate('pm',jid,'/actions/publishMaster');await mutate('pm',jid,'/actions/shareOrdering');await mutate('agency',jid,'/actions/approveMaster');
 const c=await mutate('dev',jid,'/versions',upload('candidate',[]),201);
 await mutate('pm',jid,'/acc',{versionId:c.id,target:'LOCAL_FALLBACK',lang:'EN',format:'300x250',url:'https://example.test/acc/fixture',result:'pass'},201);
 const d=await detail('pm',jid);assert(d.accMatrix.ready);assert(!d.deliveryReadiness.ready);assert.match(d.deliveryReadiness.issues.join(' '),/Required uploaded fallback missing/);
 const error=await mutate('pm',jid,'/actions/submitFinal',{},422);assert.equal(error.code,'export.invalid');
 assert.equal((await detail('pm',jid)).status,'AccTest');assert.equal(get(db,'SELECT count(*) n FROM releases WHERE tenant_id=? AND job_id=?',tid,jid).n,0);
});
test('tenant provisioning validates a friendly slug and usable separate administrator, preserves existing identity credentials',async()=>{
 const slug='tenant-provisioning-check',email='tenant-check@demo.test',secret='  exact password with spaces  ';
 const body={name:'Tenant provisioning check',slug,admin:{name:'New workspace admin',email,password:secret}};
 const create=(b,expect,account='owner')=>request(account,'/owner/tenants',{tenant:false,method:'POST',body:b,expect});
 assert.equal((await create(body,403,'pm')).code,'auth.forbidden');
 const invalid=await create({...body,slug:'Invalid Workspace'},422);assert.match(invalid.detail,/2–40 lowercase letters/);
 const short=await create({...body,admin:{...body.admin,password:'short'}},422);assert.match(short.detail,/12–256 characters/);
 assert.equal((await create({...body,admin:{name:body.admin.name,email}},422)).code,'identity.password_required');
 assert.equal((await create({...body,admin:{name:'Platform Owner',email:'owner@demo.test'}},409)).code,'identity.platform_owner');
 assert.equal(get(db,'SELECT count(*) n FROM tenants WHERE slug=?',slug).n,0);
 assert.equal(get(db,'SELECT count(*) n FROM users WHERE email=?',email).n,0);
 const created=await create(body,201),uid=get(db,'SELECT id FROM users WHERE email=?',email).id,hash=get(db,'SELECT password_hash FROM users WHERE id=?',uid).password_hash;
 const duplicate=await create(body,409);assert.equal(duplicate.code,'tenant.slug_in_use');assert.match(duplicate.detail,/already in use/);
 const reuse=await create({...body,slug:slug+'-second',admin:{name:body.admin.name,email}},201);
 assert.equal(get(db,'SELECT count(*) n FROM tenant_users WHERE user_id=?',uid).n,2);
 assert.equal(get(db,'SELECT password_hash FROM users WHERE id=?',uid).password_hash,hash);
 const r=await fetch(base+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:secret})});
 assert.equal(r.status,200,await r.clone().text());const {csrf}=await r.json();sessions.provisioned={cookie:r.headers.get('set-cookie').split(';')[0],csrf};
 for(const target of [created.id,reuse.id]){const workspace=await request('provisioned','/workspace',{tenant:target});assert.equal(workspace.name,body.name);assert.deepEqual(workspace.roles,['TenantAdmin'])}
 await request('provisioned','/workspace',{tenant:tid,expect:403});
 await request('owner','/workspace',{tenant:created.id,expect:403});
});

test('local demo auth budget permits routine switching, regular limiter and failed password protection remain',async()=>{
 for(let i=0;i<110;i++)assert.equal((await fetch(base+'/api/v1/auth/config')).status,200);
 const strict=createApp({db,config:{...config,demo:false}}).listen(0,'127.0.0.1');await new Promise(r=>strict.once('listening',r));const strictBase='http://127.0.0.1:'+strict.address().port;
 try{for(let i=0;i<100;i++)assert.equal((await fetch(strictBase+'/api/v1/auth/config')).status,200);
 const limited=await fetch(strictBase+'/api/v1/auth/config');assert.equal(limited.status,429);assert(Number(limited.headers.get('retry-after'))>0);assert.equal((await limited.json()).code,'rate.limit');
 }finally{await new Promise(r=>strict.close(r))}
 for(let i=0;i<10;i++){const res=await fetch(base+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'pm@demo.test',password:'incorrect-password'})});assert.equal(res.status,401)}
 const blocked=await fetch(base+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'pm@demo.test',password:'incorrect-password'})});assert.equal(blocked.status,429);assert.equal((await blocked.json()).code,'rate.limit');
});

test('PO production planning: exact forecast, holiday/availability, overload, scope, safe reassignment and history',async()=>{
 const initial=await request('pm','/planning');const add=(d,n)=>{const a=new Date(d+'T00:00:00Z');a.setUTCDate(a.getUTCDate()+n);return a.toISOString().slice(0,10)};
 let mon=add(initial.today,35);while(new Date(mon+'T00:00:00Z').getUTCDay()!==1)mon=add(mon,1);const tue=add(mon,1),wed=add(mon,2);
 await request('agency','/planning',{expect:403});await request('dev','/planning',{expect:403});await request('owner','/planning',{expect:403});await request('pm','/planning',{tenant:otherTid,expect:403});
 const capPath='/planning/developers/'+data.dev+'/capacity',existing=await request('pm',capPath);assert.equal(existing.current.version,0);
 const cap={weeklyMinutes:[0,120,120,120,120,120,0],exceptions:[{date:wed,minutes:60}]};
 await request('pm',capPath,{method:'PUT',version:0,body:cap});
 await request('pm',capPath,{method:'PUT',version:0,body:cap,expect:409});
 await request('pm','/planning/developers/'+data.other+'/capacity',{expect:404});
 await request('admin','/calendar-settings',{method:'POST',expect:201,body:{timezone:'Europe/Brussels',workingDays:[1,2,3,4,5],holidays:[tue],openTime:'09:00',closeTime:'17:00'}});
 const jid=await createJob('ThreeParty',data.client,data.campaign,['EN']);
 await prepare(jid);
 const act='2025-01-06';await mutate('dev',jid,'/time',{date:act,minutes:60,description:'Planning fixture actual time',billable:false},201);
 let d=await detail('pm',jid);
 await request('pm','/jobs/'+jid,{method:'PATCH',version:d.version,body:{deadline:tue,reason:'Planning fixture deadline'}});
 d=await detail('pm',jid);const p={startDate:mon,endDate:wed,totalMinutes:600,reason:'Forecast adjustment'};
 await request('agency','/jobs/'+jid+'/plan',{method:'PUT',version:d.version,body:p,expect:403});
 await request('pm','/jobs/'+jid+'/plan',{method:'PUT',version:d.version,body:p});
 await request('pm','/jobs/'+jid+'/plan',{method:'PUT',version:d.version,body:p,expect:409});
 const path='/planning?period=week&date='+mon,r=await request('pm',path),row=r.jobs.find(x=>x.id===jid),dev=r.team.find(x=>x.id===data.dev);
 assert.equal(row.estimatedMinutes,300);assert.equal(row.actualMinutes,60);assert.equal(row.remainingMinutes,540);assert.equal(row.plannedMinutes,540);assert.equal(row.unallocatedMinutes,0);
 assert(row.issues.includes('Planned finish after delivery deadline'));assert(row.issues.includes('Overlapping workload exceeds daily developer capacity'));
 assert.equal(dev.daily.find(x=>x.date===mon).plannedMinutes,360);assert.equal(dev.daily.find(x=>x.date===tue).capacityMinutes,0);assert.equal(dev.daily.find(x=>x.date===wed).plannedMinutes,180);assert(dev.overloadedDays>=2);
 const month=await request('pm','/planning?period=month&date='+mon);assert.equal(month.period,'month');assert(month.team.find(x=>x.id===data.dev).weeks.length>=4);
 assert.throws(()=>run(db,"UPDATE job_plan_versions SET reason='rewritten' WHERE tenant_id=? AND job_id=?",tid,jid),/immutable/);
 assert.throws(()=>run(db,'DELETE FROM developer_capacity_versions WHERE tenant_id=? AND user_id=?',tid,data.dev),/immutable/);
 // Scope restricts jobs and prevents workspace-wide availability changes.
 const grant=get(db,"SELECT id FROM grants WHERE tenant_id=? AND user_id=? AND role='ProductionManager' AND client_id IS NULL",tid,data.pm).id;
 run(db,'UPDATE grants SET client_id=? WHERE tenant_id=? AND id=?',data.direct,tid,grant);
 try{const scoped=await request('pm',path);assert.equal(scoped.scope,'authorized clients only');assert(!scoped.jobs.some(x=>x.id===jid));assert.equal(scoped.canManageCapacity,false);await request('pm',capPath,{method:'PUT',version:1,body:cap,expect:403});await request('pm','/jobs/'+jid+'/plan',{expect:404})}finally{run(db,'UPDATE grants SET client_id=NULL WHERE tenant_id=? AND id=?',tid,grant)}
 // Reassignment changes future forecast, not recorded time. Unassigned demand remains visible.
 await mutate('pm',jid,'/assign',{developerId:null,reason:'Resource balancing'});
 const unassigned=(await request('pm',path)).jobs.find(x=>x.id===jid);assert.equal(unassigned.actualMinutes,60);assert.equal(unassigned.plannedMinutes,0);assert.equal(unassigned.unallocatedMinutes,540);
 await mutate('pm',jid,'/assign',{developerId:data.dev,reason:'Restore eligible developer'});
 assert.equal((await request('pm',path)).jobs.find(x=>x.id===jid).plannedMinutes,540);
 assert.equal((await request('pm','/jobs/'+jid+'/plan')).history.length,1);
 const live=await detail('pm',jid);await request('pm','/jobs/'+jid,{method:'PATCH',version:live.version,body:{previewDeadline:wed,accDeadline:tue,reason:'Invalid chronology'},expect:409});
});

test('deep-link shell routes work without exposing API or asset responses',async()=>{
 const j=get(db,'SELECT id FROM jobs WHERE tenant_id=? LIMIT 1',tid);
 for(const path of ['/login','/owner','/workspaces/'+tid+'/overview/calendar?month=2026-12','/workspaces/'+tid+'/jobs/'+j.id+'/preview','/workspaces/'+tid+'/planning/month?date=2026-12-17']){
  const r=await fetch(base+path);assert.equal(r.status,200,path);assert.match(r.headers.get('content-type'),/text\/html/);assert.match(await r.text(),/src="\/main\.js"/);
 }
 for(const path of ['/not-an-app-route','/missing.js','/workspaces/not-a-valid-uuid/jobs/'+j.id+'/preview','/workspaces/'+tid+'/jobs/'+j.id+'/not-a-tab']){
  const r=await fetch(base+path);assert.equal(r.status,404,path);assert(! (await r.text()).includes('src="/main.js"'));
 }
 const apiResponse=await fetch(base+'/api/v1/jobs/'+j.id);assert.equal(apiResponse.status,401);assert.match(apiResponse.headers.get('content-type'),/json/);
 const health=await fetch(base+'/health/ready');assert.equal((await health.json()).status,'ready');
});

test('workspace business catalog: editable records, role boundaries, scope, referenced delete and move protection',async()=>{
 const org=(await request('pm','/organizations',{method:'POST',expect:201,body:{name:'New ordering org',type:'ordering'}})).id;
 await request('pm','/organizations/'+org,{method:'PATCH',body:{name:'Renamed ordering org',type:'ordering'}});
 await request('agency','/organizations/'+org,{method:'PATCH',expect:404,body:{name:'Forbidden',type:'ordering'}});
 const client=(await request('pm','/clients',{method:'POST',expect:201,body:{name:'New client',orderingOrg:org,endOrg:null}})).id;
 await request('pm','/clients/'+client,{method:'PATCH',body:{name:'Renamed client',orderingOrg:org,endOrg:null}});
 await request('agency','/clients',{method:'POST',body:{name:'Foreign scope',orderingOrg:org},expect:403});
 await request('agency','/products',{method:'POST',body:{name:'Denied product',clientId:client},expect:404});
 const product=(await request('pm','/products',{method:'POST',body:{name:'New product',clientId:client},expect:201})).id;
 await request('pm','/products/'+product,{method:'PATCH',body:{name:'Renamed product',clientId:client}});
 const campaign=(await request('pm','/campaigns',{method:'POST',body:{name:'New campaign',clientId:client,productId:product},expect:201})).id;
 await request('pm','/campaigns/'+campaign,{method:'PATCH',body:{name:'Renamed campaign',clientId:client,productId:product}});
 await request('pm','/products/'+product,{method:'DELETE',expect:409});
 await request('pm','/clients/'+client,{method:'DELETE',expect:409});
 await request('pm','/organizations/'+org,{method:'DELETE',expect:409});
 await request('pm','/campaigns/'+campaign,{method:'DELETE'});
 await request('pm','/products/'+product,{method:'DELETE'});
 await request('pm','/clients/'+client,{method:'DELETE'});
 await request('pm','/organizations/'+org,{method:'DELETE'});
 await request('pm','/campaigns/'+data.campaign,{method:'DELETE',expect:409});
 await request('pm','/campaigns/'+data.campaign,{method:'PATCH',body:{name:'Moved',clientId:data.direct,productId:null},expect:409});
 const own=(await request('agency','/products',{method:'POST',body:{name:'Account product',clientId:data.client},expect:201})).id;
 await request('agency','/products/'+own,{method:'DELETE'});
 await request('dev','/products',{method:'POST',body:{name:'Denied',clientId:data.client},expect:403});
 await request('other','/campaigns/'+data.campaign,{method:'DELETE',tenant:otherTid,expect:404});
});

test('workspace matrix is versioned, scoped and enforced for actual business and workflow commands',async()=>{
 const p=await request('admin','/permissions');assert(p.catalog.length>=20);assert.equal(p.version,1);
 const readyId=await createJob('ThreeParty',data.client,data.campaign);
 const eid=(await mutate('pm',readyId,'/estimates',{lines:[{description:'Test matrix guard',minutes:100,amountCents:10000}]},201)).id;
 await mutate('pm',readyId,'/estimates/'+eid+'/submit');await mutate('pm',readyId,'/assign',{developerId:data.dev,pmId:data.agency});await mutate('agency',readyId,'/estimates/'+eid+'/approve');
 assert((await detail('pm',readyId)).allowedActions.includes('start'));

 await request('pm','/permissions',{expect:403});
 const matrix=structuredClone(p.matrix);matrix['campaigns.manage']=['TenantAdmin'];matrix['estimates.prepare']=[];matrix['jobs.manage']=['ProductionManager'];matrix['production.start']=[];
 await request('admin','/permissions',{method:'PUT',version:1,body:{matrix:{...matrix,'access.manage':[]}},expect:422});
 await request('admin','/permissions',{method:'PUT',version:1,body:{matrix:{...matrix,'estimates.approve':['Developer']}},expect:422});
 await request('admin','/permissions',{method:'PUT',version:p.version,body:{matrix}});
 await request('admin','/permissions',{method:'PUT',version:p.version,body:{matrix},expect:409});
 await request('pm','/campaigns',{method:'POST',body:{clientId:data.client,name:'Denied campaign'},expect:403});
 const x=(await request('admin','/campaigns',{method:'POST',body:{clientId:data.client,name:'Admin campaign'},expect:201})).id;
 await request('admin','/campaigns/'+x,{method:'DELETE'});
 await request('agency','/jobs',{method:'POST',body:{},expect:403});
 const jid=get(db,"SELECT id FROM jobs WHERE tenant_id=? AND status='Brief' LIMIT 1",tid).id;
 const j=await detail('pm',jid);
 assert(!j.permissionRoles['estimates.prepare'].length);
 await mutate('pm',jid,'/estimates',{lines:[{description:'Denied',minutes:10,amountCents:100}]},403,j.version);
 const other=await request('other','/workspace',{tenant:otherTid});assert(other.permissions.includes('campaigns.manage'));
 assert(!(await detail('pm',readyId)).allowedActions.includes('start'));await mutate('pm',readyId,'/actions/start',{},409);
 const current=await request('admin','/permissions');assert.equal(current.version,2);
 await request('admin','/permissions',{method:'PUT',version:current.version,body:{matrix:p.matrix}});
 assert.equal((await request('pm','/workspace')).permissions.includes('campaigns.manage'),true);await mutate('pm',readyId,'/actions/start');
});

test('invite joins without access, then scoped role and license assignment; token cannot be replayed',async()=>{
 const invite=await request('admin','/invitations',{method:'POST',body:{name:'Invited Person',email:'joined-flow@demo.test'},expect:201});
 assert.equal(invite.token.length,43);
 const invitationList=await request('admin','/invitations');assert(!JSON.stringify(invitationList).includes(invite.token));
 await request('admin','/invitations',{method:'POST',body:{name:'Duplicate',email:'joined-flow@demo.test'},expect:409});
 await request('agency','/invitations',{expect:403});
 const publicCall=async(path,body,expect)=>{const r=await fetch(base+'/api/v1/auth/invitation/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,expect,await r.clone().text());return r};
 const info=await publicCall('info',{token:invite.token},200);assert.equal((await info.json()).existing,false);
 await publicCall('register',{token:invite.token,password:'short'},422);
 const r=await publicCall('register',{token:invite.token,password:'own-new-passphrase-2026'},201);assert.equal((await r.json()).tenant,tid);
 const uid=get(db,'SELECT id FROM users WHERE email=?','joined-flow@demo.test').id;
 assert.equal(get(db,'SELECT license FROM tenant_users WHERE tenant_id=? AND user_id=?',tid,uid).license,'Free');
 assert.equal(get(db,'SELECT count(*) n FROM grants WHERE tenant_id=? AND user_id=?',tid,uid).n,0);
 const cookie=r.headers.get('set-cookie').split(';')[0];const who=await fetch(base+'/api/v1/auth/me',{headers:{Cookie:cookie}});assert.equal(who.status,200);sessions.joined={cookie,csrf:(await who.json()).csrf};
 assert.equal((await request('joined','/workspace')).roles.length,0);await request('joined','/jobs',{expect:403});await request('joined','/clients',{expect:403});
 await publicCall('info',{token:invite.token},404);
 await publicCall('register',{token:invite.token,password:'replay-test-2026'},404);
 const org=get(db,"SELECT id FROM organizations WHERE tenant_id=? AND type='studio'",tid).id;
 await request('admin','/members/'+uid+'/grants',{method:'POST',expect:422,body:{role:'Developer',orgId:org,clientId:data.client}});
 await request('admin','/members/'+uid+'/license',{method:'PATCH',body:{license:'Basic'}});
 const grant=await request('admin','/members/'+uid+'/grants',{method:'POST',expect:201,body:{role:'Developer',orgId:org,clientId:data.client}});
 assert.deepEqual((await request('joined','/workspace')).roles,['Developer']);
 await request('admin','/members/'+uid+'/grants/'+grant.id,{method:'PATCH',body:{role:'Developer',orgId:org,clientId:data.direct}});
 assert.equal((await request('joined','/clients'))[0].id,data.direct);
 await request('admin','/members/'+uid+'/grants/'+grant.id,{method:'DELETE'});
 await request('joined','/clients',{expect:403});
 const revoked=await request('admin','/invitations',{method:'POST',body:{name:'Revoked',email:'revoked-flow@demo.test'},expect:201});
 await request('admin','/invitations/'+revoked.id,{method:'DELETE'});await publicCall('info',{token:revoked.token},404);
 const expires=await request('admin','/invitations',{method:'POST',body:{name:'Expired',email:'expired-flow@demo.test'},expect:201});run(db,'UPDATE workspace_invitations SET expires_at=? WHERE tenant_id=? AND id=?','2020-01-01T00:00:00Z',tid,expires.id);await publicCall('info',{token:expires.token},404);
 const existing=await request('admin','/invitations',{method:'POST',body:{name:'Other studio person',email:'other@demo.test'},expect:201});assert.equal((await (await publicCall('info',{token:existing.token},200)).json()).existing,true);
 await request('agency','/auth/invitation/accept',{method:'POST',body:{token:existing.token},expect:403});
 await publicCall('register',{token:existing.token,password:'must-not-reset-password'},409);
 await request('other','/auth/invitation/accept',{method:'POST',body:{token:existing.token}});
 assert.equal((await request('other','/workspace')).roles.length,0);assert((await request('other','/workspace',{tenant:otherTid})).roles.includes('ProductionManager'));

});

test('production profitability uses scoped approved budgets, immutable time rates, planning overrides and exports; permissions deny access',async()=>{
 const path='/reports/profitability',initial=await request('pm',path);
 for(const account of ['agency','dev','review','owner','admin'])await request(account,path,{expect:403});
 await request('pm',path,{tenant:otherTid,expect:403});await request('pm',path+'?group=wrong',{expect:422});
 const jid=await createJob('ThreeParty',data.client,data.campaign,['EN']);await prepare(jid);
 const supplement=(await mutate('pm',jid,'/estimates',{kind:'supplement',lines:[{description:'Extra approved scope',minutes:60,amountCents:10000}]},201)).id;
 await mutate('pm',jid,'/estimates/'+supplement+'/submit');await mutate('agency',jid,'/estimates/'+supplement+'/approve');
 await mutate('pm',jid,'/estimates',{kind:'supplement',lines:[{description:'Not yet approved',minutes:900,amountCents:999999}]},201);
 await mutate('dev',jid,'/time',{date:'2024-01-02',minutes:60,description:'Billable build',billable:true},201);
 await mutate('dev',jid,'/time',{date:'2024-01-02',minutes:30,description:'Nonbillable defect',billable:false},201);
 await request('pm','/rates',{method:'POST',expect:201,body:{userId:data.dev,effectiveOn:initial.asOf,rateCents:12000,costCents:6000}});
 const current=await detail('pm',jid);
 await request('pm','/jobs/'+jid+'/plan',{method:'PUT',version:current.version,body:{startDate:null,endDate:null,totalMinutes:480,reason:'Forecast re-estimate'}});
 const filtered=path+'?client='+data.client+'&campaign='+data.campaign+'&group=campaign&status=InProgress';
 const rep=await request('pm',filtered),row=rep.rows.find(x=>x.id===jid);
 assert.equal(rep.groups.length,1);assert(rep.rows.every(x=>x.clientId===data.client&&x.campaignId===data.campaign&&x.status==='InProgress'));
 assert.equal(row.approvedMinutes,360);assert.equal(row.approvedCents,60000);assert.equal(row.actualMinutes,90);assert.equal(row.actualCostCents,6750);assert.equal(row.loggedBillableCents,9500);
 assert.equal(row.remainingMinutes,390);assert.equal(row.forecastCostCents,45750);assert.equal(row.forecastContributionCents,14250);assert.equal(row.forecastMarginPercent,23.8);
 assert.equal(row.invoicedCents,0);assert.equal(row.forecastBasis,'Planning override');
 const csv=await request('pm',path+'/export?client='+data.client+'&campaign='+data.campaign+'&status=InProgress&format=csv',{raw:true});assert.match(await csv.text(),/142\.5/);
 const xlsx=await request('pm',path+'/export?client='+data.client+'&format=xlsx',{raw:true});const files=await readArchive(Buffer.from(await xlsx.arrayBuffer()));assert.match(files.get('xl/workbook.xml').toString(),/Profitability/);assert.match(files.get('xl/worksheets/sheet1.xml').toString(),/<v>142\.5<\/v>/);
 await mutate('pm',jid,'/assign',{developerId:null,reason:'Forecast unassigned'});
 const unknown=(await request('pm',filtered)).rows.find(x=>x.id===jid);assert.equal(unknown.forecastContributionCents,null);assert.equal(unknown.actualCostCents,6750);
 const grant=get(db,"SELECT id FROM grants WHERE tenant_id=? AND user_id=? AND role='ProductionManager' AND client_id IS NULL",tid,data.pm).id;
 run(db,'UPDATE grants SET client_id=? WHERE tenant_id=? AND id=?',data.direct,tid,grant);
 try{const scoped=await request('pm',path);assert.equal(scoped.scope,'Authorized clients only');assert(scoped.rows.every(x=>x.clientId===data.direct));assert.equal((await request('pm',filtered)).rows.length,0);assert.deepEqual(await request('pm','/rates'),[]);await request('pm','/rates',{method:'POST',body:{},expect:403});const denied=await request('pm',path+'/export?client='+data.client,{raw:true});assert(!(await denied.text()).includes(row.reference))}finally{run(db,'UPDATE grants SET client_id=NULL WHERE tenant_id=? AND id=?',tid,grant)}
 const permission=await request('admin','/permissions');await request('admin','/permissions',{method:'PUT',version:permission.version,body:{matrix:{...permission.matrix,'finance.manage':[]}}});
 try{await request('pm',path,{expect:403});await request('pm',path+'/export',{expect:403})}finally{await request('admin','/permissions',{method:'PUT',version:permission.version+1,body:{matrix:permission.matrix}})}
});

test('automated generation: scoped Pro, preview only, localized matrix, immutable provenance, template revisions, candidate retains approved master',async()=>{
 const j=(await request('agency','/jobs',{method:'POST',expect:201,body:{clientId:data.client,campaignId:data.campaign,title:'Generation matrix',type:'HTML5',brief:'Generate',workflow:'ThreeParty',languages:['EN','FR','NL'],masterLang:'EN',formats:['300x250','728x90'],revisionLimit:1,supplementRequired:true}})).id;
 const path='/jobs/'+j+'/generation',cfg={schemaVersion:1,template:'offer',templateVersion:1,background:'#152d58',foreground:'#ffffff',accent:'#f8cf56',ctaColor:'#172b4d',clickUrl:'https://example.test',countdown:{target:'2028-01-01T12:00:00.000Z'},localized:[{lang:'EN',headline:'Hello <script>',body:'Offer',cta:'Discover',countdownEndText:'Expired',phases:[{from:'2028-01-01T09:00:00.000Z',to:'2028-01-01T11:00:00.000Z',headline:'Active phase',cta:'Go'}]}]};
 assert.equal((await request('pm',path)).eligible,null);await request('pm',path,{method:'POST',version:(await detail('pm',j)).version,body:cfg,expect:409});
 await prepare(j);
 async function brand(clientId){const f=new FormData();f.append('clientId',clientId);f.append('file',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH6sAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'one.png');return (await request('pm','/brand-assets',{method:'POST',body:f,expect:201})).id}
 const validAsset=await brand(data.client),foreignAsset=await brand(data.direct);cfg.localized[0].heroAssetId=validAsset;
 const {version,eligible,assets}=await request('pm',path);assert.equal(eligible.pairs.length,2);assert(assets.some(a=>a.id===validAsset));assert(!assets.some(a=>a.id===foreignAsset));
 await request('pm',path,{method:'POST',version,body:{...cfg,localized:[{...cfg.localized[0],heroAssetId:foreignAsset}]},expect:404});
 await request('agency',path,{expect:403});await request('dev',path,{expect:403});await request('owner',path,{expect:403});await request('other',path,{tenant:otherTid,expect:403});
 await request('pm',path,{method:'POST',version,body:{...cfg,localized:[]},expect:422});
 await request('pm',path,{method:'POST',version,body:{...cfg,localized:[{...cfg.localized[0],heroAssetId:id()}]},expect:404});
 const overlap={...cfg,localized:[{...cfg.localized[0],phases:[...cfg.localized[0].phases,{...cfg.localized[0].phases[0],headline:'Overlap'}]}]};
 await request('pm',path,{method:'POST',version,body:overlap,expect:422});
 const beforeVersions=(await detail('pm',j)).versions.length;
 const draft=await request('pm',path+'/preview',{method:'POST',version,body:{config:cfg,pair:{lang:'EN',format:'728x90'},simulateAt:'2028-01-01T10:00:00.000Z'}});
 assert(draft.qa.passed);assert(draft.simulated);assert.equal((await detail('pm',j)).versions.length,beforeVersions);
 const draftPath=draft.previewUrl.replace('/api/v1','');
 const html=await request('pm',draftPath,{tenant:false,raw:true});assert.match(await html.text(),/Active phase/);assert.match(html.headers.get('content-security-policy'),/sandbox allow-scripts/);await request('agency',draftPath,{tenant:false,expect:403});
 const master=await request('pm',path,{method:'POST',version,body:cfg,expect:201});assert(master.passed);assert.equal(master.count,2);
 await request('pm',path,{method:'POST',version,body:cfg,expect:409});await request('pm',draftPath,{tenant:false,expect:404});
 const m=await detail('pm',j);assert.equal(m.master_id,master.id);assert.equal(m.status,'InProgress');assert.equal(m.versions[0].manifest.length,2);
 const record=get(db,'SELECT * FROM creative_generation_runs WHERE tenant_id=? AND version_id=?',tid,master.id);assert.equal(JSON.parse(record.variant_trace).length,2);assert.equal(JSON.parse(record.variant_trace)[0].assets[0].id,validAsset);assert.match(JSON.parse(record.variant_trace)[0].assets[0].sha256,/^[a-f0-9]{64}$/);
 const reuseJob=await createJob('ThreeParty',data.client,data.campaign,['EN']);const reuses=await request('pm','/jobs/'+reuseJob+'/generation');assert(reuses.reusable.some(x=>x.versionId===master.id&&x.config.localized[0].heroAssetId===validAsset));assert.equal((await detail('pm',reuseJob)).versions.length,0);
 const foreignJob=await createJob('Direct',data.direct,data.directCampaign,['EN']);assert(!(await request('pm','/jobs/'+foreignJob+'/generation')).reusable.some(x=>x.versionId===master.id));
 assert.throws(()=>run(db,"UPDATE creative_generation_runs SET template_code='x' WHERE tenant_id=? AND version_id=?",tid,master.id),/immutable/);
 await request('agency','/jobs/'+j).then(x=>assert.equal(x.versions.length,0));
 await mutate('pm',j,'/actions/publishMaster');await mutate('pm',j,'/actions/shareOrdering');await mutate('agency',j,'/actions/agencyApprove');await mutate('agency',j,'/actions/shareCustomer');await mutate('review',j,'/actions/approveMaster');
 const candidateConfig={...cfg,template:'image-led',localized:['FR','NL'].map(lang=>({lang,headline:'Translated '+lang,cta:'Go',countdownEndText:'Done'}))};
 const c=await mutate('pm',j,'/generation',candidateConfig,201);assert(c.passed);assert.equal(c.count,4);
 const final=(await detail('pm',j)).versions.find(v=>v.id===c.id);assert.equal(final.manifest.length,6);
 const old=all(db,'SELECT lang,format,filename,hash FROM artifacts WHERE tenant_id=? AND version_id=? ORDER BY lang,format,filename',tid,master.id);
 const copied=all(db,"SELECT lang,format,filename,hash FROM artifacts WHERE tenant_id=? AND version_id=? AND lang='EN' ORDER BY lang,format,filename",tid,c.id);
 assert.deepEqual(copied,old);await mutate('pm',j,'/actions/submitFinal',{},409);
 // Exact template revisions, including saved variable placeholders; never scale a different format silently.
 const refs=[];
 for(const format of ['300x250','728x90']){const [width,height]=format.split('x').map(Number),template=await request('pm','/studio/templates',{method:'POST',expect:201,body:{clientId:data.client,name:'Gen '+format,config:{width,height,background:'#FFFFFF',duration:8,layers:[{id:id(),type:'text',name:'Headline',x:10,y:10,width:100,height:32,color:'#111111',background:'#FFFFFF',opacity:1,fontSize:14,content:'{{headline}}',animations:[]}]}}});refs.push({format,id:template.id,revision:1})}
 const studio={schemaVersion:1,template:'studio',templateVersion:1,templateRefs:refs,localized:['FR','NL'].map(lang=>({lang,variables:{headline:'Studio '+lang}}))};
 await mutate('pm',j,'/generation',{...studio,templateRefs:[{...refs[0],id:refs[1].id},refs[1]]},422);
 const studioCandidate=await mutate('pm',j,'/generation',studio,201);assert(studioCandidate.passed);
 const h=(await request('pm',path)).history;assert.equal(h[0].trace[0].template.revision,1);assert.equal(h.length,3);
 // Turning off studio capability, even when upload is still allowed, blocks generation.
 const permission=await request('admin','/permissions');await request('admin','/permissions',{method:'PUT',version:permission.version,body:{matrix:{...permission.matrix,'studio.manage':[]}}});
 try{await request('pm',path,{expect:403});await mutate('pm',j,'/generation',studio,403)}finally{await request('admin','/permissions',{method:'PUT',version:permission.version+1,body:{matrix:permission.matrix}})}
});
