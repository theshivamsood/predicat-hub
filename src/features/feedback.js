import { Router } from 'express';
import { z } from 'zod';
import { all,get,run,transaction } from '../db.js';
import { audit,dto,etag,fail,forbidden,guard,id,now,text,uuid } from '../shared.js';
import { canVersion,isStudio,jobWriteAccess } from './auth.js';
import { notifyJob,touch,visibleComments } from './jobs.js';
import { simulationTimestamp } from './preview-clock.js';
const classification=z.enum(['ProductionDefect','CustomerChange','ScopeExtension','NewCreativeDirection']);
export function feedbackRoutes(db){
 const r=Router(),t=req=>req.ctx.tenant.id;
 r.post('/jobs/:id/comments',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id);etag(req,j);
  const b=dto(z.object({versionId:uuid,lang:text(35),format:text(10),body:text(8000),audience:z.enum(['studio','ordering','all']),x:z.number().min(0).max(1).nullish(),y:z.number().min(0).max(1).nullish(),simulatedAt:z.string().nullish()}).strict(),req.body);
  if((b.x==null)!==(b.y==null))fail(422,'comment.anchor_invalid','Provide both anchor coordinates or neither.');
  if(b.simulatedAt!=null&&!simulationTimestamp(b.simulatedAt))fail(422,'comment.simulation_invalid','Invalid UTC simulation timestamp.');
  guard(!['Locked','Delivered','Closed','Cancelled'].includes(j.status),'Feedback is not editable on a locked or closed job.');
  const v=get(db,'SELECT * FROM creative_versions WHERE tenant_id=? AND job_id=? AND id=?',t(req),j.id,b.versionId);
  if(!v||!canVersion(db,req.ctx,j,v.id))fail(404,'resource.not_found','Version not found.');
  guard(!!get(db,'SELECT 1 FROM artifacts WHERE tenant_id=? AND version_id=? AND lang=? AND format=?',t(req),v.id,b.lang,b.format),'Creative pair not found.');
  if(b.simulatedAt!=null&&!get(db,"SELECT 1 FROM artifacts WHERE tenant_id=? AND version_id=? AND lang=? AND format=? AND filename='index.html'",t(req),v.id,b.lang,b.format))fail(422,'comment.simulation_invalid','Only HTML creative pairs can carry simulated time context.');
  const role=isStudio(j)?'studio':j.roles.includes('OrderingCustomer')?'ordering':'customer';
  if(role==='customer'&&b.audience!=='all'||role==='ordering'&&b.audience==='studio')forbidden('Invalid comment visibility.');
  guard(role==='studio'||v.id===(j.status==='FinalApproval'?j.candidate_id:j.master_id),'Feedback must target the current shared version.');
  const cid=id(),moderation=role==='customer'&&j.workflow==='ThreeParty'?'pending':'not_required';
  transaction(db,()=>{run(db,'INSERT INTO comments(tenant_id,id,job_id,version_id,author_id,author_role,lang,format,body,x,y,audience,moderation,state,classification,round_id,created_at,updated_at,simulated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',t(req),cid,j.id,v.id,req.user.id,role,b.lang,b.format,b.body,b.x??null,b.y??null,b.audience,moderation,'open',null,null,now(),now(),b.simulatedAt??null);touch(db,req.ctx,j);audit(db,req.ctx,'comment.create','job',j.id,{comment:cid,moderation,simulatedAt:b.simulatedAt??null});notifyJob(db,req.ctx,j.id,j.reference+': new feedback',b.audience,{versionId:b.versionId,kind:'feedback'})});res.status(201).json({id:cid});
 });
 r.post('/jobs/:id/comments/:cid/moderate',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['OrderingCustomer']);etag(req,j);
  const b=dto(z.object({decision:z.enum(['accepted','rejected']),reason:text(500)}),req.body);
  guard(j.workflow==='ThreeParty'&&['EndClientApproval','FinalApproval'].includes(j.status),'Moderation unavailable at this stage.');
  const c=visibleComments(db,req.ctx,j).find(c=>c.id===req.params.cid);if(!c)fail(404,'resource.not_found','Comment not found.');
  guard(c.moderation==='pending'&&c.state==='open','Only pending feedback can be moderated.');
  transaction(db,()=>{run(db,'UPDATE comments SET moderation=?,updated_at=? WHERE tenant_id=? AND id=?',b.decision,now(),t(req),c.id);touch(db,req.ctx,j);audit(db,req.ctx,'comment.moderate','job',j.id,{comment:c.id,...b})});res.json({ok:true});
 });
 r.post('/jobs/:id/feedback/dispatch',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['OrderingCustomer']);etag(req,j);
  const b=dto(z.object({commentIds:z.array(uuid).min(1).max(100),classification,reason:text(500),supplementId:uuid.optional(),masterChanged:z.boolean().default(true)}),req.body);
  guard(['CustomerApproval','EndClientApproval','FinalApproval'].includes(j.status),'Feedback dispatch not available in this state.');
  const current=j.status==='FinalApproval'?j.candidate_id:j.master_id,rows=visibleComments(db,req.ctx,j).filter(c=>c.version_id===current);
  const chosen=rows.filter(c=>b.commentIds.includes(c.id));guard(chosen.length===b.commentIds.length&&chosen.every(c=>c.state==='open'&&['accepted','not_required'].includes(c.moderation)&&c.author_role!=='studio'),'Selected feedback cannot be dispatched.');
  guard(!rows.some(c=>c.moderation==='pending'),'Moderate all pending feedback first.');
  const consumes=b.classification!=='ProductionDefect';
  let supp=null;
  if(consumes&&j.rounds_used>=j.revision_limit&&j.supplement_required){
   supp=b.supplementId&&get(db,"SELECT * FROM estimates WHERE tenant_id=? AND job_id=? AND id=? AND kind='supplement' AND state='approved'",t(req),j.id,b.supplementId);
   guard(!!supp&&!get(db,'SELECT 1 FROM rounds WHERE tenant_id=? AND supplement_id=?',t(req),supp.id),'Approved, unused supplement required.');
  }
  transaction(db,()=>{const rid=id(),n=get(db,'SELECT coalesce(max(number),0)+1 n FROM rounds WHERE tenant_id=? AND job_id=?',t(req),j.id).n;run(db,'INSERT INTO rounds VALUES(?,?,?,?,?,?,?,?,?)',t(req),rid,j.id,n,b.classification,+consumes,supp?.id??null,req.user.id,now());
   for(const c of chosen)run(db,"UPDATE comments SET state='dispatched',classification=?,round_id=?,updated_at=? WHERE tenant_id=? AND id=?",b.classification,rid,now(),t(req),c.id);
   const variantOnly=j.status==='FinalApproval'&&!b.masterChanged;
   touch(db,req.ctx,j,{status:variantOnly?'AccTest':'InProgress',rounds_used:j.rounds_used+(consumes?1:0),candidate_id:null,...(!variantOnly?{master_id:null,approved_master_id:null}:{})});audit(db,req.ctx,'feedback.dispatch','job',j.id,{round:rid,...b});notifyJob(db,req.ctx,j.id,j.reference+': corrections dispatched')});res.json({ok:true});
 });
 r.post('/jobs/:id/comments/:cid/resolve',(req,res)=>{
  const j=jobWriteAccess(db,req.ctx,req.params.id,['ProductionManager','Developer']);etag(req,j);const c=visibleComments(db,req.ctx,j).find(c=>c.id===req.params.cid);if(!c)fail(404,'resource.not_found','Comment not found.');
  guard(c.state==='dispatched'||c.author_role==='studio'&&c.state==='open','Studio can resolve only dispatched feedback or internal notes.');
  guard(['InProgress','AccTest'].includes(j.status),'Not in correction stage.');
  transaction(db,()=>{run(db,"UPDATE comments SET state='resolved',updated_at=? WHERE tenant_id=? AND id=?",now(),t(req),c.id);touch(db,req.ctx,j);audit(db,req.ctx,'comment.resolve','job',j.id,{comment:c.id})});res.json({ok:true});
 });
 return r;
}
