import {Router} from 'express';
import {z} from 'zod';
import {all,get,run,transaction} from '../db.js';
import {audit,dto,fail,forbidden,id,now,sha,text,token} from '../shared.js';
import {hashPassword} from './auth.js';
const invitationToken=z.string().regex(/^[A-Za-z0-9_-]{43}$/);
function status(i){return i.accepted_at?'joined':i.revoked_at?'revoked':i.expires_at<=now()?'expired':'pending'}
function lookup(db,raw){const i=get(db,'SELECT i.*,t.name workspace,t.status tenant_status FROM workspace_invitations i JOIN tenants t ON t.id=i.tenant_id WHERE i.token_hash=?',sha(raw));if(!i||status(i)!=='pending'||i.tenant_status!=='active')fail(404,'invitation.unavailable','This invitation is invalid, expired, revoked or already used.');return i}
export function invitationsRoutes(db,config){
 const r=Router(),t=req=>req.ctx.tenant.id;
 const admin=req=>{if(!req.ctx.grants.some(g=>g.role==='TenantAdmin'&&!g.client_id))forbidden('Full workspace administration is required.')};
 r.get('/invitations',(req,res)=>{admin(req);res.json(all(db,'SELECT id,email,name,created_at,expires_at,accepted_at,revoked_at,accepted_by FROM workspace_invitations WHERE tenant_id=? ORDER BY created_at DESC',t(req)).map(i=>({...i,status:status(i)})))});
 r.post('/invitations',(req,res)=>{
  admin(req);const b=dto(z.object({name:text(),email:z.string().email().max(254),subject:text(255).optional()}).strict(),req.body),email=b.email.toLowerCase(),raw=token(),iid=id(),expires=new Date(Date.now()+7*86400000).toISOString();
  transaction(db,()=>{
   const u=get(db,'SELECT * FROM users WHERE email=?',email);
   if(u?.owner||u&&!u.active)fail(409,'identity.unavailable','This identity cannot be invited.');
   if(u&&get(db,'SELECT 1 FROM tenant_users WHERE tenant_id=? AND user_id=?',t(req),u.id))fail(409,'invitation.member_exists','This person is already a member. Manage their membership in Team.');
   if(get(db,'SELECT 1 FROM workspace_invitations WHERE tenant_id=? AND email=? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>?',t(req),email,now()))fail(409,'invitation.pending','An active invitation already exists. Revoke it before issuing another.');
   // Production account binding is explicit, never inferred from an unverified email.
   let issuer=null,subject=null;
   if(!config.demo){
    issuer=config.oidcIssuer;subject=u?.subject||b.subject;
    if(!issuer||!subject||u&&u.issuer!==issuer||b.subject&&u&&u.subject!==b.subject)fail(422,'invitation.identity_required','Provide the recipient’s exact configured OIDC subject.');
    if(!u){if(get(db,'SELECT 1 FROM users WHERE issuer=? AND subject=?',issuer,subject))fail(409,'identity.conflict','Identity already registered under another email.');run(db,'INSERT INTO users(id,name,email,issuer,subject,created_at) VALUES(?,?,?,?,?,?)',id(),b.name,email,issuer,subject,now());}
   }
   run(db,'INSERT INTO workspace_invitations(tenant_id,id,email,name,token_hash,issuer,subject,created_by,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)',t(req),iid,email,b.name,sha(raw),issuer,subject,req.user.id,now(),expires);
   audit(db,req.ctx,'invitation.create','invitation',iid,{email,expires});
  });res.status(201).json({id:iid,token:raw,expiresAt:expires});
 });
 r.delete('/invitations/:id',(req,res)=>{admin(req);transaction(db,()=>{const i=get(db,'SELECT * FROM workspace_invitations WHERE tenant_id=? AND id=?',t(req),req.params.id);if(!i)fail(404,'resource.not_found','Invitation not found.');if(status(i)!=='pending')fail(409,'invitation.inactive','Only pending invitations may be revoked.');run(db,'UPDATE workspace_invitations SET revoked_at=? WHERE tenant_id=? AND id=?',now(),t(req),i.id);audit(db,req.ctx,'invitation.revoke','invitation',i.id)});res.json({ok:true})});
 return r;
}
// Called by auth feature so acceptance can create a session using the established mechanism.
export function registerInvitationAcceptance(router,db,config,auth,session){
 router.post('/invitation/info',(req,res)=>{
  const raw=dto(invitationToken,req.body?.token),i=lookup(db,raw);
  res.json({workspace:i.workspace,email:i.email,name:i.name,existing:!!get(db,'SELECT 1 FROM users WHERE email=?',i.email),demo:config.demo});
 });
 function accept(req,res,u,raw){
  const i=lookup(db,raw);
  if(!u||u.owner||!u.active||u.email.toLowerCase()!==i.email.toLowerCase()||i.issuer&&(u.issuer!==i.issuer||u.subject!==i.subject))forbidden('Sign in as the identity invited to this workspace.');
  if(get(db,'SELECT 1 FROM tenant_users WHERE tenant_id=? AND user_id=?',i.tenant_id,u.id))fail(409,'invitation.member_exists','This person is already a member.');
  run(db,'INSERT INTO tenant_users VALUES(?,?,?,1)',i.tenant_id,u.id,'Free');
  run(db,'UPDATE workspace_invitations SET accepted_at=?,accepted_by=? WHERE tenant_id=? AND id=?',now(),u.id,i.tenant_id,i.id);
  audit(db,{tenant:{id:i.tenant_id},user:u},'invitation.accept','invitation',i.id);
  return i.tenant_id;
 }
 router.post('/invitation/accept',auth,(req,res)=>{
  const raw=dto(invitationToken,req.body?.token),u=get(db,'SELECT * FROM users WHERE id=?',req.user.id);
  const tenant=transaction(db,()=>accept(req,res,u,raw));res.json({tenant});
 });
 router.post('/invitation/register',(req,res)=>{
  if(!config.demo)fail(404,'auth.unavailable','Local registration is unavailable.');
  const b=dto(z.object({token:invitationToken,password:z.string().min(12).max(256)}).strict(),req.body);
  const {u,tenant}=transaction(db,()=>{
   const i=lookup(db,b.token);if(get(db,'SELECT 1 FROM users WHERE email=?',i.email))fail(409,'identity.exists','Sign in to your existing account to accept this invitation.');
   const uid=id();run(db,'INSERT INTO users(id,name,email,password_hash,created_at) VALUES(?,?,?,?,?)',uid,i.name,i.email,hashPassword(b.password),now());
   const u=get(db,'SELECT * FROM users WHERE id=?',uid);return {u,tenant:accept(req,res,u,b.token)};
  });session(req,res,u,'demo');res.status(201).json({tenant});
 });
}
