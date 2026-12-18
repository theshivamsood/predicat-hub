import { Router } from 'express';
import { z } from 'zod';
import { all,get,run,transaction } from '../db.js';
import { audit,dto,etag,fail,forbidden,json,now,parse } from '../shared.js';
import { needRole } from './auth.js';

// Normalize language tags to the app's established uppercase artifact naming convention.
export const languageTag=z.string().trim().min(2).max(35).refine(value=>{
 try {return /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(value)&&Intl.getCanonicalLocales(value).length===1}
 catch{return false}
},'Invalid creative language tag').transform(value=>Intl.getCanonicalLocales(value)[0].toUpperCase());
const languageArray=z.array(languageTag).min(1).max(100);
const defaultsArray=z.array(languageTag).min(1).max(12);
const timezone=z.string().max(80).refine(value=>{try {new Intl.DateTimeFormat('en',{timeZone:value});return true}catch{return false}});
function validateCatalog(catalog,defaults){
 if(new Set(catalog).size!==catalog.length||new Set(defaults).size!==defaults.length)fail(422,'policy.languages_duplicate','Creative languages must be unique.');
 if(!defaults.every(l=>catalog.includes(l)))fail(422,'policy.languages_invalid','Every default language must be in the creative language catalog.');
}
function readLanguages(schema,value,code){
 const validated=schema.safeParse(value);
 if(!validated.success)fail(422,code,'Choose a non-empty list of valid creative language tags.');
 return validated.data;
}
function decode(row){
 return {version:row.version,languageCatalog:parse(row.language_catalog),defaultLanguages:parse(row.default_languages),timezone:row.timezone,includedRevisionRoundsDefault:row.revision_rounds,actorId:row.actor_id,createdAt:row.created_at};
}
export function currentPolicy(db,tenantId){
 const row=get(db,'SELECT * FROM tenant_policy_versions WHERE tenant_id=? ORDER BY version DESC LIMIT 1',tenantId);
 if(!row)fail(409,'policy.unresolved','Workspace policy is unavailable. Contact an administrator.');
 return decode(row);
}
export function findPolicy(db,tenantId,version){
 const row=get(db,'SELECT * FROM tenant_policy_versions WHERE tenant_id=? AND version=?',tenantId,version);
 if(!row)fail(409,'policy.unresolved','Job policy snapshot is unavailable.');
 return decode(row);
}
function tenantAdmin(req){
 needRole(req.ctx,['TenantAdmin'],'Basic');
 if(!req.ctx.grants.some(g=>g.role==='TenantAdmin'&&!g.client_id))forbidden('Full workspace administration is required.');
}
export function policyRoutes(db){
 const r=Router(), t=req=>req.ctx.tenant.id;
 r.get('/tenant/policy',(req,res)=>{res.json(currentPolicy(db,t(req)))});
 r.get('/tenant/policy/history',(req,res)=>{
  tenantAdmin(req);res.json(all(db,'SELECT p.*,u.name actor_name FROM tenant_policy_versions p LEFT JOIN users u ON u.id=p.actor_id WHERE p.tenant_id=? ORDER BY p.version DESC',t(req)).map(p=>({...decode(p),actorName:p.actor_name})));
 });
 r.patch('/tenant/policy',(req,res)=>{
  tenantAdmin(req);
  // All supported fields are explicit; rejecting unknown settings avoids pretending
  // configurable workflows/export profiles or security overrides are implemented.
  const input=dto(z.object({languageCatalog:z.unknown().optional(),defaultLanguages:z.unknown().optional(),timezone:z.unknown().optional(),includedRevisionRoundsDefault:z.unknown().optional()}).strict(),req.body);
  const updated=transaction(db,()=>{
   const old=currentPolicy(db,t(req));etag(req,old);
   const catalog=input.languageCatalog===undefined?old.languageCatalog:readLanguages(languageArray,input.languageCatalog,'policy.languages_invalid');
   const defaults=input.defaultLanguages===undefined?old.defaultLanguages:readLanguages(defaultsArray,input.defaultLanguages,'policy.languages_required');
   validateCatalog(catalog,defaults);
   const zone=input.timezone===undefined?old.timezone:input.timezone;
   if(!timezone.safeParse(zone).success)fail(422,'policy.timezone_invalid','Use a valid IANA timezone, e.g. Europe/Brussels.');
   const rounds=input.includedRevisionRoundsDefault===undefined?old.includedRevisionRoundsDefault:input.includedRevisionRoundsDefault;
   if(!Number.isInteger(rounds)||rounds<0||rounds>50)fail(422,'policy.rounds_invalid','Included revision rounds must be an integer from 0 to 50.');
   const next=old.version+1;
   run(db,'INSERT INTO tenant_policy_versions VALUES(?,?,?,?,?,?,?,?)',t(req),next,json(catalog),json(defaults),zone,rounds,req.user.id,now());
   const result=currentPolicy(db,t(req));
   audit(db,req.ctx,'policy.version','tenant',t(req),{before:old,after:result});return result;
  });
  res.json(updated);
 });
 return r;
}
export function ownerPolicyRoutes(db){
 const r=Router();
 const read=()=>{const p=get(db,'SELECT * FROM platform_creative_defaults WHERE singleton=1');return {version:p.version,languageCatalog:parse(p.languages),defaultLanguages:parse(p.default_languages)}};
 r.get('/creative-defaults',(req,res)=>res.json(read()));
 r.patch('/creative-defaults',(req,res)=>{
  const b=dto(z.object({languageCatalog:languageArray,defaultLanguages:defaultsArray}).strict(),req.body);validateCatalog(b.languageCatalog,b.defaultLanguages);
  const result=transaction(db,()=>{const before=read();etag(req,before);run(db,'UPDATE platform_creative_defaults SET languages=?,default_languages=?,version=version+1 WHERE singleton=1',json(b.languageCatalog),json(b.defaultLanguages));const after=read();audit(db,req.ctx,'platform.creative_defaults','platform','creative-defaults',{before,after});return after});
  res.json(result);
 });
 return r;
}
