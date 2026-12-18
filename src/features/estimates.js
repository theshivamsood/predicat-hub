import { Router } from 'express';
import { z } from 'zod';
import { get,run,transaction } from '../db.js';
import { dto,id,now,json,audit,guard,etag,text,cents,fail } from '../shared.js';
import { jobWriteAccess } from './auth.js';
import { touch,notifyJob } from './jobs.js';
const line=z.object({description:text(300),minutes:z.number().int().min(0).max(600000),amountCents:cents});
export function estimateRoutes(db){
 const r=Router();
 r.post('/jobs/:id/estimates',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager']);etag(req,j);
  const b=dto(z.object({kind:z.enum(['estimate','supplement']).default('estimate'),lines:z.array(line).min(1).max(50)}),req.body);
  guard(b.kind==='estimate'?j.status==='Brief':!['Brief','Locked','Delivered','Closed','Cancelled'].includes(j.status),'Estimate type not allowed in this state.');
  if(b.kind==='estimate'&&j.estimate_id)guard(get(db,'SELECT state FROM estimates WHERE tenant_id=? AND id=?',req.ctx.tenant.id,j.estimate_id)?.state!=='submitted','Decide existing submitted estimate first.');
  const tid=req.ctx.tenant.id,eid=id();
  transaction(db,()=>{const rev=get(db,'SELECT coalesce(max(revision),0)+1 n FROM estimates WHERE tenant_id=? AND job_id=?',tid,j.id).n;run(db,'INSERT INTO estimates VALUES(?,?,?,?,?,?,?,?,?,?,NULL,NULL,?,NULL)',tid,eid,j.id,rev,b.kind,'draft',json(b.lines),b.lines.reduce((a,l)=>a+l.amountCents,0),b.lines.reduce((a,l)=>a+l.minutes,0),req.user.id,now());touch(db,req.ctx,j,b.kind==='estimate'?{estimate_id:eid}:{});audit(db,req.ctx,'estimate.create','job',j.id,{estimate:eid,revision:rev,kind:b.kind})});res.status(201).json({id:eid});
 });
 r.post('/jobs/:id/estimates/:eid/:action',(req,res)=>{
  const submit=req.params.action==='submit',j=jobWriteAccess(db,req.ctx,req.params.id,submit?['ProductionManager']:['OrderingCustomer']);etag(req,j);
  const t=req.ctx.tenant.id,e=get(db,'SELECT * FROM estimates WHERE tenant_id=? AND job_id=? AND id=?',t,j.id,req.params.eid);
  if(!e)fail(404,'resource.not_found','Estimate not found.');
  const b=dto(z.object({reason:text(500).optional()}),req.body??{}),act=req.params.action;
  guard(e.kind==='estimate'?j.status==='Brief'&&j.estimate_id===e.id:!['Brief','Locked','Delivered','Closed','Cancelled'].includes(j.status),'Estimate is not current or editable.');
  guard(submit?e.state==='draft':['approve','reject'].includes(act)&&e.state==='submitted','Invalid estimate transition.');
  if(!submit)guard(e.prepared_by!==req.user.id,'Separation of duties: preparer cannot decide their own estimate.');
  if(act==='reject')guard(!!b.reason,'Rejection reason required.');
  transaction(db,()=>{run(db,'UPDATE estimates SET state=?,decided_by=?,decision_reason=?,decided_at=? WHERE tenant_id=? AND id=?',submit?'submitted':act==='approve'?'approved':'rejected',submit?null:req.user.id,b.reason??null,submit?null:now(),t,e.id);touch(db,req.ctx,j);audit(db,req.ctx,'estimate.'+act,'job',j.id,{estimate:e.id,reason:b.reason??null});notifyJob(db,req.ctx,j.id,j.reference+': estimate '+act)});res.json({ok:true});
 });
 return r;
}
