import {Router} from 'express';
import {z} from 'zod';
import {all,get,run,transaction} from '../db.js';
import {audit,day,dto,etag,fail,forbidden,guard,json,now,parse,text,uuid} from '../shared.js';
import {canClient,jobWriteAccess,needRole} from './auth.js';
import {currentCalendar,localDate} from './scheduling.js';
import {touch} from './jobs.js';

const TERMINAL=['Locked','Delivered','Closed','Cancelled'];
const MAX_DAYS=366;
const addDays=(value,n)=>{const d=new Date(value+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const weekday=d=>new Date(d+'T00:00:00Z').getUTCDay();
const monday=d=>addDays(d,-((weekday(d)+6)%7));
const span=(start,end)=>Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;
const days=(start,end)=>{const length=span(start,end);return length>0&&length<=MAX_DAYS?Array.from({length},(_,i)=>addDays(start,i)):[]};
const timeMinutes=s=>{const [h,m]=s.split(':').map(Number);return h*60+m};
const defaultCapacity=()=>({version:0,weeklyMinutes:Array(7).fill(null),exceptions:[],createdAt:null});
const decodeCapacity=r=>r?{version:r.version,weeklyMinutes:parse(r.weekly_minutes),exceptions:parse(r.exceptions),createdAt:r.created_at}:defaultCapacity();
const decodePlan=r=>r?{version:r.version,startDate:r.start_date,endDate:r.end_date,totalMinutes:r.total_minutes,reason:r.reason,createdAt:r.created_at}:{version:0,startDate:null,endDate:null,totalMinutes:null,reason:null,createdAt:null};
const latestCapacity=(db,tid,uid)=>decodeCapacity(get(db,'SELECT * FROM developer_capacity_versions WHERE tenant_id=? AND user_id=? ORDER BY version DESC LIMIT 1',tid,uid));
const latestPlan=(db,tid,jid)=>decodePlan(get(db,'SELECT * FROM job_plan_versions WHERE tenant_id=? AND job_id=? ORDER BY version DESC LIMIT 1',tid,jid));
const availableCalendar=cal=>({work:new Set(parse(cal.working_days)),holidays:new Set(parse(cal.holidays)),minutes:timeMinutes(cal.close_time)-timeMinutes(cal.open_time)});
export function capacityOn(date,calendar,capacity){
 if(!calendar.work.has(weekday(date))||calendar.holidays.has(date))return 0;
 const specific=capacity.exceptions.find(x=>x.date===date);
 return Math.max(0,Math.min(calendar.minutes,specific?.minutes??capacity.weeklyMinutes[weekday(date)]??calendar.minutes));
}
// Preserve every integer minute: distribute proportionally to working availability,
// even when demand exceeds capacity; zero-capacity windows remain visibly unplanned.
export function distributeMinutes(minutes,slots){
 const total=slots.reduce((n,x)=>n+x.capacity,0);
 if(!total||minutes<=0)return [];
 let assigned=0;
 const out=slots.filter(x=>x.capacity>0).map(x=>{const exact=minutes*x.capacity/total,amount=Math.floor(exact);assigned+=amount;return {...x,minutes:amount,fraction:exact-amount}});
 const priority=[...out].sort((a,b)=>b.fraction-a.fraction||a.date.localeCompare(b.date));
 for(let i=0;i<minutes-assigned;i++)priority[i%priority.length].minutes++;
 return out.map(({date,minutes})=>({date,minutes})).filter(x=>x.minutes>0);
}
function manager(req){needRole(req.ctx,['ProductionManager'],'Basic')}
const fullManager=req=>req.ctx.grants.some(g=>g.role==='ProductionManager'&&!g.client_id);
function visibleClients(db,ctx){return all(db,'SELECT * FROM clients WHERE tenant_id=?',ctx.tenant.id).filter(c=>canClient(ctx,c,['ProductionManager']))}
function developers(db,ctx,clients,full){
 const ids=new Set(clients.map(c=>c.id)),grants=all(db,`SELECT g.user_id,g.client_id,u.name FROM grants g JOIN tenant_users tu ON tu.tenant_id=g.tenant_id AND tu.user_id=g.user_id JOIN users u ON u.id=g.user_id
 WHERE g.tenant_id=? AND g.role='Developer' AND tu.active=1 AND tu.license!='Free' AND u.active=1 AND (g.valid_until IS NULL OR g.valid_until>?) ORDER BY u.name,g.user_id`,ctx.tenant.id,now());
 const result=new Map();
 for(const g of grants)if(full||ids.size>0&&(!g.client_id||ids.has(g.client_id))){const d=result.get(g.user_id)||{id:g.user_id,name:g.name,clientIds:[]};if(!g.client_id)d.unrestricted=true;else d.clientIds.push(g.client_id);result.set(g.user_id,d)}
 return [...result.values()];
}
const capacityInput=z.object({weeklyMinutes:z.array(z.number().int().min(0).max(1440).nullable()).length(7),exceptions:z.array(z.object({date:day,minutes:z.number().int().min(0).max(1440)}).strict()).max(366)}).strict();
const planInput=z.object({startDate:day.nullable(),endDate:day.nullable(),totalMinutes:z.number().int().min(0).max(1000000).nullable(),reason:text(500)}).strict();
function interval(query,today){
 const q=dto(z.object({period:z.enum(['week','month']).default('week'),date:day.optional()}).strict(),query),anchor=q.date||today;
 if(q.period==='week'){const from=monday(anchor);return {period:q.period,anchor,from,to:addDays(from,6)}}
 const from=anchor.slice(0,7)+'-01',d=new Date(from+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);return {period:q.period,anchor,from,to:addDays(d.toISOString().slice(0,10),-1)};
}
export function planningRoutes(db){
 const r=Router(),t=req=>req.ctx.tenant.id;
 r.get('/planning',(req,res)=>{
  manager(req);const full=fullManager(req),clients=visibleClients(db,req.ctx),clientIds=new Set(clients.map(c=>c.id)),cal=currentCalendar(db,t(req)),calendar=availableCalendar(cal),today=localDate(cal.timezone),range=interval(req.query,today);
  const devs=developers(db,req.ctx,clients,full),byDev=new Map(devs.map(d=>[d.id,d])),capacities=new Map(devs.map(d=>[d.id,latestCapacity(db,t(req),d.id)]));
  const jobs=all(db,`SELECT j.*,c.name client_name FROM jobs j JOIN clients c ON c.tenant_id=j.tenant_id AND c.id=j.client_id WHERE j.tenant_id=? ORDER BY coalesce(j.deadline,'9999-12-31'),j.reference`,t(req)).filter(j=>clientIds.has(j.client_id));
  const jobIds=new Set(jobs.map(j=>j.id));
  const estimate=new Map(all(db,`SELECT e.job_id,sum(e.minutes) minutes FROM estimates e JOIN jobs j ON j.tenant_id=e.tenant_id AND j.id=e.job_id
   WHERE e.tenant_id=? AND e.state='approved' AND (e.kind='supplement' OR e.id=j.estimate_id) GROUP BY e.job_id`,t(req)).filter(x=>jobIds.has(x.job_id)).map(x=>[x.job_id,x.minutes]));
  const actual=new Map(all(db,'SELECT job_id,sum(minutes) minutes FROM time_entries WHERE tenant_id=? GROUP BY job_id',t(req)).filter(x=>jobIds.has(x.job_id)).map(x=>[x.job_id,x.minutes]));
  const times=all(db,'SELECT job_id,user_id,date,sum(minutes) minutes FROM time_entries WHERE tenant_id=? AND date BETWEEN ? AND ? GROUP BY job_id,user_id,date',t(req),range.from,range.to).filter(x=>jobIds.has(x.job_id));
  const actualByDay=new Map(),actualByJob=new Map();for(const a of times){const k=a.user_id+'|'+a.date;actualByDay.set(k,(actualByDay.get(k)||0)+a.minutes);actualByJob.set(a.job_id,(actualByJob.get(a.job_id)||0)+a.minutes)}
  const actualToday=new Map();for(const a of all(db,'SELECT job_id,user_id,sum(minutes) minutes FROM time_entries WHERE tenant_id=? AND date=? GROUP BY job_id,user_id',t(req),today).filter(x=>jobIds.has(x.job_id)))actualToday.set(a.user_id,(actualToday.get(a.user_id)||0)+a.minutes);
  const remainingFor=(uid,date)=>date<today?0:Math.max(0,capacityOn(date,calendar,capacities.get(uid))-(date===today?actualToday.get(uid)||0:0));
  const demand=new Map(),rows=[];
  for(const j of jobs){
   const active=!TERMINAL.includes(j.status),estimatedMinutes=estimate.get(j.id)??null,actualMinutes=actual.get(j.id)||0,plan=latestPlan(db,t(req),j.id),budget=plan.totalMinutes??estimatedMinutes;
   const remaining=active&&budget!==null?Math.max(0,budget-actualMinutes):0;
   const rawStart=plan.startDate||today,rawEnd=plan.endDate||j.deadline,start=rawStart<today?today:rawStart,end=rawEnd;
   const d=byDev.get(j.developer_id),eligible=!!d&&(d.unrestricted||d.clientIds.includes(j.client_id)),issues=[];
   let allocations=[];
   if(active){
    if(j.deadline&&j.deadline<today)issues.push('Delivery deadline overdue');
    if(!j.deadline)issues.push('Delivery deadline missing');
    if(plan.endDate&&j.deadline&&plan.endDate>j.deadline)issues.push('Planned finish after delivery deadline');
    if((j.preview_deadline&&j.acc_deadline&&j.preview_deadline>j.acc_deadline)||(j.acc_deadline&&j.deadline&&j.acc_deadline>j.deadline)||(j.deadline&&j.go_live&&j.deadline>j.go_live))issues.push('Milestone dates are out of sequence');
    if(!eligible)issues.push(j.developer_id?'Assigned developer is not currently eligible':'Developer not assigned');
    if(budget===null)issues.push('Approved estimate or planning effort missing');
    if(budget!==null&&actualMinutes>budget)issues.push('Actual effort exceeds plan');
    if(remaining>0){
     if(!end)issues.push('Set a planning finish date');
     else if(end<start||span(start,end)>MAX_DAYS||start>addDays(today,MAX_DAYS-1)||end>addDays(today,MAX_DAYS-1))issues.push('Remaining effort has no valid future window (maximum 366 days)');
     else if(eligible){
      const slots=days(start,end).map(date=>({date,capacity:remainingFor(d.id,date)}));
      if(!slots.some(x=>x.capacity>0))issues.push('No developer availability in planning window');
      else allocations=distributeMinutes(remaining,slots);
     }
    }
   }
   for(const a of allocations){const k=j.developer_id+'|'+a.date;demand.set(k,(demand.get(k)||0)+a.minutes)}
   const plannedMinutes=allocations.filter(a=>a.date>=range.from&&a.date<=range.to).reduce((s,a)=>s+a.minutes,0);
   rows.push({id:j.id,version:j.version,reference:j.reference,title:j.title,client:j.client_name,status:j.status,developerId:j.developer_id,developer:eligible?d.name:null,deadline:j.deadline,previewDeadline:j.preview_deadline,accDeadline:j.acc_deadline,goLive:j.go_live,estimatedMinutes,actualMinutes,periodActualMinutes:actualByJob.get(j.id)||0,remainingMinutes:remaining,plannedMinutes,plan,forecastStart:end?start:null,forecastEnd:end,unallocatedMinutes:remaining-allocations.reduce((s,a)=>s+a.minutes,0),issues,active,allocations});
  }
  for(const row of rows)if(row.active&&row.allocations.some(a=>demand.get(row.developerId+'|'+a.date)>remainingFor(row.developerId,a.date)))row.issues.push('Overlapping workload exceeds daily developer capacity');
  const dates=days(range.from,range.to),weekKeys=[...new Set(dates.map(monday))];
  const team=devs.map(d=>{
   const capacity=capacities.get(d.id),daily=dates.map(date=>({date,capacityMinutes:capacityOn(date,calendar,capacity),forecastCapacityMinutes:remainingFor(d.id,date),plannedMinutes:demand.get(d.id+'|'+date)||0,actualMinutes:actualByDay.get(d.id+'|'+date)||0,holiday:calendar.holidays.has(date)}));
   const metrics=ds=>({capacityMinutes:ds.reduce((s,x)=>s+x.capacityMinutes,0),forecastCapacityMinutes:ds.reduce((s,x)=>s+x.forecastCapacityMinutes,0),plannedMinutes:ds.reduce((s,x)=>s+x.plannedMinutes,0),actualMinutes:ds.reduce((s,x)=>s+x.actualMinutes,0),overloadedDays:ds.filter(x=>x.plannedMinutes>x.forecastCapacityMinutes).length});
   return {id:d.id,name:d.name,capacityVersion:capacity.version,...metrics(daily),daily,weeks:weekKeys.map(week=>({week,...metrics(daily.filter(x=>monday(x.date)===week))}))};
  });
  const resultRows=rows.filter(j=>j.active||j.periodActualMinutes>0).map(({allocations,...row})=>row);
  res.json({...range,today,calendarVersion:cal.version,timezone:cal.timezone,holidays:dates.filter(d=>calendar.holidays.has(d)),scope:full?'workspace':'authorized clients only',canManageCapacity:full,team,weeks:weekKeys,jobs:resultRows,totals:{capacityMinutes:team.reduce((n,d)=>n+d.capacityMinutes,0),forecastCapacityMinutes:team.reduce((n,d)=>n+d.forecastCapacityMinutes,0),plannedMinutes:team.reduce((n,d)=>n+d.plannedMinutes,0),actualMinutes:times.reduce((n,d)=>n+d.minutes,0),overloadedDays:team.reduce((n,d)=>n+d.overloadedDays,0),unallocatedMinutes:resultRows.reduce((n,j)=>n+j.unallocatedMinutes,0),atRisk:resultRows.filter(j=>j.issues.length&&j.active).length}});
 });
 r.get('/planning/developers/:uid/capacity',(req,res)=>{
  manager(req);if(!fullManager(req))forbidden('Full workspace Production Manager required.');
  if(!developers(db,req.ctx,[],true).some(d=>d.id===req.params.uid))fail(404,'resource.not_found','Developer not found.');
  const current=latestCapacity(db,t(req),req.params.uid),history=all(db,'SELECT * FROM developer_capacity_versions WHERE tenant_id=? AND user_id=? ORDER BY version DESC LIMIT 50',t(req),req.params.uid).map(decodeCapacity);
  res.json({current,history});
 });
 r.put('/planning/developers/:uid/capacity',(req,res)=>{
  manager(req);if(!fullManager(req))forbidden('Full workspace Production Manager required.');
  if(!developers(db,req.ctx,[],true).some(d=>d.id===req.params.uid))fail(404,'resource.not_found','Developer not found.');
  const b=dto(capacityInput,req.body);if(new Set(b.exceptions.map(x=>x.date)).size!==b.exceptions.length)fail(422,'planning.duplicate_exception','Only one availability override per date.');
  const result=transaction(db,()=>{const old=latestCapacity(db,t(req),req.params.uid);etag(req,old);const version=old.version+1;run(db,'INSERT INTO developer_capacity_versions VALUES(?,?,?,?,?,?,?)',t(req),req.params.uid,version,json(b.weeklyMinutes),json(b.exceptions.sort((a,b)=>a.date.localeCompare(b.date))),req.user.id,now());audit(db,req.ctx,'capacity.version','developer',req.params.uid,{version});return latestCapacity(db,t(req),req.params.uid)});res.json(result);
 });
 r.get('/jobs/:id/plan',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager']);res.json({current:latestPlan(db,t(req),j.id),history:all(db,'SELECT * FROM job_plan_versions WHERE tenant_id=? AND job_id=? ORDER BY version DESC LIMIT 50',t(req),j.id).map(decodePlan)});
 });
 r.put('/jobs/:id/plan',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager']);etag(req,j);guard(!TERMINAL.includes(j.status),'Planning is locked for completed or cancelled jobs.');
  const b=dto(planInput,req.body);if(b.startDate&&b.endDate&&(b.endDate<b.startDate||span(b.startDate,b.endDate)>MAX_DAYS))fail(422,'planning.window_invalid','Plan finish must follow start within 366 days.');
  transaction(db,()=>{const version=latestPlan(db,t(req),j.id).version+1;run(db,'INSERT INTO job_plan_versions VALUES(?,?,?,?,?,?,?,?,?)',t(req),j.id,version,b.startDate,b.endDate,b.totalMinutes,b.reason,req.user.id,now());touch(db,req.ctx,j);audit(db,req.ctx,'planning.version','job',j.id,{version,startDate:b.startDate,endDate:b.endDate,totalMinutes:b.totalMinutes,reason:b.reason})});res.json({ok:true});
 });
 return r;
}
