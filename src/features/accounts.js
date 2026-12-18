import {Router} from 'express';
import {z} from 'zod';
import {all,get,run,transaction} from '../db.js';
import {audit,day,dto,fail,forbidden,id,now,uuid} from '../shared.js';

export function workspaceZone(db,tid){
 return get(db,'SELECT timezone FROM business_calendars WHERE tenant_id=? ORDER BY version DESC LIMIT 1',tid)?.timezone||
 get(db,'SELECT timezone FROM tenant_policy_versions WHERE tenant_id=? ORDER BY version DESC LIMIT 1',tid)?.timezone||'Europe/Brussels';
}
export function localDay(zone,at=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(at);
 return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
}
export function orderingGrants(db,tid,uid,at=now()){
 return all(db,`SELECT g.* FROM grants g JOIN tenant_users tu ON tu.tenant_id=g.tenant_id AND tu.user_id=g.user_id JOIN users u ON u.id=g.user_id
 JOIN organizations o ON o.tenant_id=g.tenant_id AND o.id=g.org_id
 WHERE g.tenant_id=? AND g.user_id=? AND g.role='OrderingCustomer' AND tu.active=1 AND u.active=1 AND o.type='ordering' AND (g.valid_until IS NULL OR g.valid_until>?)`,tid,uid,at);
}
export function eligibleAccount(db,tid,uid,job,at=now()){
 if(!uid)return false;
 const c=get(db,'SELECT ordering_org FROM clients WHERE tenant_id=? AND id=?',tid,job.client_id);
 return !!c&&orderingGrants(db,tid,uid,at).some(g=>g.org_id===c.ordering_org&&(!g.client_id||g.client_id===job.client_id));
}
export function activeCoverage(db,tid,job,at=new Date()){
 // No delegation chain, no durable grant elevation, and no authority without BOTH current grants.
 if(!job.pm_id||!eligibleAccount(db,tid,job.pm_id,job,at.toISOString())||['Closed','Cancelled'].includes(job.status))return null;
 const a=all(db,'SELECT * FROM account_absences WHERE tenant_id=? AND owner_id=? AND cancelled_at IS NULL',tid,job.pm_id).find(a=>{const d=localDay(a.timezone,at);return a.start_date<=d&&d<=a.end_date});
 if(!a||!eligibleAccount(db,tid,a.substitute_id,job,at.toISOString()))return null;
 return a;
}
export function ownsAccountJob(db,ctx,job){
 return job.pm_id===ctx.user.id||activeCoverage(db,ctx.tenant.id,job)?.substitute_id===ctx.user.id;
}
export function assignmentHistory(db,ctx,j,studio){
 return all(db,`SELECT h.kind,h.before_user_id,h.after_user_id,h.actor_id,h.reason,h.created_at,
 p.name before_name,n.name after_name,a.name actor_name
 FROM assignment_history h LEFT JOIN users p ON p.id=h.before_user_id LEFT JOIN users n ON n.id=h.after_user_id LEFT JOIN users a ON a.id=h.actor_id
 WHERE h.tenant_id=? AND h.job_id=? ORDER BY h.created_at DESC,h.rowid DESC`,ctx.tenant.id,j.id).filter(h=>studio||h.kind==='account');
}
export function recordAssignment(db,tid,jobId,kind,before,after,actor,reason){
 if(before===after)return;
 run(db,'INSERT INTO assignment_history VALUES(?,?,?,?,?,?,?,?,?)',tid,id(),jobId,kind,before??null,after??null,actor??null,reason,now());
}
export function accountRoutes(db){
 const r=Router(), t=req=>req.ctx.tenant.id;
 function self(req){const gs=orderingGrants(db,t(req),req.user.id);if(!gs.length)forbidden('Ordering account membership required.');return gs}
 function candidates(req,gs){
  const rs=all(db,'SELECT u.id,u.name FROM tenant_users tu JOIN users u ON u.id=tu.user_id WHERE tu.tenant_id=? AND tu.active=1 AND u.active=1 AND u.id!=? ORDER BY u.name',t(req),req.user.id);
  return rs.filter(u=>orderingGrants(db,t(req),u.id).some(g=>gs.some(s=>s.org_id===g.org_id&&(!s.client_id||!g.client_id||s.client_id===g.client_id))));
 }
 r.get('/account-absences',(req,res)=>{
  const gs=self(req),tz=workspaceZone(db,t(req));
  const absences=all(db,'SELECT a.*,o.name owner_name,s.name substitute_name FROM account_absences a JOIN users o ON o.id=a.owner_id JOIN users s ON s.id=a.substitute_id WHERE a.tenant_id=? AND (a.owner_id=? OR a.substitute_id=?) ORDER BY start_date DESC',t(req),req.user.id,req.user.id);
  res.json({timezone:tz,today:localDay(tz),candidates:candidates(req,gs),absences:absences.map(a=>({...a,state:a.cancelled_at?'cancelled':localDay(a.timezone)<a.start_date?'planned':localDay(a.timezone)>a.end_date?'expired':'active'}))});
 });
 r.post('/account-absences',(req,res)=>{
  const gs=self(req),b=dto(z.object({substituteId:uuid,startDate:day,endDate:day}).strict(),req.body),tz=workspaceZone(db,t(req));
  if(!candidates(req,gs).some(u=>u.id===b.substituteId))fail(422,'absence.substitute_invalid','Select an eligible account from the same authorized organization.');
  if(b.startDate<localDay(tz)||b.endDate<b.startDate)fail(422,'absence.date_invalid','Select a current or future date range.');
  if((Date.parse(b.endDate)-Date.parse(b.startDate))/86400000>=90)fail(422,'absence.too_long','Absence may last at most 90 calendar days.');
  const aid=id();
  transaction(db,()=>{
   // Prevent overlapping cover chains or mutually absent accounts; allow one substitute to cover multiple colleagues.
   const conflict=get(db,`SELECT 1 FROM account_absences WHERE tenant_id=? AND cancelled_at IS NULL AND start_date<=? AND end_date>=? AND
   (owner_id=? OR owner_id=? OR substitute_id=?)`,t(req),b.endDate,b.startDate,req.user.id,b.substituteId,req.user.id);
   if(conflict)fail(422,'absence.overlap','This period conflicts with an existing absence or coverage assignment.');
   run(db,'INSERT INTO account_absences VALUES(?,?,?,?,?,?,?,?,NULL)',t(req),aid,req.user.id,b.substituteId,b.startDate,b.endDate,tz,now());
   audit(db,req.ctx,'account.absence.create','absence',aid,b);
  });res.status(201).json({id:aid});
 });
 r.delete('/account-absences/:id',(req,res)=>{
  self(req);transaction(db,()=>{const a=get(db,'SELECT * FROM account_absences WHERE tenant_id=? AND id=? AND owner_id=?',t(req),req.params.id,req.user.id);
   if(!a)fail(404,'resource.not_found','Absence not found.');
   if(a.cancelled_at||localDay(a.timezone)>a.end_date)fail(409,'absence.inactive','Absence is no longer active.');
   run(db,'UPDATE account_absences SET cancelled_at=? WHERE tenant_id=? AND id=?',now(),t(req),a.id);audit(db,req.ctx,'account.absence.cancel','absence',a.id);
  });res.json({ok:true});
 });
 return r;
}
