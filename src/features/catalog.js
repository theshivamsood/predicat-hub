import {Router} from 'express';
import {z} from 'zod';
import {all,get,run,transaction} from '../db.js';
import {audit,dto,fail,forbidden,id,now,text,uuid} from '../shared.js';
import {canClient} from './auth.js';
import {permissionContext} from './permissions.js';
const A='TenantAdmin', M='ProductionManager', O='OrderingCustomer', D='Developer';
const readable=[A,M,O,D], managers=[A,M,O];
const cfg={
 organizations:{schema:z.object({name:text(),type:z.enum(['studio','ordering','customer'])}).strict(),fields:['name','type']},
 clients:{schema:z.object({name:text(),orderingOrg:uuid,endOrg:uuid.nullish()}).strict(),fields:['name','ordering_org','end_org']},
 products:{schema:z.object({name:text(),clientId:uuid}).strict(),fields:['name','client_id']},
 campaigns:{schema:z.object({name:text(),clientId:uuid,productId:uuid.nullish()}).strict(),fields:['name','client_id','product_id']}
};
export function catalogRoutes(db){
 const r=Router(),tid=req=>req.ctx.tenant.id;
 const read=(req,table)=>all(db,'SELECT * FROM '+table+' WHERE tenant_id=? ORDER BY name',tid(req));
 const find=(req,table,id)=>get(db,'SELECT * FROM '+table+' WHERE tenant_id=? AND id=?',tid(req),id);
 const missing=()=>fail(404,'resource.not_found','Record not found or outside your authorized scope.');
 const blocked=()=>fail(409,'catalog.in_use','This record is already in use. Rename it if needed; linked workflow records cannot be deleted or moved.');
 const full=(ctx,roles)=>ctx.grants.some(g=>roles.includes(g.role)&&!g.client_id);
 const clientScope=(ctx,c)=>c&&canClient(ctx,c,managers);
 const visibleClients=req=>read(req,'clients').filter(c=>canClient(req.ctx,c,readable));
 const visibleOrgs=req=>{
  if(!req.ctx.grants.some(g=>managers.includes(g.role)))forbidden();
  if(full(req.ctx,[A,M]))return read(req,'organizations');
  const ids=new Set([...req.ctx.grants.filter(g=>managers.includes(g.role)).map(g=>g.org_id),...visibleClients(req).flatMap(c=>[c.ordering_org,c.end_org])]);
  return read(req,'organizations').filter(o=>ids.has(o.id));
 };
 function allowedRecord(req,table,x){
  const ctx=permissionContext(req.ctx,table+'.manage');
  if(table==='organizations')return full(ctx,[A])||x.type!=='studio'&&full(ctx,[M]);
  return table==='clients'?clientScope(ctx,x):clientScope(ctx,find(req,'clients',x.client_id));
 }
 // Explicit relationship checks avoid moving already-used records, including relationships
 // that grant access to historical creatives. FK constraints are also enforced.
 function referenced(req,table,x){
  const t=tid(req),q=(sql,...p)=>!!get(db,sql,t,...p);
  if(table==='organizations')return q('SELECT 1 FROM clients WHERE tenant_id=? AND (ordering_org=? OR end_org=?)',x.id,x.id)||q('SELECT 1 FROM grants WHERE tenant_id=? AND org_id=?',x.id)||x.type==='studio'&&get(db,"SELECT count(*) n FROM organizations WHERE tenant_id=? AND type='studio'",t).n<=1;
  if(table==='clients')return ['jobs','products','campaigns','grants','brand_assets','templates','production_invoices'].some(n=>q('SELECT 1 FROM '+n+' WHERE tenant_id=? AND client_id=?',x.id));
  if(table==='products')return q('SELECT 1 FROM campaigns WHERE tenant_id=? AND product_id=?',x.id);
  return q('SELECT 1 FROM jobs WHERE tenant_id=? AND campaign_id=?',x.id);
 }
 function normalize(req,table,body,old){
  const b=dto(cfg[table].schema,body),ctx=permissionContext(req.ctx,table+'.manage');
  if(!ctx.grants.length)forbidden();
  if(table==='organizations'){
   if(!allowedRecord(req,table,b))forbidden('Only an authorized workspace or production manager may manage this organization type.');
   if(old&&old.type!==b.type&&referenced(req,table,old))blocked();
   return b;
  }
  if(table==='clients'){
   const o=find(req,'organizations',b.orderingOrg),e=b.endOrg?find(req,'organizations',b.endOrg):null;
   if(o?.type!=='ordering'||(b.endOrg&&e?.type!=='customer'))fail(422,'client.invalid_organization','Select a valid ordering and optional end customer organization.');
   const x={id:old?.id, name:b.name,ordering_org:o.id,end_org:e?.id??null};
   if(old?!clientScope(ctx,x):!(full(ctx,[A,M])||ctx.grants.some(g=>g.role===O&&!g.client_id&&g.org_id===o.id)))forbidden('Client is outside your authorized scope.');
   // A scoped account cannot attach an unrelated advertiser; a production manager can onboard it.
   if(!full(ctx,[A,M])&&e&&e.id!==old?.end_org&&!visibleClients(req).some(c=>c.ordering_org===o.id&&c.end_org===e.id))forbidden('Ask the production manager to onboard this advertiser first.');
   if(old&&(old.ordering_org!==x.ordering_org||old.end_org!==x.end_org)){
    if(!full(ctx,[A,M]))forbidden('Only a full-scope manager may change the client relationship.');
    if(referenced(req,table,old))blocked();
   }
   delete x.id;return x;
  }
  const c=find(req,'clients',b.clientId);if(!clientScope(ctx,c))missing();
  const x={name:b.name,client_id:c.id};
  if(table==='campaigns'){
   const product=b.productId?find(req,'products',b.productId):null;
   if(b.productId&&product?.client_id!==c.id)fail(422,'campaign.invalid_product','Product must belong to the selected client.');
   x.product_id=product?.id??null;
  }
  if(old&&(old.client_id!==x.client_id||table==='campaigns'&&old.product_id!==x.product_id)&&referenced(req,table,old))blocked();
  return x;
 }
 for(const [table,config] of Object.entries(cfg)){
  r.get('/'+table,(req,res)=>{
   const rows=table==='organizations'?visibleOrgs(req):table==='clients'?visibleClients(req):read(req,table).filter(x=>visibleClients(req).some(c=>c.id===x.client_id));
   res.json(rows.map(x=>({...x,canEdit:allowedRecord(req,table,x),canDelete:allowedRecord(req,table,x)&&!referenced(req,table,x),...(table==='clients'?{canManageProducts:clientScope(permissionContext(req.ctx,'products.manage'),x),canManageCampaigns:clientScope(permissionContext(req.ctx,'campaigns.manage'),x)}:{})})));
  });
  r.post('/'+table,(req,res)=>{
   const oid=id();transaction(db,()=>{const x=normalize(req,table,req.body);const values={tenant_id:tid(req),id:oid,...x,...(table==='clients'?{created_at:now()}: {})};const keys=Object.keys(values);run(db,'INSERT INTO '+table+'('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')',...Object.values(values));audit(db,req.ctx,table+'.create',table,oid,x)});res.status(201).json({id:oid});
  });
  r.patch('/'+table+'/:id',(req,res)=>{
   transaction(db,()=>{const old=find(req,table,req.params.id);if(!old||!allowedRecord(req,table,old))missing();const x=normalize(req,table,req.body,old);run(db,'UPDATE '+table+' SET '+config.fields.map(k=>k+'=?').join(',')+' WHERE tenant_id=? AND id=?',...config.fields.map(k=>x[k]),tid(req),old.id);audit(db,req.ctx,table+'.update',table,old.id,{before:old,after:x})});res.json({ok:true});
  });
  r.delete('/'+table+'/:id',(req,res)=>{
   transaction(db,()=>{const old=find(req,table,req.params.id);if(!old||!allowedRecord(req,table,old))missing();if(referenced(req,table,old))blocked();run(db,'DELETE FROM '+table+' WHERE tenant_id=? AND id=?',tid(req),old.id);audit(db,req.ctx,table+'.delete',table,old.id,{before:old})});res.json({ok:true});
  });
 }
 return r;
}
