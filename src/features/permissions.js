// Fixed role ceilings preserve organization semantics, separation of duties and licenses.
// A workspace can enable/disable execution capabilities within these tested ceilings.
import {Router} from 'express';
import {all,get,run,transaction} from '../db.js';
import {audit,etag,fail,forbidden,json,now,parse} from '../shared.js';
const A='TenantAdmin', M='ProductionManager', D='Developer', O='OrderingCustomer', E='EndCustomerReviewer';
export const roles=[A,M,O,D,E];
const row=(id,label,group,eligible,defaults=eligible,locked=false)=>({id,label,group,eligible,defaults,locked});
export const catalog=[
 row('access.manage','Invite members, assign roles & licenses','Administration',[A],[A],true),
 row('policy.manage','Configure workspace policies','Administration',[A]),
 row('organizations.manage','Create, edit & delete organizations','Business',[A,M]),
 row('clients.manage','Create, edit & delete clients','Business',[A,M,O]),
 row('products.manage','Create, edit & delete products','Business',[A,M,O],[M,O]),
 row('campaigns.manage','Create, edit & delete campaigns','Business',[A,M,O],[M,O]),
 row('jobs.manage','Create, edit, duplicate & cancel jobs','Production',[M,O]),
 row('estimates.prepare','Prepare & submit estimates','Production',[M]),
 row('estimates.approve','Approve or reject estimates','Production',[O]),
 row('jobs.assign','Assign developers & hand over accounts','Production',[M,O]),
 row('production.start','Start production','Production',[M]),
 row('creatives.upload','Upload & publish creatives','Production',[M,D]),
 row('creatives.review','Comment, moderate, dispatch & resolve feedback','Review',[M,D,O,E]),
 row('creatives.approve','Approve master / agency / final ACC','Review',[O,E]),
 row('creatives.share','Share or revoke preview & delivery access','Review',[M,D,O]),
 row('qa.perform','Run QA, record ACC, submit final candidate','Production',[M,D]),
 row('delivery.manage','Deliver, close & reopen jobs','Production',[M]),
 row('delivery.download','Download authorized deliverables','Production',[M,D,O,E]),
 row('planning.manage','Manage planning & capacity','Production',[M]),
 row('time.log','Record production time','Finance',[M,D]),
 row('finance.manage','Reports, rates & production billing','Finance',[M]),
 row('brand.manage','Upload brand assets','Business',[A,M]),
 row('studio.manage','Use Creative Studio (Pro + module)','Production',[M,D])
];
export const baseline=Object.fromEntries(catalog.map(p=>[p.id,p.defaults]));
export function currentPermissions(db,tid){
 const r=get(db,'SELECT * FROM workspace_permission_versions WHERE tenant_id=? ORDER BY version DESC LIMIT 1',tid);
 return {version:r?.version??1,matrix:r?{...baseline,...parse(r.matrix)}:baseline,actorId:r?.actor_id??null,createdAt:r?.created_at??null};
}
export function allowed(ctx,permission,grant){return (ctx.permissionMatrix??baseline)[permission]?.includes(grant.role)===true}
export function permissionContext(ctx,permission){return {...ctx,grants:ctx.grants.filter(g=>allowed(ctx,permission,g))}}
export function requirePermission(ctx,permission){const c=permissionContext(ctx,permission);if(!c.grants.length)forbidden('Your workspace role does not allow this action.');return c}
export const actionPermissions={start:'production.start',publishMaster:'creatives.upload',shareOrdering:'creatives.share',shareCustomer:'creatives.share',agencyApprove:'creatives.approve',approveMaster:'creatives.approve',submitFinal:'qa.perform',approveAcc:'creatives.approve',rejectAcc:'creatives.approve',deliver:'delivery.manage',close:'delivery.manage',reopen:'delivery.manage',cancel:'jobs.manage'};
export function permissionRoutes(db){
 const r=Router();
 const admin=req=>{if(!req.ctx.grants.some(g=>g.role===A&&!g.client_id))forbidden('Full workspace administration is required.')};
 r.get('/permissions',(req,res)=>{admin(req);res.json({...currentPermissions(db,req.ctx.tenant.id),catalog,roles})});
 r.put('/permissions',(req,res)=>{
  admin(req);const t=req.ctx.tenant.id,previous=currentPermissions(db,t);etag(req,previous);
  const matrix=req.body?.matrix;
  if(!matrix||typeof matrix!=='object'||Array.isArray(matrix)||Object.keys(matrix).length!==catalog.length)fail(422,'permissions.invalid','Submit the complete permission matrix.');
  for(const p of catalog){const values=matrix[p.id];if(!Array.isArray(values)||new Set(values).size!==values.length||values.some(v=>!p.eligible.includes(v))||p.locked&&(values.length!==1||values[0]!==A))fail(422,'permissions.invalid','Unsupported assignment for '+p.label+'.');}
  const version=previous.version+1;
  transaction(db,()=>{run(db,'INSERT INTO workspace_permission_versions VALUES(?,?,?,?,?)',t,version,json(matrix),req.user.id,now());audit(db,req.ctx,'permissions.version','workspace',t,{version,before:previous.matrix,after:matrix})});
  res.json({version});
 });
 return r;
}
// Narrow the actual grants, rather than doing an unrelated workspace-wide role check.
// Existing endpoint role, scope, state and license checks still run with these grants.
export function permissionMiddleware(req,res,next){
 const p=req.path,m=req.method;let key;
 if(m==='GET'){
  if(/^\/(rates|reports|invoices)(\/|$)/.test(p)||p==='/timesheet/export')key='finance.manage';
  else if(p==='/timesheet')key='time.log';
  else if(p==='/planning'||/^\/planning\//.test(p)||/\/jobs\/[^/]+\/plan$/.test(p))key='planning.manage';
  else if(/\/jobs\/[^/]+\/assignment-candidates$/.test(p))key='jobs.assign';
  else if(/^\/studio\//.test(p))key='studio.manage';
  else if(/\/releases\/[^/]+\/(?:targets\/[^/]+\/)?download$/.test(p))key='delivery.download';
 }else{
  const action=p.match(/^\/jobs\/[^/]+\/actions\/([^/]+)$/);
  if(action)return next(); // actions() evaluates scoped permissions and workflow together
  else if(/^\/jobs\/[^/]+\/estimates(?:\/[^/]+\/submit)?$/.test(p))key='estimates.prepare';
  else if(/^\/jobs\/[^/]+\/estimates\//.test(p))key='estimates.approve';
  else if(p==='/jobs'||m==='PATCH'&&/^\/jobs\/[^/]+$/.test(p)||/\/jobs\/[^/]+\/duplicate$/.test(p))key='jobs.manage';
  else if(/\/jobs\/[^/]+\/assign$/.test(p))key='jobs.assign';
  else if(/\/jobs\/[^/]+\/versions$/.test(p))key='creatives.upload';
  else if(/\/jobs\/[^/]+\/(?:acc|versions\/[^/]+\/qa\/run)$/.test(p))key='qa.perform';
  else if(/\/jobs\/[^/]+\/(?:comments|feedback)(\/|$)/.test(p))key='creatives.review';
  else if(/\/jobs\/[^/]+\/(?:shares\/|releases\/[^/]+\/(?:share|revoke))/.test(p))key='creatives.share';
  else if(/\/jobs\/[^/]+\/time$/.test(p))key='time.log';
  else if(/^\/(rates|invoices)(\/|$)/.test(p))key='finance.manage';
  else if(/^\/studio\//.test(p))key='studio.manage';
  else if(p==='/brand-assets')key='brand.manage';
  else if(/^\/planning\//.test(p)||/\/jobs\/[^/]+\/plan$/.test(p))key='planning.manage';
  else if(p==='/calendar-settings'||p==='/tenant/policy'||/^\/qa\/profiles\//.test(p))key='policy.manage';
  else if(/\/jobs\/[^/]+\/recurring$/.test(p)||/^\/recurring-schedules\//.test(p))key='jobs.manage';
 }
 if(key)req.ctx=requirePermission(req.ctx,key);
 next();
}
