import {Router} from 'express';
import {z} from 'zod';
import {all} from '../db.js';
import {dto,now,parse,uuid} from '../shared.js';
import {canClient,needRole} from './auth.js';
import {currentCalendar,localDate} from './scheduling.js';
import {sendJobExport} from './job-export.js';

const terminal=new Set(['Locked','Delivered','Closed','Cancelled']);
const statuses=['Brief','InProgress','Preview','CustomerApproval','EndClientApproval','AccTest','FinalApproval','Locked','Delivered','Closed','Cancelled'];
const querySchema=z.object({client:uuid.optional(),campaign:uuid.optional(),status:z.enum(statuses).optional(),group:z.enum(['job','client','campaign']).default('job'),format:z.enum(['csv','xlsx']).optional()});
const minor=(minutes,rate)=>Math.round(minutes*rate/60);
const sum=(rows,k)=>rows.reduce((n,r)=>n+(r[k]??0),0);
const percent=(amount,value)=>amount===null||value<=0?null:Math.round(amount*1000/value)/10;
const addMap=(m,key,row)=>{if(!m.has(key))m.set(key,[]);m.get(key).push(row)};

// All figures are lifetime-to-date per job. Approved scope is not recognized or collected revenue.
export function calculateProfitability(j,estimates,times,plan,rate,invoices){
 const approved=estimates.length>0,approvedMinutes=approved?sum(estimates,'minutes'):null,approvedCents=sum(estimates,'total_cents');
 const actualMinutes=sum(times,'minutes'),billableMinutes=sum(times.filter(e=>e.billable),'minutes');
 const actualCostCents=times.reduce((n,e)=>n+minor(e.minutes,e.cost_cents),0);
 const loggedBillableCents=times.reduce((n,e)=>n+(e.billable?minor(e.minutes,e.rate_cents):0),0);
 const budget=plan?.total_minutes??approvedMinutes,complete=terminal.has(j.status);
 const remainingMinutes=complete?0:budget===null?null:Math.max(0,budget-actualMinutes);
 const remainingCostCents=remainingMinutes===0?0:remainingMinutes===null||!rate?null:minor(remainingMinutes,rate.cost_cents);
 const forecastCostCents=remainingCostCents===null?null:actualCostCents+remainingCostCents;
 const missingActuals=complete&&j.status!=='Cancelled'&&approvedMinutes>0&&actualMinutes===0;
 const forecastContributionCents=approved&&j.status!=='Cancelled'&&!missingActuals&&forecastCostCents!==null?approvedCents-forecastCostCents:null;
 const invoiceDraftCents=sum(invoices.filter(i=>i.state==='draft'),'totalCents');
 const invoicedCents=sum(invoices.filter(i=>i.state==='approved'||i.state==='closed'),'totalCents');
 const flags=[];
 if(!approved)flags.push('No approved estimate');
 if(missingActuals)flags.push('Completed but no time logged');
 if(j.status==='Cancelled')flags.push('Cancelled — commercial outcome unresolved');
 if(remainingMinutes===null)flags.push('No effort forecast');
 if(remainingMinutes>0&&!rate)flags.push('No eligible developer cost rate');
 if(approvedMinutes!==null&&actualMinutes>approvedMinutes)flags.push('Over estimated hours');
 if(!complete&&budget!==null&&actualMinutes>=budget)flags.push('No remaining planned hours — verify forecast');
 if(forecastContributionCents!==null&&forecastContributionCents<0)flags.push('Negative forecast contribution');
 return {id:j.id,reference:j.reference,title:j.title,clientId:j.client_id,client:j.client_name,campaignId:j.campaign_id,campaign:j.campaign_name,status:j.status,developer:j.developer_name??null,
  approved,approvedMinutes,approvedCents,actualMinutes,billableMinutes,nonBillableMinutes:actualMinutes-billableMinutes,varianceMinutes:approvedMinutes===null?null:actualMinutes-approvedMinutes,
  actualCostCents,loggedBillableCents,invoiceDraftCents,invoicedCents,invoiceContributionCents:invoicedCents-actualCostCents,
  remainingMinutes,forecastCostCents,forecastContributionCents,forecastMarginPercent:percent(forecastContributionCents,approvedCents),
  forecastBasis:complete?'Completed / cancelled':plan?.total_minutes!=null?'Planning override':approved?'Approved estimate':'No budget',
  flags};
}
export function summarizeProfitability(rows){
 const approvedCents=sum(rows,'approvedCents'),forecastMissing=rows.filter(r=>r.forecastContributionCents===null).length;
 const forecastContributionCents=rows.length&&forecastMissing===0?sum(rows,'forecastContributionCents'):null;
 return {jobs:rows.length,approvedCents,approvedMinutes:sum(rows,'approvedMinutes'),actualMinutes:sum(rows,'actualMinutes'),billableMinutes:sum(rows,'billableMinutes'),nonBillableMinutes:sum(rows,'nonBillableMinutes'),actualCostCents:sum(rows,'actualCostCents'),loggedBillableCents:sum(rows,'loggedBillableCents'),invoiceDraftCents:sum(rows,'invoiceDraftCents'),invoicedCents:sum(rows,'invoicedCents'),invoiceContributionCents:sum(rows,'invoiceContributionCents'),remainingMinutes:rows.some(r=>r.remainingMinutes===null)?null:sum(rows,'remainingMinutes'),forecastCostCents:rows.some(r=>r.forecastCostCents===null)?null:sum(rows,'forecastCostCents'),forecastContributionCents,forecastMarginPercent:percent(forecastContributionCents,approvedCents),forecastMissing,forecastableContributionCents:forecastMissing===rows.length?null:sum(rows,'forecastContributionCents'),unapproved:rows.filter(r=>!r.approved).length,atRisk:rows.filter(r=>r.flags.length).length};
}
function load(db,req,query){
 needRole(req.ctx,['ProductionManager'],'Basic');const tid=req.ctx.tenant.id,today=localDate(currentCalendar(db,tid).timezone);
 const clients=all(db,'SELECT id,name FROM clients WHERE tenant_id=? ORDER BY name,id',tid).filter(c=>canClient(req.ctx,c,['ProductionManager'])),clientIds=new Set(clients.map(c=>c.id));
 const campaigns=all(db,'SELECT id,client_id,name FROM campaigns WHERE tenant_id=? ORDER BY name,id',tid).filter(c=>clientIds.has(c.client_id));
 const jobs=all(db,`SELECT j.*,c.name client_name,p.name campaign_name,u.name developer_name FROM jobs j JOIN clients c ON c.tenant_id=j.tenant_id AND c.id=j.client_id JOIN campaigns p ON p.tenant_id=j.tenant_id AND p.id=j.campaign_id LEFT JOIN users u ON u.id=j.developer_id WHERE j.tenant_id=? ORDER BY c.name,p.name,j.reference`,tid).filter(j=>clientIds.has(j.client_id)&&(!query.client||j.client_id===query.client)&&(!query.campaign||j.campaign_id===query.campaign)&&(!query.status||j.status===query.status));
 const jobIds=new Set(jobs.map(j=>j.id)),est=new Map(),times=new Map(),plans=new Map(),bills=new Map(),rates=new Map(),grants=new Map();
 for(const e of all(db,`SELECT e.job_id,e.minutes,e.total_cents FROM estimates e JOIN jobs j ON j.tenant_id=e.tenant_id AND j.id=e.job_id WHERE e.tenant_id=? AND e.state='approved' AND (e.kind='supplement' OR e.id=j.estimate_id)`,tid))if(jobIds.has(e.job_id))addMap(est,e.job_id,e);
 for(const e of all(db,'SELECT job_id,minutes,cost_cents,rate_cents,billable FROM time_entries WHERE tenant_id=?',tid))if(jobIds.has(e.job_id))addMap(times,e.job_id,e);
 for(const e of all(db,'SELECT job_id,total_minutes FROM job_plan_versions WHERE tenant_id=? ORDER BY version DESC',tid))if(jobIds.has(e.job_id)&&!plans.has(e.job_id))plans.set(e.job_id,e);
 for(const r of all(db,'SELECT user_id,cost_cents FROM rate_cards WHERE tenant_id=? AND effective_on<=? ORDER BY effective_on DESC',tid,today))if(!rates.has(r.user_id))rates.set(r.user_id,r);
 for(const g of all(db,`SELECT g.user_id,g.client_id FROM grants g JOIN tenant_users tu ON tu.tenant_id=g.tenant_id AND tu.user_id=g.user_id JOIN users u ON u.id=g.user_id WHERE g.tenant_id=? AND g.role='Developer' AND tu.active=1 AND tu.license!='Free' AND u.active=1 AND (g.valid_until IS NULL OR g.valid_until>?)`,tid,now()))addMap(grants,g.user_id,g);
 for(const i of all(db,'SELECT client_id,state,lines FROM production_invoices WHERE tenant_id=?',tid))if(clientIds.has(i.client_id))for(const l of parse(i.lines))if(jobIds.has(l.jobId))addMap(bills,l.jobId,{state:i.state,totalCents:l.totalCents});
 const rows=jobs.map(j=>calculateProfitability(j,est.get(j.id)||[],times.get(j.id)||[],plans.get(j.id),(grants.get(j.developer_id)||[]).some(g=>!g.client_id||g.client_id===j.client_id)?rates.get(j.developer_id):null,bills.get(j.id)||[]));
 const grouped=new Map();
 if(query.group!=='job')for(const row of rows)addMap(grouped,query.group==='client'?row.clientId:row.campaignId,row);
 const groups=[...grouped].map(([id,rr])=>({id,label:query.group==='client'?rr[0].client:rr[0].client+' · '+rr[0].campaign,...summarizeProfitability(rr)}));
 return {asOf:today,currency:'EUR',scope:req.ctx.grants.some(g=>g.role==='ProductionManager'&&!g.client_id)?'Workspace':'Authorized clients only',clients,campaigns,rows,groups,totals:summarizeProfitability(rows)};
}
const eur=x=>x===null?null:x/100;
function exportRows(data){
 return [['Job','Title','Client','Campaign','Status','Approved estimate minutes','Actual minutes','Billable minutes','Non-billable minutes','Actual minus approved minutes','Approved value EUR (not revenue)','Logged billable EUR (uncapped)','Actual labor cost EUR','Draft invoice EUR','Approved/closed invoice EUR (not payments)','Invoice value less labor cost EUR','Remaining minutes','Forecast labor cost EUR','Forecast contribution EUR vs approved value','Forecast margin %','Forecast basis','Issues'],...data.rows.map(r=>[r.reference,r.title,r.client,r.campaign,r.status,r.approvedMinutes,r.actualMinutes,r.billableMinutes,r.nonBillableMinutes,r.varianceMinutes,eur(r.approvedCents),eur(r.loggedBillableCents),eur(r.actualCostCents),eur(r.invoiceDraftCents),eur(r.invoicedCents),eur(r.invoiceContributionCents),r.remainingMinutes,eur(r.forecastCostCents),eur(r.forecastContributionCents),r.forecastMarginPercent,r.forecastBasis,r.flags.join('; ')])];
}
export function profitabilityRoutes(db){
 const r=Router();
 r.get('/reports/profitability',(req,res)=>{const q=dto(querySchema,req.query);res.json(load(db,req,q))});
 r.get('/reports/profitability/export',(req,res)=>{const q=dto(querySchema,req.query);sendJobExport(res,exportRows(load(db,req,q)),q.format||'csv','profitability','Profitability')});
 return r;
}
