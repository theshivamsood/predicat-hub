export const state={me:null,tenant:null,workspace:null,page:'home',view:'list',filters:{},scope:'filtered',dashboard:null,job:null,jobTab:'overview',calendarDate:new Date(),collapsed:new Set(),config:null};
export const $=(selector,root=document)=>root.querySelector(selector);
export const $$=(selector,root=document)=>[...root.querySelectorAll(selector)];
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmtDate=d=>d?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(d)):'Not scheduled';
export const money=c=>new Intl.NumberFormat('en-BE',{style:'currency',currency:'EUR'}).format((Number(c)||0)/100);
export const hours=m=>Number(m||0)/60;
export const initials=s=>String(s||'?').split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase();
export const roleLabel=r=>({ProductionManager:'Production Manager',Developer:'Creative Developer',OrderingCustomer:'Agency Account Manager / Direct Client',EndCustomerReviewer:'Advertiser / End Client',TenantAdmin:'Workspace Administrator',PlatformOwner:'SaaS Administrator'})[r]||r;
export const roleOptions=roles=>roles.map(r=>({value:r,label:roleLabel(r)}));
export const isRole=(...roles)=>state.workspace?.roles.some(r=>roles.includes(r));
export const studio=()=>isRole('ProductionManager','Developer');
export async function api(path,{method='GET',body,version,owner=false,raw=false}={}){
 const epoch=state.navigationEpoch;const headers={};if(state.me?.csrf)headers['X-CSRF-Token']=state.me.csrf;
 if(state.tenant&&!owner)headers['X-Tenant-ID']=state.tenant;
 if(version!==undefined)headers['If-Match']='"'+version+'"';
 if(body!==undefined&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}
 const r=await fetch('/api/v1'+path,{method,headers,body,credentials:'same-origin'});
 // A mutation may already have committed; do not apply its old UI continuation after navigating away.
 if(method!=='GET'&&epoch!==state.navigationEpoch)throw Object.assign(new Error('Navigation changed.'),{code:'navigation.cancelled'});
 if(!r.ok){let e;try{e=await r.json()}catch{e={detail:r.status===429?'Too many requests. Wait before trying again.':'Request failed (HTTP '+r.status+').'}}throw Object.assign(new Error(e.detail||e.title||'Request failed.'),{status:r.status,code:e.code})}
 return raw?r:r.status===204?null:r.json();
}
export async function download(path,filename,opts={}){const r=await api(path,{...opts,raw:true});const blob=await r.blob();const a=document.createElement('a');a.href=URL.createObjectURL(blob);const name=r.headers.get('content-disposition')?.match(/filename=(?:"([^"]+)"|([^;\s]+))/i);a.download=filename||name?.[1]||name?.[2]||'download.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
let toastTimer;
export function toast(message,error=false){const el=$('#toast');el.className='toast'+(error?' error':'');el.textContent=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.textContent=''},4000)}
export const safe=fn=>async(...args)=>{try{return await fn(...args)}catch(e){if(e.code==='navigation.cancelled')return;toast(e.message,true);if(e.status===401)location.reload()}};
export function statusBadge(s){const labels={Brief:'Brief',InProgress:'In progress',Preview:'Preview',CustomerApproval:'Ordering review',EndClientApproval:'Client review',AccTest:'ACC testing',FinalApproval:'Final approval',Locked:'Locked',Delivered:'Delivered',Closed:'Closed',Cancelled:'Cancelled'}; const colors={Brief:'neutral',InProgress:'blue',Preview:'purple',CustomerApproval:'orange',EndClientApproval:'orange',AccTest:'purple',FinalApproval:'orange',Locked:'green',Delivered:'green',Closed:'neutral',Cancelled:'red'};return '<span class="badge '+(colors[s]||'neutral')+'">'+esc(labels[s]||s)+'</span>'}
export const stage=s=>({Brief:'In progress',InProgress:'In progress',Preview:'Preview tool',CustomerApproval:'Preview tool',EndClientApproval:'Preview tool',AccTest:'ACC testing',FinalApproval:'ACC testing',Locked:'Package delivery',Delivered:'Delivered',Closed:'Delivered',Cancelled:'Delivered'}[s]||s);
export function deadline(d){if(!d)return '<span class="muted">No date</span>';let diff=Math.round((new Date(d+'T00:00:00')-new Date(new Date().toDateString()))/86400000);return '<span class="'+(diff<0?'late':diff<=7?'soon':'')+'">'+esc(fmtDate(d))+'</span><div class="meta">'+(diff<0?Math.abs(diff)+'d late':diff===0?'Today':'in '+diff+'d')+'</div>'}
export const actionLabels={start:'Start production',publishMaster:'Publish master',shareOrdering:'Share with ordering customer',agencyApprove:'Approve agency review',shareCustomer:'Share with end customer',approveMaster:'Approve master',submitFinal:'Submit final candidate',approveAcc:'Approve ACC & lock',rejectAcc:'Reject ACC',deliver:'Deliver package',close:'Close job',reopen:'Reopen for correction',cancel:'Cancel job'};
export const actionHint=j=>j.nextAction||j.allowedActions?.filter(a=>!['cancel','reopen','close','rejectAcc'].includes(a)).map(a=>actionLabels[a]).find(Boolean)||({Brief:'Estimate required',InProgress:'In production',Preview:'Ready to share',CustomerApproval:'To review',EndClientApproval:'To review',AccTest:'Localization / ACC',FinalApproval:'To approve',Locked:'To deliver',Delivered:'Approved',Closed:'Done',Cancelled:'Cancelled'}[j.status]||'');
export const empty=msg=>'<div class="empty">'+esc(msg)+'</div>';
export function field(label,name,type='text',value='',attrs=''){return '<div class="field"><label for="f-'+esc(name)+'">'+esc(label)+'</label><input id="f-'+esc(name)+'" name="'+esc(name)+'" type="'+type+'" value="'+esc(value??'')+'" '+attrs+'></div>'}
export function selectField(label,name,options,value='',attrs=''){return '<div class="field"><label for="f-'+esc(name)+'">'+esc(label)+'</label><select id="f-'+esc(name)+'" name="'+esc(name)+'" '+attrs+'>'+options.map(o=>'<option value="'+esc(o.value)+'" '+(String(o.value)===String(value)?'selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select></div>'}
export function area(label,name,value='',attrs=''){return '<div class="field wide"><label for="f-'+esc(name)+'">'+esc(label)+'</label><textarea id="f-'+esc(name)+'" name="'+esc(name)+'" '+attrs+'>'+esc(value)+'</textarea></div>'}
export function opts(arr,label='name'){return arr.map(a=>({value:a.id,label:a[label]}))}
export const optionValues=values=>values.map(v=>({value:v,label:v}));
export function formObject(form){return Object.fromEntries(new FormData(form))}
export function modal(title,body,handler,button='Save'){
 const dialog=$('#modal');$('#modalBody').innerHTML='<div class="modal-content"><div class="modal-head"><h2>'+esc(title)+'</h2><button class="ghost" id="closeModal" type="button" aria-label="Close dialog">×</button></div><form id="dialogForm"><div class="form-grid">'+body+'</div><div class="form-error" id="dialogError" role="alert"></div><div class="form-actions"><button type="button" class="secondary" id="cancelModal">Cancel</button><button type="submit" class="primary">'+esc(button)+'</button></div></form></div>';
 if(!dialog.open)dialog.showModal();$('#closeModal').onclick=$('#cancelModal').onclick=()=>dialog.close();
 $('#dialogForm').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,button=e.submitter;button.disabled=true;$('#dialogError').textContent='';try{await handler(formObject(form),form);if(form.isConnected&&dialog.open)dialog.close()}catch(err){if(form.isConnected&&dialog.open&&err.code!=='navigation.cancelled')$('#dialogError').textContent=err.message}finally{button.disabled=false}};
 return $('#dialogForm');
}
export function confirmModal(title,message,handler){modal(title,'<div class="wide preline">'+esc(message)+'</div>',handler,'Confirm')}
export function table(headers,rows){return '<div class="table-wrap"><table class="table"><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'}
export const titleBar=(title,desc,buttons='')=>'<div class="header"><div><h1>'+esc(title)+'</h1><p>'+esc(desc)+'</p></div><div class="actions">'+buttons+'</div></div>';
export const assetURL=(path)=>'/api/v1/t/'+encodeURIComponent(state.tenant)+path;

export function defaultFilters(){return state.workspace?.roles.includes('OrderingCustomer')&&!state.workspace.roles.some(r=>['ProductionManager','Developer'].includes(r))?{ownership:'mine'}:{}}
const filtersKey=()=> 'hub.filters.'+state.me?.user.id+'.'+state.tenant;
export function readFilters(){try{return JSON.parse(localStorage.getItem(filtersKey()))||defaultFilters()}catch{return defaultFilters()}}
export function saveFilters(){if(state.tenant&&state.me?.user.id)localStorage.setItem(filtersKey(),JSON.stringify(state.filters))}
