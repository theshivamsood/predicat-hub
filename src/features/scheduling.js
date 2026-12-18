import {jobProfiles} from './qa-policy.js';
import { Router } from 'express';
import { z } from 'zod';
import { all,get,run,transaction } from '../db.js';
import { audit,day,dto,etag,fail,guard,id,json,now,parse,text } from '../shared.js';
import { canClient,clientFor,jobWriteAccess,jobRoles,needRole,rank,ROLE_LICENSE } from './auth.js';
import { createJob } from './jobs.js';
import { currentPolicy } from './policy.js';

const defaults={id:null,version:0,timezone:'Europe/Brussels',working_days:'[1,2,3,4,5]',holidays:'[]',open_time:'09:00',close_time:'17:00'};
export const currentCalendar=(db,tid)=>get(db,'SELECT * FROM business_calendars WHERE tenant_id=? ORDER BY version DESC LIMIT 1',tid)??{...defaults,timezone:currentPolicy(db,tid).timezone};
const addDays=(value,n)=>{const d=new Date(value+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
export function addBusinessDays(value,days,cal){
 const work=parse(cal.working_days),holidays=new Set(parse(cal.holidays)),direction=days<0?-1:1;
 let date=value,remaining=Math.abs(days);while(remaining>0){date=addDays(date,direction);if(work.includes(new Date(date+'T00:00:00Z').getUTCDay())&&!holidays.has(date))remaining--}
 return date;
}
export function localDate(timezone,date=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);const val=t=>parts.find(p=>p.type===t)?.value;return val('year')+'-'+val('month')+'-'+val('day')}
function nextDate(d,f,anchor){if(f==='daily')return addDays(d,1);if(f==='weekly')return addDays(d,7);const [year,month]=d.split('-').map(Number),n=new Date(Date.UTC(year,month,1)),last=new Date(Date.UTC(n.getUTCFullYear(),n.getUTCMonth()+1,0)).getUTCDate();return n.toISOString().slice(0,7)+'-'+String(Math.min(anchor,last)).padStart(2,'0')}
const tz=z.string().max(80).refine(v=>{try{new Intl.DateTimeFormat('en',{timeZone:v});return true}catch{return false}},'Invalid IANA timezone');
const hhmm=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export function schedulingRoutes(db){
 const r=Router(),t=req=>req.ctx.tenant.id;
 r.get('/calendar-settings',(req,res)=>{needRole(req.ctx,['TenantAdmin','ProductionManager'],'Basic');const c=currentCalendar(db,t(req));res.json({...c,working_days:parse(c.working_days),holidays:parse(c.holidays)})});
 r.post('/calendar-settings',(req,res)=>{needRole(req.ctx,['TenantAdmin'],'Basic');const b=dto(z.object({timezone:tz,workingDays:z.array(z.number().int().min(0).max(6)).min(1).max(7),holidays:z.array(day).max(366),openTime:hhmm,closeTime:hhmm}),req.body);guard(new Set(b.workingDays).size===b.workingDays.length&&b.openTime<b.closeTime,'Invalid working days or opening hours.');const cid=id();transaction(db,()=>{const v=currentCalendar(db,t(req)).version+1;run(db,'INSERT INTO business_calendars VALUES(?,?,?,?,?,?,?,?,?)',t(req),cid,v,b.timezone,json(b.workingDays),json([...new Set(b.holidays)]),b.openTime,b.closeTime,now());audit(db,req.ctx,'calendar.version','calendar',cid,{version:v})});res.status(201).json({id:cid})});
 r.get('/business-deadline',(req,res)=>{const b=dto(z.object({date:day,days:z.coerce.number().int().min(-365).max(365)}),req.query);res.json({date:addBusinessDays(b.date,b.days,currentCalendar(db,t(req)))})});
 r.get('/recurring-schedules',(req,res)=>{
  const rows=all(db,'SELECT * FROM recurring_schedules WHERE tenant_id=? ORDER BY created_at DESC',t(req)).filter(s=>{const j=get(db,'SELECT * FROM jobs WHERE tenant_id=? AND id=?',t(req),s.source_job_id);return j&&jobRoles(db,req.ctx,j).some(r=>['ProductionManager','OrderingCustomer'].includes(r))});
  res.json(rows.map(s=>({...s,blueprint:parse(s.blueprint),occurrences:all(db,'SELECT occurrence_date,job_id,created_at FROM recurring_occurrences WHERE tenant_id=? AND schedule_id=? ORDER BY occurrence_date DESC LIMIT 50',t(req),s.id)})))
 });
 r.post('/jobs/:id/recurring',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','OrderingCustomer']);
  const b=dto(z.object({frequency:z.enum(['daily','weekly','monthly']),firstDate:day,leadDays:z.number().int().min(0).max(90),title:text(180)}),req.body);
  const c=currentCalendar(db,t(req));guard(b.firstDate>=localDate(c.timezone),'First occurrence cannot be in the past.');
  const sid=id(),blueprint={title:b.title,clientId:j.client_id,campaignId:j.campaign_id,type:j.type,brief:j.brief,figma:j.figma,workflow:j.workflow,languages:parse(j.languages),masterLang:j.master_lang,formats:parse(j.formats),revisionLimit:j.revision_limit,supplementRequired:!!j.supplement_required,qaProfileCodes:jobProfiles(j).map(p=>p.code)};
  transaction(db,()=>{run(db,'INSERT INTO recurring_schedules VALUES(?,?,?,?,?,?,?,?,?,?,?,NULL,?,1)',t(req),sid,j.id,req.user.id,json(blueprint),b.frequency,b.firstDate,+b.firstDate.slice(-2),c.timezone,b.leadDays,'active',now());audit(db,req.ctx,'recurring.create','job',j.id,{schedule:sid,frequency:b.frequency})});res.status(201).json({id:sid})
 });
 r.post('/recurring-schedules/:id/state',(req,res)=>{
  const s=get(db,'SELECT * FROM recurring_schedules WHERE tenant_id=? AND id=?',t(req),req.params.id);if(!s)fail(404,'resource.not_found','Schedule not found.');jobWriteAccess(db,req.ctx,s.source_job_id,['ProductionManager','OrderingCustomer']);etag(req,s);guard(s.state!=='cancelled','Cancelled schedules cannot be reactivated.');
  const b=dto(z.object({state:z.enum(['active','paused','cancelled'])}),req.body);transaction(db,()=>{run(db,'UPDATE recurring_schedules SET state=?,version=version+1 WHERE tenant_id=? AND id=?',b.state,t(req),s.id);audit(db,req.ctx,'recurring.'+b.state,'schedule',s.id)});res.json({ok:true});
 });
 return r;
}
export function processSchedules(db,at=new Date()){
 const schedules=all(db,"SELECT * FROM recurring_schedules WHERE state='active' ORDER BY next_date LIMIT 100"),result={created:0,blocked:0};
 for(const s of schedules){
  if(s.next_date>localDate(s.timezone,at))continue;
  const tenant=get(db,"SELECT * FROM tenants WHERE id=? AND status='active'",s.tenant_id);if(!tenant)continue;
  try{
   transaction(db,()=>{
    const live=get(db,"SELECT * FROM recurring_schedules WHERE tenant_id=? AND id=? AND state='active'",s.tenant_id,s.id);if(!live||live.next_date!==s.next_date)return;
    const user=get(db,'SELECT u.id,tu.license FROM users u JOIN tenant_users tu ON tu.user_id=u.id WHERE u.id=? AND tu.tenant_id=? AND u.active=1 AND tu.active=1',s.owner_id,s.tenant_id);
    guard(!!user,'Schedule owner no longer active.');
    const grants=all(db,'SELECT * FROM grants WHERE tenant_id=? AND user_id=? AND (valid_until IS NULL OR valid_until>?)',tenant.id,user.id,now()).filter(g=>rank[user.license]>=rank[ROLE_LICENSE[g.role]]);
    const ctx={tenant,user,license:user.license,grants},b=parse(live.blueprint);
    jobWriteAccess(db,ctx,live.source_job_id,['ProductionManager','OrderingCustomer']);
    const c=clientFor(db,ctx,b.clientId);guard(c&&canClient(ctx,c,['ProductionManager','OrderingCustomer']),'Schedule owner has insufficient current access.');
    if(!get(db,'SELECT 1 FROM recurring_occurrences WHERE tenant_id=? AND schedule_id=? AND occurrence_date=?',tenant.id,live.id,live.next_date)){
     const jid=createJob(db,ctx,{...b,deadline:addBusinessDays(live.next_date,live.lead_days,currentCalendar(db,tenant.id)),title:b.title.slice(0,164)+' — '+live.next_date});
     run(db,'INSERT INTO recurring_occurrences VALUES(?,?,?,?,?)',tenant.id,live.id,live.next_date,jid,now());audit(db,ctx,'recurring.occurrence','job',jid,{schedule:live.id,date:live.next_date});result.created++;
    }
    run(db,'UPDATE recurring_schedules SET next_date=?,last_error=NULL,version=version+1 WHERE tenant_id=? AND id=?',nextDate(live.next_date,live.frequency,live.anchor_day),tenant.id,live.id);
   })
  }catch(e){run(db,'UPDATE recurring_schedules SET last_error=? WHERE tenant_id=? AND id=?',String(e.status?e.message:'Occurrence processing failed').slice(0,500),s.tenant_id,s.id);result.blocked++}
 }
 return result;
}
