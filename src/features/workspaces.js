import { catalog,allowed } from './permissions.js';
import { Router } from 'express';
import { z } from 'zod';
import { all,get,run,transaction } from '../db.js';
import { id,now,audit,dto,text,uuid,cents,month,fail,forbidden,guard,json,parse,etag,sendCsv } from '../shared.js';
import { ROLE_LICENSE,rank,needRole,canClient,studioRoles,hashPassword } from './auth.js';
import {WORKSPACE_SLUG_PATTERN,WORKSPACE_SLUG_HELP,DEMO_PASSWORD_MIN,DEMO_PASSWORD_MAX,DEMO_PASSWORD_HELP} from '../../public/provisioning.js';

const tier=z.enum(['Free','Basic','Pro']), role=z.enum(Object.keys(ROLE_LICENSE));
const identity=z.object({name:text(),email:z.string().email().max(254),issuer:z.string().url().optional(),subject:text(255).optional(),password:z.string().min(DEMO_PASSWORD_MIN,DEMO_PASSWORD_HELP).max(DEMO_PASSWORD_MAX,DEMO_PASSWORD_HELP).optional()});
function createIdentity(db,b,config){
 if(!config.demo&&(!b.issuer||!b.subject||b.issuer!==config.oidcIssuer))fail(422,'identity.required','Provision an exact configured issuer and subject.');
 const u=b.issuer&&b.subject?get(db,'SELECT * FROM users WHERE issuer=? AND subject=?',b.issuer,b.subject):get(db,'SELECT * FROM users WHERE email=?',b.email);
 if(u){
  if(u.owner)fail(409,'identity.platform_owner','Use a separate workspace user. The SaaS Administrator account must remain separate.');
  if(!u.active)fail(409,'identity.inactive','This account is inactive. Choose an active administrator or contact the platform administrator.');
  if(config.demo&&!u.password_hash&&!(config.oidcIssuer&&u.issuer===config.oidcIssuer&&u.subject))fail(422,'identity.credentials_missing','This existing account has no usable sign-in credentials. Choose another account.');
  return u.id; // An existing identity keeps its original credentials; provisioning is not password reset.
 }
 if(config.demo&&!b.password&&!(config.oidcIssuer&&b.issuer===config.oidcIssuer&&b.subject))fail(422,'identity.password_required','Demo password is required for a new account. '+DEMO_PASSWORD_HELP);
 if(get(db,'SELECT id FROM users WHERE email=?',b.email))fail(409,'identity.email_in_use','This email is already associated with a different identity. Use the existing identity or another email.');
 const uid=id();run(db,'INSERT INTO users(id,name,email,password_hash,issuer,subject,created_at) VALUES(?,?,?,?,?,?,?)',uid,b.name,b.email,config.demo&&b.password?hashPassword(b.password):null,b.issuer??null,b.subject??null,now());return uid;
}
const planDto=z.object({name:text(),base_price:cents,basic_price:cents,pro_price:cents,job_limit:z.number().int().min(1).max(100000),storage_limit:z.number().int().min(1024).max(100000000000),studio_enabled:z.boolean()});
export function ownerRoutes(db,config){
 const r=Router();
 r.get('/tenants',(req,res)=>res.json(all(db,`SELECT t.*, (SELECT count(*) FROM tenant_users u WHERE u.tenant_id=t.id AND u.active=1 AND u.license!='Free') AS paid_seats,(SELECT count(*) FROM tenant_users u WHERE u.tenant_id=t.id AND u.active=1) AS members FROM tenants t ORDER BY t.name`)));
 r.post('/tenants',(req,res)=>{
  const b=dto(z.object({name:text(),slug:z.string().regex(new RegExp('^'+WORKSPACE_SLUG_PATTERN+'$','u'),WORKSPACE_SLUG_HELP),admin:identity}),req.body);
  const tenant=transaction(db,()=>{if(get(db,'SELECT id FROM tenants WHERE slug=?',b.slug))fail(409,'tenant.slug_in_use','This workspace identifier (slug) is already in use. Choose a different one.');const tid=id(),org=id();run(db,'INSERT INTO tenants(id,name,slug,created_at) VALUES(?,?,?,?)',tid,b.name,b.slug,now());run(db,'INSERT INTO organizations VALUES(?,?,?,?)',tid,org,b.name,'studio');const uid=createIdentity(db,b.admin,config);run(db,'INSERT INTO tenant_users VALUES(?,?,?,1)',tid,uid,'Basic');run(db,'INSERT INTO grants VALUES(?,?,?,?,?,?,NULL)',tid,id(),uid,'TenantAdmin',org,null);audit(db,{...req.ctx,tenant:{id:tid}},'tenant.provision','tenant',tid,{admin:uid});return tid});
  res.status(201).json({id:tenant});
 });
 r.patch('/tenants/:id',(req,res)=>{
  const t=get(db,'SELECT * FROM tenants WHERE id=?',req.params.id);if(!t)fail(404,'resource.not_found','Workspace not found.');etag(req,t);
  const b=dto(z.object({name:text(),slug:z.string().regex(new RegExp('^'+WORKSPACE_SLUG_PATTERN+'$','u'),WORKSPACE_SLUG_HELP)}).strict(),req.body);
  transaction(db,()=>{if(get(db,'SELECT 1 FROM tenants WHERE slug=? AND id!=?',b.slug,t.id))fail(409,'tenant.slug_in_use','This workspace identifier is already in use.');run(db,'UPDATE tenants SET name=?,slug=?,version=version+1 WHERE id=?',b.name,b.slug,t.id);audit(db,{...req.ctx,tenant:t},'tenant.update','tenant',t.id,{before:{name:t.name,slug:t.slug},after:b})});res.json({ok:true});
 });
 r.post('/tenants/:id/lifecycle',(req,res)=>{
  const t=get(db,'SELECT * FROM tenants WHERE id=?',req.params.id);if(!t)fail(404,'resource.not_found','Tenant not found.');etag(req,t);
  const b=dto(z.object({status:z.enum(['active','suspended','terminated']),reason:text(500)}),req.body);
  guard(t.status!=='terminated','Terminated tenant cannot be reactivated here.');
  transaction(db,()=>{run(db,'UPDATE tenants SET status=?,reason=?,version=version+1 WHERE id=?',b.status,b.reason,t.id);audit(db,{...req.ctx,tenant:t},'tenant.lifecycle','tenant',t.id,{from:t.status,...b})});res.json({ok:true});
 });
 r.get('/plans',(req,res)=>res.json(all(db,'SELECT * FROM plan_versions ORDER BY name,version DESC')));
 r.post('/plans',(req,res)=>{const b=dto(planDto,req.body);const pid=id();transaction(db,()=>{const v=get(db,'SELECT coalesce(max(version),0)+1 n FROM plan_versions WHERE name=?',b.name).n;run(db,'INSERT INTO plan_versions VALUES(?,?,?,?,?,?,?,?,?,?)',pid,b.name,v,b.base_price,b.basic_price,b.pro_price,b.job_limit,b.storage_limit,+b.studio_enabled,now());audit(db,req.ctx,'plan.create','plan',pid,{version:v})});res.status(201).json({id:pid})});
 r.post('/tenants/:id/agreement',(req,res)=>{const b=dto(z.object({planId:uuid}),req.body);const t=get(db,'SELECT * FROM tenants WHERE id=?',req.params.id),p=get(db,'SELECT * FROM plan_versions WHERE id=?',b.planId);if(!t||!p)fail(404,'resource.not_found','Tenant or plan not found.');etag(req,t);transaction(db,()=>{run(db,'INSERT INTO agreements VALUES(?,?,?,?,?)',t.id,id(),p.id,now(),now());run(db,'UPDATE tenants SET plan=?,base_price=?,basic_price=?,pro_price=?,job_limit=?,storage_limit=?,studio_enabled=?,version=version+1 WHERE id=?',p.name,p.base_price,p.basic_price,p.pro_price,p.job_limit,p.storage_limit,p.studio_enabled,t.id);audit(db,{...req.ctx,tenant:t},'agreement.create','tenant',t.id,{plan:p.id})});res.json({ok:true})});
 r.get('/invoices',(req,res)=>res.json(all(db,'SELECT i.*, t.name tenant_name FROM saas_invoices i JOIN tenants t ON t.id=i.tenant_id ORDER BY period DESC').map(i=>({...i,lines:parse(i.lines)}))));
 r.post('/invoices',(req,res)=>{
  const b=dto(z.object({tenantId:uuid,period:month}),req.body);const t=get(db,'SELECT * FROM tenants WHERE id=?',b.tenantId);if(!t)fail(404,'resource.not_found','Tenant not found.');
  // Only current-period assigned-seat snapshots; no backdating or unverified usage pricing.
  guard(b.period===now().slice(0,7),'Only current-period assigned-seat snapshot is supported.');
  const iid=id();transaction(db,()=>{const seats=all(db,"SELECT license,count(*) n FROM tenant_users WHERE tenant_id=? AND active=1 AND license!='Free' GROUP BY license",t.id);const lines=[{name:'Base',quantity:1,unit:t.base_price,total:t.base_price},...seats.map(s=>({name:s.license,quantity:s.n,unit:s.license==='Pro'?t.pro_price:t.basic_price,total:s.n*(s.license==='Pro'?t.pro_price:t.basic_price)}))];run(db,'INSERT INTO saas_invoices VALUES(?,?,?,?,?,?,?,?)',iid,t.id,b.period,json(lines),lines.reduce((s,l)=>s+l.total,0),'draft',null,now());audit(db,{...req.ctx,tenant:t},'saas.invoice.create','invoice',iid,{period:b.period})});res.status(201).json({id:iid})
 });
 r.post('/invoices/:id/action',(req,res)=>{const b=dto(z.object({action:z.enum(['approve','pay']),reference:text().optional()}),req.body);const i=get(db,'SELECT * FROM saas_invoices WHERE id=?',req.params.id);if(!i)fail(404,'resource.not_found','Invoice not found.');guard(b.action==='approve'?i.state==='draft':i.state==='approved'&&b.reference,'Invalid invoice transition.');transaction(db,()=>{run(db,'UPDATE saas_invoices SET state=?,payment_reference=? WHERE id=?',b.action==='approve'?'approved':'paid',b.reference??null,i.id);audit(db,{...req.ctx,tenant:{id:i.tenant_id}},'saas.invoice.'+b.action,'invoice',i.id)});res.json({ok:true})});
 r.get('/invoices/:id/export',(req,res)=>{const i=get(db,'SELECT * FROM saas_invoices WHERE id=?',req.params.id);if(!i)fail(404,'resource.not_found','Invoice not found.');guard(i.state!=='draft','Approve invoice before export.');sendCsv(res,'saas-invoice.csv',[['Item','Quantity','Unit (EUR)','Total (EUR)'],...parse(i.lines).map(l=>[l.name,l.quantity,(l.unit/100).toFixed(2),(l.total/100).toFixed(2)])])});
 return r;
}
export function workspaceRoutes(db,config){
 const r=Router(), tid=req=>req.ctx.tenant.id;
 const admin=req=>{needRole(req.ctx,['TenantAdmin'],'Basic');if(!req.ctx.grants.some(g=>g.role==='TenantAdmin'&&!g.client_id))forbidden('Full workspace administration is required.')};
 const member=(req,uid)=>{const u=get(db,'SELECT * FROM tenant_users WHERE tenant_id=? AND user_id=?',tid(req),uid);if(!u)fail(404,'resource.not_found','Member not found.');return u};
 const grantDto=z.object({role,orgId:uuid,clientId:uuid.nullish()}).strict();
 function validateGrant(req,b,license){
  if(b.role==='TenantAdmin')forbidden('Only bootstrap provisioning can create the tenant administrator.');
  if(rank[license]<rank[ROLE_LICENSE[b.role]])fail(422,'license.incompatible_role','License is incompatible with role.');
  const o=get(db,'SELECT * FROM organizations WHERE tenant_id=? AND id=?',tid(req),b.orgId);if(!o)fail(404,'resource.not_found','Organization not found.');
  const c=b.clientId?get(db,'SELECT * FROM clients WHERE tenant_id=? AND id=?',tid(req),b.clientId):null;
  if(b.clientId&&!c)fail(404,'resource.not_found','Client not found.');
  if(studioRoles.includes(b.role)&&o.type!=='studio'||b.role==='OrderingCustomer'&&(o.type!=='ordering'||c&&c.ordering_org!==o.id)||b.role==='EndCustomerReviewer'&&(o.type!=='customer'||c&&c.end_org!==o.id))forbidden('Role is incompatible with organization or scope.');
 }
 function assignGrant(req,uid,b){
  const u=member(req,uid);guard(u.active,'Reactivate member first.');validateGrant(req,b,u.license);
  const old=get(db,'SELECT id FROM grants WHERE tenant_id=? AND user_id=? AND role=? AND org_id=? AND client_id IS ? AND (valid_until IS NULL OR valid_until>?)',tid(req),uid,b.role,b.orgId,b.clientId??null,now());
  if(old)fail(409,'grant.duplicate','This active role and scope are already assigned.');
  const gid=id();run(db,'INSERT INTO grants VALUES(?,?,?,?,?,?,NULL)',tid(req),gid,uid,b.role,b.orgId,b.clientId??null);audit(db,req.ctx,'grant.assign','member',uid,{grant:gid,role:b.role,organization:b.orgId,scope:b.clientId??null});return gid;
 }
 function protectAdmin(req,u){
  const t=tid(req);
  if(!get(db,"SELECT 1 FROM grants WHERE tenant_id=? AND user_id=? AND role='TenantAdmin' AND (valid_until IS NULL OR valid_until>?)",t,u.user_id,now()))return;
  const replacement=get(db,"SELECT 1 FROM grants g JOIN tenant_users tu ON tu.tenant_id=g.tenant_id AND tu.user_id=g.user_id JOIN users u ON u.id=g.user_id WHERE g.tenant_id=? AND g.user_id!=? AND g.role='TenantAdmin' AND g.client_id IS NULL AND (g.valid_until IS NULL OR g.valid_until>?) AND tu.active=1 AND tu.license!='Free' AND u.active=1",t,u.user_id,now());
  if(!replacement)fail(409,'member.last_admin','The last active workspace administrator cannot be deactivated.');
 }
 r.get('/workspace',(req,res)=>{const {tenant,license,grants}=req.ctx;res.json({id:tenant.id,name:tenant.name,plan:tenant.plan,license,studioEnabled:!!tenant.studio_enabled,canManageRates:grants.some(g=>g.role==='ProductionManager'&&!g.client_id&&allowed(req.ctx,'finance.manage',g)),roles:grants.map(g=>g.role),permissions:catalog.filter(p=>grants.some(g=>allowed(req.ctx,p.id,g))).map(p=>p.id)})});
 r.get('/members',(req,res)=>{
  if(!req.ctx.grants.some(g=>['TenantAdmin','ProductionManager'].includes(g.role)))forbidden();
  const u=all(db,'SELECT u.id,u.name,u.email,t.license,t.active FROM tenant_users t JOIN users u ON u.id=t.user_id WHERE t.tenant_id=? ORDER BY u.name',tid(req));
  res.json(u.map(x=>({...x,grants:all(db,'SELECT id,role,org_id,client_id,valid_until FROM grants WHERE tenant_id=? AND user_id=?',tid(req),x.id)})))
 });
 r.post('/members/:id/status',(req,res)=>{
  admin(req);const b=dto(z.object({active:z.boolean()}).strict(),req.body);if(req.params.id===req.user.id)forbidden('Cannot change own membership.');
  transaction(db,()=>{const u=member(req,req.params.id);if(!b.active)protectAdmin(req,u);run(db,'UPDATE tenant_users SET active=? WHERE tenant_id=? AND user_id=?',+b.active,tid(req),u.user_id);audit(db,req.ctx,'member.status','member',u.user_id,{before:!!u.active,after:b.active})});res.json({ok:true});
 });
 r.patch('/members/:id/license',(req,res)=>{
  admin(req);if(req.params.id===req.user.id)forbidden('Cannot change your own license.');
  const b=dto(z.object({license:tier}).strict(),req.body);
  transaction(db,()=>{const u=member(req,req.params.id);
   const grants=all(db,'SELECT role FROM grants WHERE tenant_id=? AND user_id=? AND (valid_until IS NULL OR valid_until>?)',tid(req),u.user_id,now());
   if(grants.some(g=>rank[b.license]<rank[ROLE_LICENSE[g.role]]))fail(422,'license.incompatible_role','Remove incompatible roles before changing this license.');
   run(db,'UPDATE tenant_users SET license=? WHERE tenant_id=? AND user_id=?',b.license,tid(req),u.user_id);
   audit(db,req.ctx,'member.license','member',u.user_id,{before:u.license,after:b.license});
  });res.json({ok:true});
 });
 r.post('/members/:id/grants',(req,res)=>{
  admin(req);if(req.params.id===req.user.id)forbidden('Cannot assign your own roles.');
  const b=dto(grantDto,req.body);const gid=transaction(db,()=>assignGrant(req,req.params.id,b));res.status(201).json({id:gid});
 });
 r.patch('/members/:uid/grants/:id',(req,res)=>{
  admin(req);if(req.params.uid===req.user.id)forbidden('Cannot change your own roles.');
  const b=dto(grantDto,req.body);
  transaction(db,()=>{const u=member(req,req.params.uid);guard(u.active,'Reactivate member first.');const old=get(db,"SELECT * FROM grants WHERE tenant_id=? AND user_id=? AND id=? AND role!='TenantAdmin'",tid(req),u.user_id,req.params.id);
   if(!old)fail(404,'resource.not_found','Grant not found.');validateGrant(req,b,u.license);
   if(get(db,'SELECT 1 FROM grants WHERE tenant_id=? AND user_id=? AND id!=? AND role=? AND org_id=? AND client_id IS ? AND (valid_until IS NULL OR valid_until>?)',tid(req),u.user_id,old.id,b.role,b.orgId,b.clientId??null,now()))fail(409,'grant.duplicate','This active role and scope are already assigned.');
   run(db,'UPDATE grants SET role=?,org_id=?,client_id=? WHERE tenant_id=? AND id=?',b.role,b.orgId,b.clientId??null,tid(req),old.id);audit(db,req.ctx,'grant.update','member',u.user_id,{before:old,after:b});
  });res.json({ok:true});
 });
 r.delete('/members/:uid/grants/:id',(req,res)=>{admin(req);if(req.params.uid===req.user.id)forbidden();transaction(db,()=>{
  const existing=get(db,"SELECT * FROM grants WHERE tenant_id=? AND user_id=? AND id=? AND role!='TenantAdmin'",tid(req),req.params.uid,req.params.id);
  if(!existing)fail(404,'resource.not_found','Grant not found.');
  run(db,'DELETE FROM grants WHERE tenant_id=? AND user_id=? AND id=?',tid(req),req.params.uid,req.params.id);
  audit(db,req.ctx,'grant.revoke','member',req.params.uid,{before:existing});
 });res.json({ok:true})});
 r.get('/preferences',(req,res)=>res.json(parse(get(db,'SELECT settings FROM preferences WHERE tenant_id=? AND user_id=?',tid(req),req.user.id)?.settings??'{}')));
 r.put('/preferences',(req,res)=>{const b=dto(z.object({view:z.enum(['list','board','calendar']).optional(),kpiScope:z.enum(['global','filtered']).optional(),locale:z.enum(['en','fr','nl']).optional()}),req.body);const saved=transaction(db,()=>{const existing=parse(get(db,'SELECT settings FROM preferences WHERE tenant_id=? AND user_id=?',tid(req),req.user.id)?.settings??'{}');const merged={...existing,...b};run(db,'INSERT INTO preferences VALUES(?,?,?) ON CONFLICT(tenant_id,user_id) DO UPDATE SET settings=excluded.settings',tid(req),req.user.id,json(merged));return merged});res.json(saved)});
 r.get('/audit',(req,res)=>{admin(req);res.json(all(db,'SELECT id,actor_id,action,resource_type,resource_id,created_at FROM audit WHERE tenant_id=? ORDER BY id DESC LIMIT 200',tid(req)))});
 return r;
}
