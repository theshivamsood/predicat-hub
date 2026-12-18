// Explanatory only: actual permissions and transition guards remain in jobs/actions.
// Never disclose private creative presence or QA details to a non-studio viewer.
export function workflowGuide(j,d,estimateState,hasDispatch=false){
 const three=j.workflow==='ThreeParty',steps=['Brief & estimate','Master production',...(three?['Agency review']:[]),'Master approval','Localization & ACC','Final approval','Delivery','Closed'];
 const index={Brief:0,InProgress:1,Preview:1,CustomerApproval:2,EndClientApproval:3,AccTest:three?4:3,FinalApproval:three?5:4,Locked:three?6:5,Delivered:three?6:5,Closed:three?7:6,Cancelled:0}[j.status]??0;
 const write=d.writeRoles||[],studio=write.some(r=>['ProductionManager','Developer'].includes(r)),manager=write.includes('ProductionManager'),ordering=write.includes('OrderingCustomer'),end=write.includes('EndCustomerReviewer');
 const permitted=p=>!!d.permissionRoles?.[p]?.length;
 const has=action=>d.allowedActions.includes(action),version=id=>d.versions.find(v=>v.id===id);
 const make=(actor,title,description,cta=null,available=false)=>({steps,index,cancelled:j.status==='Cancelled',actor,title,description,cta:available?cta:null,waiting:!!actor&&!available});
 const pm='Production Manager',dev='Production Studio',acct='Agency Account Manager / Direct Client',advertiser='Advertiser / End Client';
 const action=(name,label,actor,description)=>make(actor,label,description,'action:'+name,has(name));
 const pending=d.comments.some(c=>c.version_id===d.reviewTargetVersionId&&(c.moderation==='pending'||c.moderation!=='rejected'&&c.state!=='resolved'&&c.author_role!=='studio'));
 switch(j.status){
  case 'Brief':
   if(estimateState==='submitted')return make(acct,'Approve the estimate','Production cannot begin until the current estimate is approved.','estimate:approve',ordering&&permitted('estimates.approve'));
   if(estimateState!=='approved')return make(pm,estimateState==='draft'?'Submit the estimate':'Prepare an estimate','Estimate the creative workload and submit it for commercial approval.',estimateState==='draft'?'estimate:submit':'estimate:new',manager&&permitted('estimates.prepare'));
   if(!j.developer_id)return make(pm,'Assign a creative developer','The estimate is approved. Assign an eligible developer to enable production.','assign',manager&&permitted('jobs.assign'));
   return action('start','Start production',pm,'The estimate is approved and a developer is assigned. Start production to enable creative uploads.');
  case 'InProgress':{
   if(!studio)return make(dev,'Produce the master creative','The production team is preparing the master version. You will be able to review it after sharing.');
   const v=version(j.master_id);
   if(!v)return make(dev,'Upload your first master','Upload one package for every required format in the master language. A preview is shown immediately.','upload',permitted('creatives.upload'));
   if(!v.passed)return make(dev,'Correct the master QA errors','Open the preview to see failed checks, then upload a corrected master.','preview',true);
   if(v.runtime?.ready===false)return make(dev,'Complete browser QA','Open the preview and run all required live browser checks, or correct failed runs.','preview',true);
   if(hasDispatch)return make(dev,'Resolve dispatched feedback','Resolve all assigned correction tasks before publishing the master.','feedback',true);
   return action('publishMaster','Publish master',dev,'Master QA passed. Publish the exact version before sharing with the customer.');
  }
  case 'Preview':return action('shareOrdering','Share with ordering customer',dev,'The published master can now be sent to the ordering account for review.');
  case 'CustomerApproval':
   if(pending)return make(acct,'Process outstanding feedback','Resolve or dispatch open feedback before approving the master.','feedback',ordering&&permitted('creatives.review'));
   if(three){
    const approved=d.approvals.some(a=>a.kind==='agency'&&a.version_id===j.master_id);
    return approved?action('shareCustomer','Share with end customer',acct,'Agency approval is recorded. Share the master with the advertiser.'):action('agencyApprove','Approve agency review',acct,'Review the shared master, then approve or provide feedback.');
   }
   return action('approveMaster','Approve master',acct,'Review the shared master and approve it before localization.');
  case 'EndClientApproval':
   if(pending)return make(acct,'Process outstanding feedback','The ordering account must process open feedback before approval can proceed.','feedback',ordering&&permitted('creatives.review'));
   return action('approveMaster','Approve master',advertiser,'Review and approve the shared master before the production studio creates localized variants.');
  case 'AccTest':{
   if(!studio)return make(dev,'Prepare the localized candidate','The studio is preparing required languages, formats and acceptance tests.');
   const v=version(j.candidate_id);
   if(!v)return make(dev,'Upload localized candidate',d.languages.length===1?'There is only one language. Create the candidate from the unchanged approved master.':'Upload every non-master language and format. The approved master is copied unchanged.','upload',permitted('creatives.upload'));
   if(!v.passed)return make(dev,'Correct candidate QA errors','Open the candidate preview and correct failed QA checks.','preview',true);
   if(v.runtime?.ready===false)return make(dev,'Complete browser QA','Run every required live browser check on the candidate.','preview',true);
   if(hasDispatch)return make(dev,'Resolve dispatched feedback','Resolve correction tasks before final submission.','feedback',true);
   if(!d.accMatrix?.ready)return make(dev,'Record all ACC results','Every required target, language and format needs a passing test result.','delivery',true);
   if(d.deliveryReadiness?.ready===false)return make(dev,'Complete delivery preparation','Review the missing or invalid package requirements in ACC & delivery.','delivery',true);
   return action('submitFinal','Submit final candidate',dev,'The QA, ACC and delivery checks are ready. Submit for final approval.');
  }
  case 'FinalApproval':
   if(pending)return make(acct,'Process outstanding feedback','Resolve or dispatch outstanding feedback before final approval.','feedback',ordering&&permitted('creatives.review'));
   return action('approveAcc','Approve ACC & lock',three?advertiser:acct,'Review the exact final candidate in live mode and approve it. Approval locks the release.');
  case 'Locked':return action('deliver','Deliver package',pm,'The approved release is locked. Download the target ZIPs in ACC & delivery and deliver the package.');
  case 'Delivered':return action('close','Close job',pm,'The release has been delivered. Close the job when production is complete.');
  case 'Closed':return make(null,'Job completed','The approved release and its history remain available.');
  case 'Cancelled':return make(null,'Job cancelled','Production has stopped.');
  default:return make(null,'Review job','Consult the current status.');
 }
}
