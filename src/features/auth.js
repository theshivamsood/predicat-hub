import { scryptSync, timingSafeEqual, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { registerInvitationAcceptance } from './invitations.js';
import { currentPermissions } from './permissions.js';
import { ownsAccountJob } from './accounts.js';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { all,get,run,transaction } from '../db.js';
import { audit,dto,fail,forbidden,id,now,sha,text,token,requireThat } from '../shared.js';

export function hashPassword(password){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex')}
function verifyPassword(password,hash){if(!hash)return false;const [salt,digest]=hash.split(':');const expected=Buffer.from(digest,'hex');const actual=scryptSync(password,salt,64);return expected.length===actual.length&&timingSafeEqual(expected,actual)}
export function authFeature(db,config){
 const router=Router(), cookieOptions={httpOnly:true,secure:config.production,sameSite:'lax',path:'/'};
 let discoveryPromise;
 async function discovery(){
  if(!discoveryPromise)discoveryPromise=(async()=>{const r=await fetch(config.oidcIssuer.replace(/\/$/,'')+'/.well-known/openid-configuration',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('OIDC discovery failed');const d=await r.json();if(d.issuer!==config.oidcIssuer||!['authorization_endpoint','token_endpoint','jwks_uri'].every(k=>d[k]?.startsWith('https://')))throw Error('Invalid OIDC metadata');return {...d,jwks:createRemoteJWKSet(new URL(d.jwks_uri))}})().catch(e=>{discoveryPromise=null;throw e});
  return discoveryPromise;
 }
 function session(req,res,user,method){
  const raw=token(), csrfToken=token();
  if(req.cookies.hub_session)run(db,'DELETE FROM sessions WHERE token_hash=?',sha(req.cookies.hub_session));
  run(db,'INSERT INTO sessions VALUES(?,?,?,?,?,?)',sha(raw),user.id,csrfToken,now(),new Date(Date.now()+8*3600000).toISOString(),method);
  res.cookie('hub_session',raw,{...cookieOptions,maxAge:8*3600000});return csrfToken;
 }
 function auth(req,res,next){
  const raw=req.cookies.hub_session;if(!raw)return fail(401,'auth.required','Sign in to continue.');
  const result=get(db,'SELECT u.*,s.csrf,s.auth_method FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.active=1',sha(raw),now());
  if(!result)return fail(401,'auth.required','Session expired. Sign in again.');
  req.user={id:result.id,name:result.name,email:result.email,owner:!!result.owner,authMethod:result.auth_method};req.csrf=result.csrf;
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.header('X-CSRF-Token')!==req.csrf)forbidden('Invalid request token.');
  next();
 }
 router.get('/config',(req,res)=>res.json({demo:config.demo,oidc:!!config.oidcIssuer}));
 router.post('/login',(req,res)=>{
  if(!config.demo)fail(404,'auth.unavailable','Password sign-in disabled.');
  const b=dto(z.object({email:z.string().email().max(254),password:z.string().min(1).max(512)}),req.body);
  const user=get(db,'SELECT * FROM users WHERE email=? AND active=1',b.email);
  const valid=verifyPassword(b.password,user?.password_hash??'00000000000000000000000000000000:'+('00'.repeat(64)));
  if(!user||!valid)fail(401,'auth.invalid','Invalid email or password.');
  const csrf=session(req,res,user,'demo');res.json({csrf});
 });
 router.get('/oidc/start',async(req,res)=>{
  requireThat(config.oidcIssuer,404,'auth.unavailable','OIDC not configured.');
  const d=await discovery(), state=token(), nonce=token(), verifier=token();
  transaction(db,()=>{run(db,'DELETE FROM oidc_attempts WHERE expires_at<=?',now());run(db,'INSERT INTO oidc_attempts VALUES(?,?,?,?)',sha(state),verifier,nonce,new Date(Date.now()+600000).toISOString())});
  res.cookie('hub_oidc',state,{...cookieOptions,maxAge:600000});
  const u=new URL(d.authorization_endpoint);for(const [k,v] of Object.entries({client_id:config.oidcClientId,response_type:'code',redirect_uri:config.publicUrl+'/api/v1/auth/oidc/callback',scope:'openid profile email',state,nonce,code_challenge:Buffer.from(sha(verifier),'hex').toString('base64url'),code_challenge_method:'S256'}))u.searchParams.set(k,v);
  res.redirect(u.toString());
 });
 router.get('/oidc/callback',async(req,res)=>{
  const {state,code}=req.query;requireThat(typeof state==='string'&&typeof code==='string'&&req.cookies.hub_oidc===state,401,'auth.invalid','Invalid login response.');
  const attempt=transaction(db,()=>{const a=get(db,'SELECT * FROM oidc_attempts WHERE state_hash=? AND expires_at>?',sha(state),now());run(db,'DELETE FROM oidc_attempts WHERE state_hash=?',sha(state));return a});
  requireThat(attempt,401,'auth.invalid','Login request expired.');res.clearCookie('hub_oidc',cookieOptions);
  const d=await discovery();
  const body=new URLSearchParams({grant_type:'authorization_code',client_id:config.oidcClientId,code,redirect_uri:config.publicUrl+'/api/v1/auth/oidc/callback',code_verifier:attempt.verifier});
  if(config.oidcClientSecret)body.set('client_secret',config.oidcClientSecret);
  const response=await fetch(d.token_endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,signal:AbortSignal.timeout(10000)});
  requireThat(response.ok,401,'auth.invalid','Identity provider rejected the login.');
  const data=await response.json();const {payload}=await jwtVerify(data.id_token,d.jwks,{issuer:config.oidcIssuer,audience:config.oidcClientId,algorithms:['RS256','ES256'],requiredClaims:['sub','exp','iat','nonce']});
  requireThat(payload.nonce===attempt.nonce&&typeof payload.sub==='string',401,'auth.invalid','Invalid identity token.');
  const user=get(db,'SELECT * FROM users WHERE issuer=? AND subject=? AND active=1',payload.iss,payload.sub);
  requireThat(user,403,'auth.not_provisioned','This identity has not been provisioned.');
  session(req,res,user,'oidc');res.redirect('/');
 });
 router.get('/me',auth,(req,res)=>{
  const workspaces=all(db,'SELECT t.id,t.name,t.slug,t.status,tu.license FROM tenant_users tu JOIN tenants t ON t.id=tu.tenant_id WHERE tu.user_id=? AND tu.active=1 ORDER BY t.name',req.user.id);
  res.json({user:req.user,csrf:req.csrf,workspaces});
 });
 router.post('/logout',auth,(req,res)=>{run(db,'DELETE FROM sessions WHERE token_hash=?',sha(req.cookies.hub_session));res.clearCookie('hub_session',cookieOptions);res.json({ok:true})});
 registerInvitationAcceptance(router,db,config,auth,session);
 return {router,auth};
}

export const ROLE_LICENSE={TenantAdmin:'Basic',ProductionManager:'Basic',Developer:'Basic',OrderingCustomer:'Free',EndCustomerReviewer:'Free'};
export const rank={Free:0,Basic:1,Pro:2};
export const studioRoles=['ProductionManager','Developer'];
export const role=(ctx,names)=>ctx.grants.some(g=>names.includes(g.role));
export const has=(ctx,name)=>role(ctx,[name]);
export const paid=ctx=>rank[ctx.license]>=1;
export const needRole=(ctx,names,min='Free')=>{if(!role(ctx,names)||rank[ctx.license]<rank[min])forbidden()};
export function tenantContext(db,req,res,next){
 const tid=req.header('X-Tenant-ID');
 if(!tid)forbidden('Select a workspace.');
 const tenant=get(db,'SELECT t.*,u.license FROM tenants t JOIN tenant_users u ON u.tenant_id=t.id JOIN users identity ON identity.id=u.user_id WHERE t.id=? AND u.user_id=? AND u.active=1 AND identity.active=1',tid,req.user.id);
 if(!tenant)forbidden('Workspace membership required.');
 if(tenant.status!=='active')forbidden('This workspace is not active.');
 const grants=all(db,'SELECT * FROM grants WHERE tenant_id=? AND user_id=? AND (valid_until IS NULL OR valid_until>?)',tid,req.user.id,now()).filter(g=>rank[tenant.license]>=rank[ROLE_LICENSE[g.role]]);
 if(!grants.length&&!(req.method==='GET'&&req.path==='/workspace'))forbidden('No active workspace role. Contact your workspace administrator.');
 req.ctx={tenant,user:req.user,license:tenant.license,grants,permissionMatrix:currentPermissions(db,tid).matrix};next();
}
export const tenantMiddleware=db=>(req,res,next)=>tenantContext(db,req,res,next);
export function ownerOnly(req,res,next){if(!req.user.owner)forbidden('Platform owner permission required.');req.ctx={user:req.user};next();}
export function canClient(ctx,client,roles){return ctx.grants.some(g=>roles.includes(g.role)&&(!g.client_id||g.client_id===client.id)&&(
 studioRoles.includes(g.role)||g.role==='TenantAdmin'||(g.role==='OrderingCustomer'&&g.org_id===client.ordering_org)||(g.role==='EndCustomerReviewer'&&g.org_id===client.end_org)
 ));}
export function clientFor(db,ctx,idValue){return get(db,'SELECT * FROM clients WHERE tenant_id=? AND id=?',ctx.tenant.id,idValue)}
export function sharedTo(db,ctx,job,versionId,audience){return !!get(db,'SELECT 1 FROM shares WHERE tenant_id=? AND job_id=? AND version_id=? AND audience=? AND revoked_at IS NULL AND expires_at>?',ctx.tenant.id,job.id,versionId,audience,now());}
export function jobRoles(db,ctx,job){
 const client=clientFor(db,ctx,job.client_id);if(!client)return [];
 return ctx.grants.filter(g=>(!g.client_id||g.client_id===client.id)&&(
 g.role==='ProductionManager'||(g.role==='Developer'&&job.developer_id===ctx.user.id)||(g.role==='OrderingCustomer'&&g.org_id===client.ordering_org)||
 (g.role==='EndCustomerReviewer'&&g.org_id===client.end_org&&(!!get(db,'SELECT 1 FROM shares WHERE tenant_id=? AND job_id=? AND audience=? AND revoked_at IS NULL AND expires_at>?',ctx.tenant.id,job.id,'customer',now())||!!get(db,"SELECT 1 FROM delivery_shares WHERE tenant_id=? AND job_id=? AND audience='customer' AND revoked_at IS NULL AND expires_at>?",ctx.tenant.id,job.id,now())))
 )).map(g=>g.role)
}
export function jobAccess(db,ctx,jobId,roles){const j=get(db,'SELECT * FROM jobs WHERE tenant_id=? AND id=?',ctx.tenant.id,jobId);if(!j)fail(404,'resource.not_found','Job not found.');const rr=jobRoles(db,ctx,j);if(!rr.length)fail(404,'resource.not_found','Job not found.');if(roles&&!rr.some(r=>roles.includes(r)))forbidden();if(!get(db,'SELECT 1 FROM tenant_policy_versions WHERE tenant_id=? AND version=?',ctx.tenant.id,j.policy_version))fail(409,'policy.unresolved','Job policy snapshot is unavailable.');return {...j,roles:rr}}
export function jobWriteRoles(db,ctx,j){return j.roles.filter(r=>r!=='OrderingCustomer'||ownsAccountJob(db,ctx,j))}
export function jobWriteAccess(db,ctx,jid,roles){
 const j=jobAccess(db,ctx,jid);const writable=jobWriteRoles(db,ctx,j);
 if(!writable.length||roles&&!writable.some(r=>roles.includes(r)))forbidden('Only the responsible account or authorized substitute may act on this job.');
 return {...j,roles:writable};
}
export const isStudio=j=>j.roles.some(r=>studioRoles.includes(r));
export const canVersion=(db,ctx,j,v)=>isStudio(j)||(j.roles.includes('OrderingCustomer')&&sharedTo(db,ctx,j,v,'ordering'))||(j.roles.includes('EndCustomerReviewer')&&sharedTo(db,ctx,j,v,'customer'));
