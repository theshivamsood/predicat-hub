import { actionPermissions,permissionContext,requirePermission,currentPermissions,catalog } from './permissions.js';
import { Router } from 'express';
import { z } from 'zod';
import { all,get,run,transaction } from '../db.js';
import { audit,day,dto,etag,fail,forbidden,guard,id,json,now,parse,sendCsv,text,url,uuid,sha } from '../shared.js';
import { canClient,canVersion,clientFor,isStudio,jobAccess,jobWriteAccess,jobWriteRoles,jobRoles,studioRoles,sharedTo } from './auth.js';

import { currentPolicy,findPolicy,languageTag } from './policy.js';
import { exportRows,sendJobExport } from './job-export.js';
import { workflowGuide } from './workflow-guide.js';
import { freezeDelivery,requireDeliveryPlan,verifyDeliverable,packageSummary,deliveryReadiness } from './delivery.js';
import { profileRef,snapshotProfiles,jobProfiles,qaReady,accMatrix,runtimeSummary } from './qa-policy.js';
import { activeCoverage,ownsAccountJob,eligibleAccount,recordAssignment,assignmentHistory,localDay,workspaceZone } from './accounts.js';

export const states=['Brief','InProgress','Preview','CustomerApproval','EndClientApproval','AccTest','FinalApproval','Locked','Delivered','Closed','Cancelled'];
export const jobSchema=z.object({
 clientId:uuid,campaignId:uuid,title:text(180),type:z.enum(['Static','Animated','HTML5','High impact','CSS']),
 brief:text(20000),figma:url.nullish(),po:z.string().max(120).nullish(),deadline:day.nullish(),previewDeadline:day.nullish(),accDeadline:day.nullish(),goLive:day.nullish(),
 workflow:z.enum(['Direct','ThreeParty']),languages:z.array(languageTag).min(1).max(12).optional(),masterLang:languageTag,
 formats:z.array(z.string().regex(/^\d{2,4}x\d{2,4}$/)).min(1).max(30),expectedPolicyVersion:z.number().int().positive().optional(),qaProfileRefs:z.array(profileRef).min(1).max(5).optional(),revisionLimit:z.number().int().min(0).max(50).optional(),supplementRequired:z.boolean().default(true)
});
export function createJob(db,ctx,b){
 ctx=requirePermission({...ctx,permissionMatrix:ctx.permissionMatrix??currentPermissions(db,ctx.tenant.id).matrix},'jobs.manage');
 const tid=ctx.tenant.id,c=clientFor(db,ctx,b.clientId);if(!c||!canClient(ctx,c,['ProductionManager','OrderingCustomer']))fail(404,'resource.not_found','Client not found.');
 guard(!!get(db,'SELECT 1 FROM campaigns WHERE tenant_id=? AND id=? AND client_id=?',tid,b.campaignId,c.id),'Campaign does not belong to client.');
 guard(b.workflow==='Direct'||!!c.end_org,'Three-party workflow requires a separate end-customer organization.');
 const policy=currentPolicy(db,tid);
 if(b.expectedPolicyVersion!==undefined&&b.expectedPolicyVersion!==policy.version)fail(409,'policy.changed','Workspace policy has changed. Reopen the job form and review the new defaults.');
 b={...b,languages:b.languages??policy.defaultLanguages,revisionLimit:b.revisionLimit??policy.includedRevisionRoundsDefault};
 if(!b.languages.includes(b.masterLang))fail(422,'job.master_language_invalid','Select a master language from the required languages.');
 if(!b.languages.every(l=>policy.languageCatalog.includes(l)))fail(422,'job.language_not_configured','All required languages must be configured in the workspace catalog.');
 if(new Set(b.languages).size!==b.languages.length||new Set(b.formats).size!==b.formats.length)fail(422,'job.duplicate_variant','Languages and formats must be unique.');
 guard(b.formats.every(f=>f.split('x').every(s=>+s>=10&&+s<=4000)),'Format dimensions must be 10–4000 pixels.');
 guard(!b.goLive||!b.deadline||b.deadline<=b.goLive,'Delivery deadline must precede go-live.');
 guard(!b.accDeadline||!b.deadline||b.accDeadline<=b.deadline,'ACC deadline must precede delivery.');
 guard(!b.previewDeadline||!b.accDeadline||b.previewDeadline<=b.accDeadline,'Preview deadline must precede ACC.');
 const qaProfiles=snapshotProfiles(db,tid,b.qaProfileRefs,b.qaProfileCodes);
 const jid=id(),year=new Date().getUTCFullYear(),date=now();
 const n=get(db,"SELECT count(*) n FROM jobs WHERE tenant_id=? AND status NOT IN('Closed','Cancelled')",tid).n;guard(n<ctx.tenant.job_limit,'Active job quota reached.');
 const counter=get(db,'INSERT INTO counters VALUES(?,?,1) ON CONFLICT(tenant_id,year) DO UPDATE SET value=value+1 RETURNING value',tid,year).value;
 const reference='HUB-'+String(year).slice(-2)+'-'+String(counter).padStart(4,'0');
 run(db,`INSERT INTO jobs(tenant_id,id,reference,client_id,campaign_id,title,type,brief,figma,po,deadline,preview_deadline,acc_deadline,go_live,workflow,languages,master_lang,formats,revision_limit,supplement_required,created_by,pm_id,created_at,updated_at,policy_version,qa_profiles,qa_matrix_required)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,tid,jid,reference,c.id,b.campaignId,b.title,b.type,b.brief,b.figma??null,b.po??null,b.deadline??null,b.previewDeadline??null,b.accDeadline??null,b.goLive??null,b.workflow,json(b.languages),b.masterLang,json(b.formats),b.revisionLimit,+b.supplementRequired,ctx.user.id,canClient(ctx,c,['OrderingCustomer'])?ctx.user.id:null,date,date,policy.version,json(qaProfiles));
 const cal=get(db,'SELECT id FROM business_calendars WHERE tenant_id=? ORDER BY version DESC LIMIT 1',tid);if(cal)run(db,'UPDATE jobs SET calendar_id=? WHERE tenant_id=? AND id=?',cal.id,tid,jid);
 if(canClient(ctx,c,['OrderingCustomer']))recordAssignment(db,tid,jid,'account',null,ctx.user.id,ctx.user.id,'Job created');
 audit(db,ctx,'job.create','job',jid,{reference,workflow:b.workflow,policyVersion:policy.version,qaProfiles:qaProfiles.map(p=>({code:p.code,version:p.version}))});run(db,'INSERT INTO usage_events VALUES(?,?,?,?,?)',tid,id(),'job.created',1,date);notifyJob(db,ctx,jid,'New job: '+b.title);return jid;
}
export function notifyJob(db,ctx,jid,message,audience='all',options={}){
 const t=ctx.tenant.id,j=get(db,'SELECT * FROM jobs WHERE tenant_id=? AND id=?',t,jid),users=all(db,`SELECT u.user_id,u.license FROM tenant_users u JOIN users p ON p.id=u.user_id WHERE u.tenant_id=? AND u.active=1 AND p.active=1`,t);
 const coverage=activeCoverage(db,t,j,options.at||new Date());
 for(const u of users){
  if(u.user_id===ctx.user.id)continue;
  const grants=all(db,'SELECT * FROM grants WHERE tenant_id=? AND user_id=? AND (valid_until IS NULL OR valid_until>?)',t,u.user_id,now()).filter(g=>u.license!=='Free'||!studioRoles.includes(g.role)&&g.role!=='TenantAdmin');
  const recipient={tenant:ctx.tenant,user:{id:u.user_id},grants},roles=jobRoles(db,recipient,j);
  const studio=roles.some(r=>studioRoles.includes(r)),ordering=roles.includes('OrderingCustomer'),end=roles.includes('EndCustomerReviewer');
  const relevantAccount=ordering&&(!j.pm_id||u.user_id===j.pm_id||u.user_id===coverage?.substitute_id||options.alsoAccounts?.includes(u.user_id));
  if(!studio&&!(audience!=='studio'&&relevantAccount)&&!(audience==='all'&&end))continue;
  // Feedback is version-scoped; an older share alone never earns notice about a private newer version.
  if(options.versionId&&!canVersion(db,recipient,{...j,roles},options.versionId))continue;
  const source=!studio&&relevantAccount&&u.user_id===coverage?.substitute_id?coverage.owner_id:null;
  run(db,'INSERT INTO notifications(tenant_id,id,user_id,job_id,message,read_at,created_at,redirected_from_user_id,kind,audience,version_id) VALUES(?,?,?,?,?,NULL,?,?,?,?,?)',t,id(),u.user_id,jid,message,now(),source,options.kind||'general',audience,options.versionId??null);
 }
}
function canReadNotice(db,ctx,j,n){
 const roles=j.roles||jobRoles(db,ctx,j);
 if(!roles.length||n.audience==='studio'&&!roles.some(r=>studioRoles.includes(r))||n.audience==='ordering'&&!roles.some(r=>studioRoles.includes(r)||r==='OrderingCustomer'))return false;
 return !n.version_id||canVersion(db,ctx,{...j,roles},n.version_id);
}
export function touch(db,ctx,j,fields={}){
 const allowed=['status','pm_id','developer_id','deadline','preview_deadline','acc_deadline','go_live','brief','figma','po','title','estimate_id','master_id','approved_master_id','candidate_id','locked_id','rounds_used'];
 const entries=Object.entries(fields);if(!entries.every(([k])=>allowed.includes(k)))throw Error('Unsupported job field');
 const change=run(db,'UPDATE jobs SET '+[...entries.map(([k])=>k+'=?'),'updated_at=?','version=version+1'].join(',')+' WHERE tenant_id=? AND id=? AND version=?',...entries.map(([,v])=>v),now(),ctx.tenant.id,j.id,j.version);
 guard(change.changes===1,'Job has changed. Refresh and retry.');
}
export function visibleComments(db,ctx,j){
 const rows=all(db,'SELECT c.*,u.name author_name FROM comments c JOIN users u ON u.id=c.author_id WHERE c.tenant_id=? AND c.job_id=? ORDER BY c.created_at',ctx.tenant.id,j.id);
 return rows.filter(c=>canVersion(db,ctx,j,c.version_id)&&(isStudio(j)||j.roles.includes('OrderingCustomer')&&c.audience!=='studio'||j.roles.includes('EndCustomerReviewer')&&c.audience==='all'));
}
const historical=(db,ctx,j,v,kind)=>get(db,'SELECT * FROM approvals WHERE tenant_id=? AND job_id=? AND version_id=? AND kind=?',ctx.tenant.id,j.id,v,kind);
export function actions(db,ctx,j){
 return roleActions(db,ctx,j).filter(a=>{const narrowed=permissionContext(ctx,actionPermissions[a]);const eligible=j.roles.filter(r=>narrowed.grants.some(g=>g.role===r));return roleActions(db,narrowed,{...j,roles:eligible}).includes(a)});
}
function roleActions(db,ctx,j){
 const a=[], studio=isStudio(j),ordering=j.roles.includes('OrderingCustomer'),end=j.roles.includes('EndCustomerReviewer'),manager=j.roles.includes('ProductionManager'),t=ctx.tenant.id;
 const est=j.estimate_id?get(db,'SELECT * FROM estimates WHERE tenant_id=? AND id=?',t,j.estimate_id):null;
 if(j.status==='Brief'){if(manager&&est?.state==='approved'&&j.developer_id)a.push('start');}
 if(studio&&j.status==='InProgress'&&j.master_id&&qaReady(db,j,get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND job_id=? AND id=?',t,j.id,j.master_id)))a.push('publishMaster');
 if(studio&&j.status==='Preview')a.push('shareOrdering');
 if(ordering&&j.status==='CustomerApproval'&&sharedTo(db,ctx,j,j.master_id,'ordering')){
  if(j.workflow==='ThreeParty'){if(!historical(db,ctx,j,j.master_id,'agency'))a.push('agencyApprove');else a.push('shareCustomer')}
  else a.push('approveMaster');
 }
 if(end&&j.status==='EndClientApproval'&&sharedTo(db,ctx,j,j.master_id,'customer'))a.push('approveMaster');
 if(studio&&j.status==='AccTest'&&j.candidate_id)a.push('submitFinal');
 if((j.workflow==='Direct'?ordering:end)&&j.status==='FinalApproval'&&canVersion(db,ctx,j,j.candidate_id))a.push('approveAcc','rejectAcc');
 if(manager&&j.status==='Locked')a.push('deliver');
 if(manager&&j.status==='Delivered')a.push('close','reopen');
 if(manager&&j.status==='Closed')a.push('reopen');
 if((manager||ordering)&&j.status==='Brief')a.push('cancel');
 return a;
}
function jobSummary(db,ctx,j){
 const s=isStudio(j),ordering=j.roles.includes('OrderingCustomer'),writeRoles=jobWriteRoles(db,ctx,j),actionJob={...j,roles:writeRoles};
 const {brief,estimate_id,po,figma,revision_limit,supplement_required,rounds_used,created_by,master_id,approved_master_id,candidate_id,locked_id,qa_profiles,qa_matrix_required,...other}=j;
 const allowedActions=actions(db,ctx,actionJob);
 const permissionRoles=Object.fromEntries(catalog.map(p=>[p.id,(p.id==='delivery.download'?j.roles:writeRoles).filter(r=>permissionContext(ctx,p.id).grants.some(g=>g.role===r))]));
 const est=j.estimate_id?get(db,'SELECT state FROM estimates WHERE tenant_id=? AND id=?',ctx.tenant.id,j.estimate_id):null;
 const nextAction=j.status==='Brief'?(est?.state==='submitted'?'Estimate to approve':est?.state==='approved'?'Ready to start':est?.state==='draft'?'Submit estimate':'Prepare estimate'):({InProgress:'In production',Preview:'Share preview',CustomerApproval:'Ordering review',EndClientApproval:'Client review',AccTest:'Localization / ACC',FinalApproval:'Final approval',Locked:'Ready to deliver',Delivered:'Delivered',Closed:'Closed',Cancelled:'Cancelled'}[j.status]||'');
 const waitingForYou=allowedActions.some(a=>['agencyApprove','approveMaster','approveAcc','shareCustomer','shareOrdering','start','deliver'].includes(a))||j.status==='Brief'&&(est?.state==='submitted'&&permissionRoles['estimates.approve'].includes('OrderingCustomer')||(!est||est.state==='draft'||est.state==='rejected')&&permissionRoles['estimates.prepare'].includes('ProductionManager'));
 const coverage=(s||ordering)?activeCoverage(db,ctx.tenant.id,j):null;
 const unreadNew=all(db,"SELECT * FROM notifications WHERE tenant_id=? AND job_id=? AND user_id=? AND read_at IS NULL AND kind IN('version','feedback')",ctx.tenant.id,j.id,ctx.user.id).some(n=>canReadNotice(db,ctx,j,n));
 const row={...other,languages:parse(j.languages),formats:parse(j.formats),allowedActions,nextAction,waitingForYou,writeRoles,permissionRoles,unreadNew,
  ...(s||ordering?{coveringFor:coverage?.substitute_id===ctx.user.id?j.pm_id:null,coveringForName:coverage?.substitute_id===ctx.user.id?get(db,'SELECT name FROM users WHERE id=?',j.pm_id)?.name:null}:{} )};
 if(!s&&!ordering){delete row.developer_id;delete row.pm_id;delete row.developer_name;delete row.pm_name}
 return row;
}
function dueRange(db,tid,q){
 const today=localDay(workspaceZone(db,tid)),d=new Date(today+'T12:00:00Z'),y=d.getUTCFullYear(),m=d.getUTCMonth();let a,b;
 if(q.period==='week'){a=new Date(d);a.setUTCDate(a.getUTCDate()-((a.getUTCDay()+6)%7));b=new Date(a);b.setUTCDate(b.getUTCDate()+6)}
 if(q.period==='month'){a=new Date(Date.UTC(y,m,1));b=new Date(Date.UTC(y,m+1,0))}
 if(q.period==='quarter'){const start=Math.floor(m/3)*3;a=new Date(Date.UTC(y,start,1));b=new Date(Date.UTC(y,start+3,0))}
 if(q.period==='year'){a=new Date(Date.UTC(y,0,1));b=new Date(Date.UTC(y,11,31))}
 return a?{from:a.toISOString().slice(0,10),to:b.toISOString().slice(0,10)}:{from:q.from||'',to:q.to||''};
}
export function jobRows(db,ctx,q={}){
 q={...q,...dueRange(db,ctx.tenant.id,q)};
 const page=all(db,`SELECT j.*,c.name client_name,p.name campaign_name,pr.name product_name,pr.id product_id,pm.name pm_name,d.name developer_name FROM jobs j JOIN clients c ON c.tenant_id=j.tenant_id AND c.id=j.client_id JOIN campaigns p ON p.tenant_id=j.tenant_id AND p.id=j.campaign_id LEFT JOIN products pr ON pr.tenant_id=p.tenant_id AND pr.id=p.product_id LEFT JOIN users pm ON pm.id=j.pm_id LEFT JOIN users d ON d.id=j.developer_id WHERE j.tenant_id=? ORDER BY j.deadline IS NULL,j.deadline,j.created_at DESC`,ctx.tenant.id);
 return page.map(j=>({...j,roles:jobRoles(db,ctx,j)})).filter(j=>j.roles.length)
 .filter(j=>{
  const assignedVisible=isStudio(j)||j.roles.includes('OrderingCustomer');
  return (!q.status||j.status===q.status)&&(!q.clientId||j.client_id===q.clientId)&&(!q.productId||(q.productId==='unsorted'?!j.product_id:j.product_id===q.productId))&&
   (!q.pmId||assignedVisible&&j.pm_id===q.pmId)&&(!q.developerId||isStudio(j)&&j.developer_id===q.developerId)&&
   (q.ownership!=='mine'||j.roles.includes('OrderingCustomer')&&ownsAccountJob(db,ctx,j)||isStudio(j)&&j.developer_id===ctx.user.id)&&
   (!q.type||j.type===q.type)&&(!q.from||j.deadline&&j.deadline>=q.from)&&(!q.to||j.deadline&&j.deadline<=q.to)&&
   (!q.q||[j.title,j.reference,j.client_name,j.campaign_name,j.product_name].join(' ').toLowerCase().includes(String(q.q).toLowerCase()));
 })
 .map(j=>jobSummary(db,ctx,j));
}
function requireNoFeedback(db,ctx,j,version){
 const pending=get(db,`SELECT count(*) n FROM comments WHERE tenant_id=? AND job_id=? AND version_id=? AND (moderation='pending' OR (moderation!='rejected' AND state!='resolved' AND author_role!='studio'))`,ctx.tenant.id,j.id,version).n;
 guard(!pending,'Resolve or dispatch outstanding feedback before approval.');
}
function approval(db,ctx,j,vid,kind){
 const v=get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND id=? AND job_id=?',ctx.tenant.id,vid,j.id);
 guard(qaReady(db,j,v),'Exact creative version must have passing QA.');run(db,'INSERT INTO approvals VALUES(?,?,?,?,?,?,?,?)',ctx.tenant.id,id(),j.id,vid,kind,ctx.user.id,v.hash,now());
}
function share(db,ctx,j,vid,audience){
 run(db,'INSERT INTO shares VALUES(?,?,?,?,?,?,NULL,?,?)',ctx.tenant.id,id(),j.id,vid,audience,new Date(Date.now()+30*86400000).toISOString(),ctx.user.id,now());
}
function execute(db,ctx,j,action,b){
 guard(actions(db,ctx,j).includes(action),'Action is not allowed in the current state or role.');
 const t=ctx.tenant.id;
 switch(action){
 case 'start':touch(db,ctx,j,{status:'InProgress'});break;
 case 'publishMaster':{
  guard(!get(db,"SELECT 1 FROM comments WHERE tenant_id=? AND job_id=? AND state='dispatched'",t,j.id),'Resolve dispatched tasks before publishing.');
  touch(db,ctx,j,{status:'Preview'});break;}
 case 'shareOrdering':guard(qaReady(db,j,get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND job_id=? AND id=?',t,j.id,j.master_id)),'The current master must have passing QA.');share(db,ctx,j,j.master_id,'ordering');touch(db,ctx,j,{status:'CustomerApproval'});break;
 case 'agencyApprove':requireNoFeedback(db,ctx,j,j.master_id);approval(db,ctx,j,j.master_id,'agency');touch(db,ctx,j);break;
 case 'shareCustomer':share(db,ctx,j,j.master_id,'customer');touch(db,ctx,j,{status:'EndClientApproval'});break;
 case 'approveMaster':requireNoFeedback(db,ctx,j,j.master_id);approval(db,ctx,j,j.master_id,'master');touch(db,ctx,j,{approved_master_id:j.master_id,status:'AccTest'});break;
 case 'submitFinal':{
  const c=get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND id=?',t,j.candidate_id);
  guard(qaReady(db,j,c)&&c.master_id===j.approved_master_id,'Candidate QA or approved master is missing.');
  guard(!get(db,"SELECT 1 FROM comments WHERE tenant_id=? AND job_id=? AND state='dispatched'",t,j.id),'Resolve dispatched tasks before final submission.');
  guard(accMatrix(db,j,c).ready,'All required target, language and format ACC tests must pass.');
  requireDeliveryPlan(db,j,c);
  share(db,ctx,j,j.candidate_id,j.workflow==='Direct'?'ordering':'customer');if(j.workflow==='ThreeParty')share(db,ctx,j,j.candidate_id,'ordering');
  touch(db,ctx,j,{status:'FinalApproval'});break;}
 case 'approveAcc':{
  requireNoFeedback(db,ctx,j,j.candidate_id);
  const c=get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND id=?',t,j.candidate_id);
  guard(qaReady(db,j,c)&&accMatrix(db,j,c).ready&&c.master_id===j.approved_master_id&&!!historical(db,ctx,j,j.approved_master_id,'master'),'Candidate must reference the approved master.');
  const artifacts=all(db,'SELECT lang,format,filename,hash,size,bytes FROM artifacts WHERE tenant_id=? AND version_id=? ORDER BY lang,format,filename',t,c.id);
  guard(artifacts.length>0&&artifacts.every(a=>sha(a.bytes)===a.hash),'Artifact checksum verification failed.');
  const manifest=artifacts.map(({bytes,...v})=>v);guard(sha(json(manifest))===c.hash,'Manifest verification failed.');
  approval(db,ctx,j,c.id,'acc');const rid=id(),lockedAt=now();run(db,'INSERT INTO releases VALUES(?,?,?,?,?,?,?,NULL)',t,rid,j.id,c.id,json(manifest),c.hash,lockedAt);freezeDelivery(db,j,c,rid,lockedAt);touch(db,ctx,j,{status:'Locked',locked_id:rid});break;}
 case 'rejectAcc':{
  guard(!!b.reason,'Record a correction reason.');
  const current=j.candidate_id,variant=get(db,'SELECT lang,format FROM artifacts WHERE tenant_id=? AND version_id=? ORDER BY lang,format LIMIT 1',t,current);
  guard(!!variant,'Candidate variant missing.');
  if(j.workflow==='ThreeParty'){
   // An end customer can request a correction, but must not dispatch studio work.
   run(db,'INSERT INTO comments(tenant_id,id,job_id,version_id,author_id,author_role,lang,format,body,x,y,audience,moderation,state,classification,round_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',t,id(),j.id,current,ctx.user.id,'customer',variant.lang,variant.format,b.reason,null,null,'all','pending','open',null,null,now(),now());touch(db,ctx,j);break;
  }
  guard(!!b.classification,'Correction classification is required.');
  const consumes=b.classification!=='ProductionDefect';let supp=null;
  if(consumes&&j.rounds_used>=j.revision_limit&&j.supplement_required){
   supp=b.supplementId&&get(db,"SELECT * FROM estimates WHERE tenant_id=? AND job_id=? AND id=? AND kind='supplement' AND state='approved'",t,j.id,b.supplementId);
   guard(!!supp&&!get(db,'SELECT 1 FROM rounds WHERE tenant_id=? AND supplement_id=?',t,supp.id),'Approved, unused supplement required.');
  }
  const rid=id(),n=get(db,'SELECT coalesce(max(number),0)+1 n FROM rounds WHERE tenant_id=? AND job_id=?',t,j.id).n;
  run(db,'INSERT INTO rounds VALUES(?,?,?,?,?,?,?,?,?)',t,rid,j.id,n,b.classification,+consumes,supp?.id??null,ctx.user.id,now());
  run(db,'INSERT INTO comments(tenant_id,id,job_id,version_id,author_id,author_role,lang,format,body,x,y,audience,moderation,state,classification,round_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',t,id(),j.id,current,ctx.user.id,'ordering',variant.lang,variant.format,b.reason,null,null,'ordering','not_required','dispatched',b.classification,rid,now(),now());
  if(b.masterChanged)touch(db,ctx,j,{status:'InProgress',master_id:null,approved_master_id:null,candidate_id:null,rounds_used:j.rounds_used+(consumes?1:0)});
  else touch(db,ctx,j,{status:'AccTest',candidate_id:null,rounds_used:j.rounds_used+(consumes?1:0)});
  break;}
 case 'deliver':{
  const release=get(db,'SELECT * FROM releases WHERE tenant_id=? AND id=?',t,j.locked_id);guard(!!release,'Locked release is missing.');verifyDeliverable(db,j,release);
  run(db,'UPDATE releases SET delivered_at=? WHERE tenant_id=? AND id=?',now(),t,release.id);
  run(db,'INSERT INTO delivery_shares VALUES(?,?,?,?,?,NULL)',t,j.id,release.id,'ordering',new Date(Date.now()+90*86400000).toISOString());
  touch(db,ctx,j,{status:'Delivered'});break;}
 case 'close':touch(db,ctx,j,{status:'Closed'});break;
 case 'reopen':guard(!!b.reason,'Record a correction reason.');touch(db,ctx,j,{status:'InProgress',master_id:null,approved_master_id:null,candidate_id:null,locked_id:null});break;
 case 'cancel':guard(!!b.reason,'Record cancellation reason.');touch(db,ctx,j,{status:'Cancelled'});break;
 default:fail(422,'action.invalid','Unknown action.');
 }
 audit(db,ctx,'job.'+action,'job',j.id,b);
 const shared=action==='shareOrdering'||action==='shareCustomer'||action==='submitFinal';
 const selected=action==='submitFinal'?j.candidate_id:j.master_id;
 notifyJob(db,ctx,j.id,j.reference+': '+action.replace(/([A-Z])/g,' $1'),action==='publishMaster'?'studio':action==='shareOrdering'?'ordering':'all',shared?{kind:'version',versionId:selected}:{});

}
export function jobRoutes(db){
 const r=Router(), t=req=>req.ctx.tenant.id;
 r.get('/jobs',(req,res)=>{const rows=jobRows(db,req.ctx,req.query),offset=Math.max(0,Number(req.query.offset)||0),limit=Math.min(1000,Math.max(1,Number(req.query.limit)||100));res.json({items:rows.slice(offset,offset+limit),total:rows.length})});
 r.get('/dashboard',(req,res)=>{
  const jobs=jobRows(db,req.ctx,req.query),global=req.query.scope==='global'?jobRows(db,req.ctx,{}):jobs;
  const zone=workspaceZone(db,t(req)),today=localDay(zone),soon=localDay(zone,new Date(Date.now()+7*86400000));
  const active=global.filter(j=>!['Delivered','Closed','Cancelled'].includes(j.status)),waiting=active.filter(j=>j.waitingForYou);
  const visible=jobRows(db,req.ctx,{});
  const choices=(key,name)=>[...new Map(visible.filter(j=>j[key]&&j[name]).map(j=>[j[key],{id:j[key],name:j[name]}])).values()].sort((a,b)=>a.name.localeCompare(b.name));
  res.json({today,filterRange:dueRange(db,t(req),req.query),filterOptions:{accounts:choices('pm_id','pm_name'),developers:choices('developer_id','developer_name'),products:choices('product_id','product_name')},kpis:{active:active.length,overdue:active.filter(j=>j.deadline&&j.deadline<today).length,waiting:waiting.length,due:active.filter(j=>j.deadline&&j.deadline>=today&&j.deadline<=soon).length,delivered:global.filter(j=>['Delivered','Closed'].includes(j.status)).length},waiting:waiting.slice(0,12),jobs:jobs.slice(0,1000),total:jobs.length});
 });
 r.get('/jobs/export',(req,res)=>{
  const rows=jobRows(db,req.ctx,req.query),format=req.query.format||'csv';
  if(!['csv','xlsx'].includes(format))fail(422,'export.invalid_format','Select CSV or XLSX.');
  sendJobExport(res,exportRows(db,req.ctx,rows),format);
 });
 r.post('/jobs',(req,res)=>{const b=dto(jobSchema,req.body);const jid=transaction(db,()=>createJob(db,req.ctx,b));res.status(201).json({id:jid})});
 r.get('/jobs/:id',(req,res)=>{
  const j=jobAccess(db,req.ctx,req.params.id);
  j.pm_name=j.pm_id?get(db,'SELECT name FROM users WHERE id=?',j.pm_id)?.name:null;j.developer_name=j.developer_id?get(db,'SELECT name FROM users WHERE id=?',j.developer_id)?.name:null;
  const studio=isStudio(j),ordering=j.roles.includes('OrderingCustomer');
  const versions=all(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND job_id=? ORDER BY number DESC',t(req),j.id).filter(v=>canVersion(db,req.ctx,j,v.id)).map(v=>{const {created_by,...x}=v;return {...x,manifest:parse(v.manifest),qa:parse(v.qa)}});
  const releases=all(db,'SELECT * FROM releases WHERE tenant_id=? AND job_id=? ORDER BY created_at DESC',t(req),j.id).filter(rel=>studio||!!get(db,'SELECT 1 FROM delivery_shares WHERE tenant_id=? AND release_id=? AND audience=? AND revoked_at IS NULL AND expires_at>?',t(req),rel.id,ordering?'ordering':'customer',now())).map(x=>({...x,manifest:parse(x.manifest),packages:packageSummary(db,j,x),customerShared:studio||ordering?!!get(db,"SELECT 1 FROM delivery_shares WHERE tenant_id=? AND release_id=? AND audience='customer' AND revoked_at IS NULL AND expires_at>?",t(req),x.id,now()):undefined}));
  const detail={...jobSummary(db,req.ctx,j),client:clientFor(db,req.ctx,j.client_id)?.name,campaign:get(db,'SELECT name FROM campaigns WHERE tenant_id=? AND id=?',t(req),j.campaign_id)?.name,versions,releases,comments:visibleComments(db,req.ctx,j),
    approvals:all(db,'SELECT a.*,u.name actor_name FROM approvals a JOIN users u ON u.id=a.actor_id WHERE a.tenant_id=? AND a.job_id=? ORDER BY a.created_at',t(req),j.id).filter(a=>canVersion(db,req.ctx,j,a.version_id)),
    acc:all(db,'SELECT * FROM acc_evidence WHERE tenant_id=? AND job_id=? ORDER BY created_at',t(req),j.id).filter(a=>canVersion(db,req.ctx,j,a.version_id))};
  detail.qaProfiles=jobProfiles(j).map(p=>studio?p:{code:p.code,version:p.version,name:p.name});
  detail.accMatrix=accMatrix(db,j,versions.find(v=>v.id===j.candidate_id));
  if(['AccTest','FinalApproval'].includes(j.status)&&j.candidate_id&&canVersion(db,req.ctx,j,j.candidate_id))detail.deliveryReadiness=deliveryReadiness(db,j,get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND job_id=? AND id=?',t(req),j.id,j.candidate_id));
  if(studio)for(const v of versions)v.runtime=runtimeSummary(db,j,v);
  const reviewTarget=j.status==='FinalApproval'?j.candidate_id:j.master_id;
  detail.reviewTargetVersionId=versions.some(v=>v.id===reviewTarget)?reviewTarget:null;
  const writable=detail.permissionRoles['creatives.review'],canAnnotate=writable.length&&!['Locked','Delivered','Closed','Cancelled'].includes(j.status);
  detail.commentableVersionIds=canAnnotate?versions.filter(v=>writable.some(r=>studioRoles.includes(r))||v.id===reviewTarget).map(v=>v.id):[];
  if(studio||ordering)Object.assign(detail,{assignmentHistory:assignmentHistory(db,req.ctx,j,studio),policySnapshot:findPolicy(db,t(req),j.policy_version),brief:j.brief,figma:j.figma,po:j.po,estimate_id:j.estimate_id,master_id:j.master_id,approved_master_id:j.approved_master_id,candidate_id:j.candidate_id,revision_limit:j.revision_limit,rounds_used:j.rounds_used,rounds:all(db,'SELECT * FROM rounds WHERE tenant_id=? AND job_id=? ORDER BY number',t(req),j.id),estimates:all(db,'SELECT * FROM estimates WHERE tenant_id=? AND job_id=? ORDER BY revision DESC',t(req),j.id).filter(e=>studio||e.state!=='draft').map(e=>({...e,lines:parse(e.lines)}))});
  if(studio)Object.assign(detail,{activity:all(db,"SELECT action,details,created_at,actor_id FROM audit WHERE tenant_id=? AND resource_type='job' AND resource_id=? ORDER BY id DESC LIMIT 100",t(req),j.id).map(a=>({...a,details:parse(a.details)}))});
  const currentEstimate=j.estimate_id?get(db,'SELECT state FROM estimates WHERE tenant_id=? AND id=?',t(req),j.estimate_id):null;
  const hasDispatch=studio&&!!get(db,"SELECT 1 FROM comments WHERE tenant_id=? AND job_id=? AND state='dispatched'",t(req),j.id);
  detail.workflowGuide=workflowGuide(j,detail,currentEstimate?.state,hasDispatch);
  res.set('ETag','"'+j.version+'"').json(detail);
 });
 r.patch('/jobs/:id',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','OrderingCustomer']);etag(req,j);
  const b=dto(z.object({title:text(180).optional(),brief:text(20000).optional(),figma:url.nullish(),po:z.string().max(120).nullish(),deadline:day.nullish(),previewDeadline:day.nullish(),accDeadline:day.nullish(),goLive:day.nullish(),reason:text(500).optional()}).strict(),req.body);
  guard(j.status==='Brief'||(j.roles.includes('ProductionManager')&&!['Locked','Delivered','Closed','Cancelled'].includes(j.status)),'Brief cannot be changed in this state.');
  if(j.status!=='Brief'){guard(!!b.reason,'Reason required for deadline adjustment.');guard(b.brief===undefined&&b.title===undefined&&b.figma===undefined&&b.po===undefined,'Approved brief scope cannot be edited directly.');}
  const keys={title:'title',brief:'brief',figma:'figma',po:'po',deadline:'deadline',previewDeadline:'preview_deadline',accDeadline:'acc_deadline',goLive:'go_live'};
  const changes=Object.fromEntries(Object.entries(b).filter(([k])=>keys[k]).map(([k,v])=>[keys[k],v]));
  const next={...j,...changes};
  guard(!next.go_live||!next.deadline||next.deadline<=next.go_live,'Delivery deadline must precede go-live.');
  guard(!next.acc_deadline||!next.deadline||next.acc_deadline<=next.deadline,'ACC deadline must precede delivery.');
  guard(!next.preview_deadline||!next.acc_deadline||next.preview_deadline<=next.acc_deadline,'Preview deadline must precede ACC.');
  transaction(db,()=>{touch(db,req.ctx,j,changes);audit(db,req.ctx,'job.update','job',j.id,{changes,reason:b.reason??null})});res.json({ok:true});
 });
 function eligibleDeveloper(req,j,uid){
  return !!get(db,`SELECT g.id FROM grants g JOIN tenant_users tu ON tu.tenant_id=g.tenant_id AND tu.user_id=g.user_id JOIN users u ON u.id=g.user_id
   WHERE g.tenant_id=? AND g.user_id=? AND g.role='Developer' AND tu.active=1 AND u.active=1 AND tu.license!='Free'
   AND (g.client_id IS NULL OR g.client_id=?) AND (g.valid_until IS NULL OR g.valid_until>?)`,t(req),uid,j.client_id,now());
 }
 r.get('/jobs/:id/assignment-candidates',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','OrderingCustomer']);
  const rows=all(db,'SELECT u.id,u.name FROM tenant_users tu JOIN users u ON u.id=tu.user_id WHERE tu.tenant_id=? AND tu.active=1 AND u.active=1 ORDER BY u.name',t(req));
  res.json({accounts:rows.filter(u=>eligibleAccount(db,t(req),u.id,j)),developers:j.roles.includes('ProductionManager')?rows.filter(u=>eligibleDeveloper(req,j,u.id)):[]});
 });
 r.post('/jobs/:id/assign',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','OrderingCustomer']);etag(req,j);
  const b=dto(z.object({developerId:uuid.nullish(),pmId:uuid.nullish(),reason:text(500).optional()}).strict(),req.body),manager=j.roles.includes('ProductionManager');
  guard(!['Closed','Cancelled'].includes(j.status),'Job is not assignable.');
  if(!manager&&(b.developerId!==undefined||!b.pmId))forbidden('Accounts can only hand over to an eligible account.');
  if(b.developerId!==undefined&&['Locked','Delivered'].includes(j.status))guard(false,'Production assignment is locked.');
  if(b.developerId&&!eligibleDeveloper(req,j,b.developerId))fail(422,'job.dev_invalid','Developer is not eligible.');
  if(b.pmId&&!eligibleAccount(db,t(req),b.pmId,j))fail(422,'job.account_invalid','Account is not eligible.');
  const before=j.pm_id,account=b.pmId===undefined?before:b.pmId,dev=b.developerId===undefined?j.developer_id:b.developerId;
  if(before!==account&&!b.reason&&!manager)fail(422,'job.assignment_reason_required','Provide a handover reason.');
  // Manager's legacy API may omit a reason; the UI always requests one. Account handovers require justification.
  const reason=b.reason||'Production manager assignment';
  transaction(db,()=>{
   touch(db,req.ctx,j,{pm_id:account,developer_id:dev});
   recordAssignment(db,t(req),j.id,'account',before,account,req.user.id,reason);
   recordAssignment(db,t(req),j.id,'developer',j.developer_id,dev,req.user.id,reason);
   audit(db,req.ctx,'job.assign','job',j.id,{before:{pmId:before,developerId:j.developer_id},after:{pmId:account,developerId:dev},reason});
   notifyJob(db,req.ctx,j.id,j.reference+': assignment updated','ordering',{alsoAccounts:[before,account]});
  });res.json({ok:true});
 });
 r.post('/jobs/:id/duplicate',(req,res)=>{const j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','OrderingCustomer']);const b=dto(z.object({title:text(180),deadline:day.nullish()}),req.body);const jid=transaction(db,()=>createJob(db,req.ctx,{clientId:j.client_id,campaignId:j.campaign_id,title:b.title,type:j.type,brief:j.brief,figma:j.figma,workflow:j.workflow,languages:parse(j.languages),masterLang:j.master_lang,formats:parse(j.formats),revisionLimit:j.revision_limit,supplementRequired:!!j.supplement_required,qaProfileCodes:jobProfiles(j).map(p=>p.code),deadline:b.deadline}));res.status(201).json({id:jid})});
 r.post('/jobs/:id/actions/:action',(req,res)=>{const j=jobWriteAccess(db,req.ctx,req.params.id);etag(req,j);const b=dto(z.object({reason:text(500).optional(),masterChanged:z.boolean().optional(),classification:z.enum(['ProductionDefect','CustomerChange','ScopeExtension','NewCreativeDirection']).optional(),supplementId:uuid.optional()}).strict(),req.body??{});transaction(db,()=>execute(db,req.ctx,j,req.params.action,b));res.json({ok:true,version:j.version+1})});
 r.get('/notifications',(req,res)=>res.json(all(db,'SELECT * FROM notifications WHERE tenant_id=? AND user_id=? ORDER BY created_at DESC LIMIT 100',t(req),req.user.id).filter(n=>{const j=get(db,'SELECT * FROM jobs WHERE tenant_id=? AND id=?',t(req),n.job_id);return j&&canReadNotice(db,req.ctx,j,n)})));
 r.post('/jobs/:id/seen',(req,res)=>{const j=jobAccess(db,req.ctx,req.params.id);run(db,'UPDATE notifications SET read_at=? WHERE tenant_id=? AND user_id=? AND job_id=? AND read_at IS NULL',now(),t(req),req.user.id,j.id);res.json({ok:true})});
 r.post('/notifications/read',(req,res)=>{run(db,'UPDATE notifications SET read_at=? WHERE tenant_id=? AND user_id=? AND read_at IS NULL',now(),t(req),req.user.id);res.json({ok:true})});
 return r;
}
