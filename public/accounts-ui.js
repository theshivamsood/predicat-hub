import {state,$,$$,esc,api,safe,toast,field,selectField,opts,modal,confirmModal,table,titleBar,empty} from './common.js';
export async function absencesPage(c){
 const data=await api('/account-absences'),refresh=()=>absencesPage(c);if(!window.isRouteCurrent(c))return;
 const rows=data.absences.map(a=>[esc(a.owner_name),esc(a.substitute_name),esc(a.start_date)+' – '+esc(a.end_date),'<span class="badge '+(a.state==='active'?'green':a.state==='planned'?'blue':'neutral')+'">'+esc(a.state)+'</span>',a.owner_id===state.me.user.id&&['active','planned'].includes(a.state)?'<button class="secondary small" data-cancel-absence="'+esc(a.id)+'">Cancel</button>':'—']);
 c.innerHTML=titleBar('Planned absence','Keep your projects moving while you are away.','<button class="primary" id="newAbsence">+ Plan absence</button>')+
 '<section class="panel"><div class="section-title"><h2>Passovers & coverage</h2><span class="muted">'+esc(data.timezone)+'</span></div>'+
 '<p class="muted" style="margin-bottom:16px">Your eligible substitute temporarily receives your jobs in their personal dashboard and new in-app notifications. Your primary ownership and approval history stay intact. Coverage ends automatically at the end of the selected period.</p>'+
 (rows.length?table(['Account','Substitute','Dates (inclusive)','Status','Action'],rows):empty('No absences or coverage assignments.'))+'</section>';
 $('#newAbsence').onclick=()=>{if(!data.candidates.length)return toast('No eligible colleague is available in your account organization.',true);
  modal('Plan absence',selectField('Substitute','substituteId',opts(data.candidates),'','required')+field('First day','startDate','date',data.today,'min="'+esc(data.today)+'" required')+field('Last day','endDate','date',data.today,'min="'+esc(data.today)+'" required')+'<div class="wide muted">Maximum 90 calendar days. Coverage applies only to jobs both accounts are authorized to access.</div>',async f=>{await api('/account-absences',{method:'POST',body:f});toast('Absence planned');await refresh()},'Save absence');
 };
 $$('[data-cancel-absence]').forEach(b=>b.onclick=()=>confirmModal('Cancel absence','End this coverage assignment? The original job ownership is unchanged.',async()=>{await api('/account-absences/'+b.dataset.cancelAbsence,{method:'DELETE'});toast('Coverage cancelled');await refresh()}));
}
