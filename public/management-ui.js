import {state,$,$$,esc,api,safe,toast,empty,field,selectField,opts,optionValues,modal,confirmModal,table,titleBar,roleLabel,roleOptions} from './common.js';
const button=(id,label,cls='primary')=>'<button id="'+id+'" class="'+cls+' small">'+esc(label)+'</button>';
const can=p=>state.workspace?.permissions?.includes(p);
const statuses=s=>'<span class="badge '+(s==='Joined'||s==='Active'?'green':s==='Awaiting access'||s==='pending'?'orange':'neutral')+'">'+esc(s)+'</span>';
const typeLabel={studio:'Production studio',ordering:'Ordering organization / agency',customer:'Advertiser / end client'};
const config={
 organizations:{title:'Organizations',singular:'organization',desc:'Companies participating in this workspace.'},
 clients:{title:'Clients',singular:'client',desc:'Customer accounts and their ordering / advertiser relationships.'},
 products:{title:'Products',singular:'product',desc:'Products and brands within client accounts.'},
 campaigns:{title:'Campaigns',singular:'campaign',desc:'Campaigns that group production jobs.'}
};
export async function catalogPage(c,kind){
 const [orgs,clients,products,campaigns]=await Promise.all(['organizations','clients','products','campaigns'].map(p=>api('/'+p)));
 if(!window.isRouteCurrent(c))return;
 const {title,singular,desc}=config[kind],rows={organizations:orgs,clients,products,campaigns}[kind],name=(a,id)=>esc(a.find(x=>x.id===id)?.name||'—'),refresh=()=>catalogPage(c,kind);
 const columns={organizations:['Name','Type'],clients:['Name','Ordering organization','Advertiser'],products:['Name','Client'],campaigns:['Name','Client','Product']};
 const values=x=>kind==='organizations'?[esc(x.name),esc(typeLabel[x.type])]:kind==='clients'?[esc(x.name),name(orgs,x.ordering_org),x.end_org?name(orgs,x.end_org):'Direct']:kind==='products'?[esc(x.name),name(clients,x.client_id)]:[esc(x.name),name(clients,x.client_id),name(products,x.product_id)];
 const actions=x=>'<div class="actions">'+(x.canEdit?'<button class="secondary small" data-edit="'+esc(x.id)+'">Edit</button>':'')+(x.canDelete?'<button class="danger small" data-delete="'+esc(x.id)+'">Delete</button>':x.canEdit?'<button class="secondary small" disabled title="Linked records or protected organization prevent deletion">Delete</button>':'')+'</div>';
 c.innerHTML=titleBar(title,desc,can(kind+'.manage')?button('addRecord','+ Add '+singular):'')+'<section class="panel"><div class="section-title"><h2>'+esc(title)+'</h2><input id="catalogSearch" placeholder="Search '+esc(title.toLowerCase())+'" aria-label="Search '+esc(title.toLowerCase())+'"></div><div id="catalogRows"></div></section>';
 const draw=()=>{
  const q=$('#catalogSearch').value.toLowerCase(),visible=rows.filter(x=>x.name.toLowerCase().includes(q));
  $('#catalogRows').innerHTML=visible.length?table([...columns[kind],'Actions'],visible.map(x=>[...values(x),actions(x)])):empty('No '+title.toLowerCase()+' found.');
  $$('[data-edit]',c).forEach(b=>b.onclick=()=>editor(rows.find(x=>x.id===b.dataset.edit)));
  $$('[data-delete]',c).forEach(b=>b.onclick=()=>{const x=rows.find(x=>x.id===b.dataset.delete);confirmModal('Delete '+singular,'Permanently delete '+x.name+'? Records used by jobs, grants or other business records cannot be deleted.',async()=>{await api('/'+kind+'/'+x.id,{method:'DELETE'});toast('Deleted');await refresh()})});
 };
 function editor(x){
  const n=field('Name','name','text',x?.name||'','required maxlength="200"');
  const validClients=clients.filter(v=>(kind==='products'?v.canManageProducts:v.canManageCampaigns)||x?.client_id===v.id);
  let body=n;
  if(kind==='organizations')body+=selectField('Organization type','type',Object.entries(typeLabel).filter(([k])=>k!=='studio'||state.workspace.roles.includes('TenantAdmin')).map(([value,label])=>({value,label})),x?.type||'ordering');
  if(kind==='clients')body+=selectField('Ordering organization','orderingOrg',opts(orgs.filter(o=>o.type==='ordering')),x?.ordering_org||'','required')+selectField('End customer organization','endOrg',[{value:'',label:'None — direct workflow'},...opts(orgs.filter(o=>o.type==='customer'))],x?.end_org||'');
  if(['products','campaigns'].includes(kind))body+=selectField('Client','clientId',opts(validClients),x?.client_id||'','required');
  if(kind==='campaigns')body+=selectField('Product','productId',[{value:'',label:'None'},...opts(products.filter(p=>p.client_id===(x?.client_id||validClients[0]?.id)))],x?.product_id||'');
  if(x)body+='<div class="wide muted">Names can be corrected. Relationships already used by production or access records cannot be moved.</div>';
  const form=modal((x?'Edit ':'Add ')+singular,body,async f=>{
   if(kind==='clients')f.endOrg=f.endOrg||null;if(kind==='campaigns')f.productId=f.productId||null;
   await api('/'+kind+(x?'/'+x.id:''),{method:x?'PATCH':'POST',body:f});toast(x?'Changes saved':'Created');await refresh();
  });
  if(kind==='campaigns')form.elements.clientId.onchange=()=>form.elements.productId.innerHTML='<option value="">None</option>'+products.filter(p=>p.client_id===form.elements.clientId.value).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('');
 }
 if($('#addRecord'))$('#addRecord').onclick=()=>editor();$('#catalogSearch').oninput=draw;draw();
}
export async function teamPage(c){
 const members=await api('/members');if(!window.isRouteCurrent(c))return;
 const refresh=()=>teamPage(c);
 c.innerHTML=titleBar('Team','Manage joined members and membership status. Invitations and permissions are managed separately.',button('openInvites','Invitations','secondary')+button('openAccess','Manage access','secondary'))+'<section class="panel">'+table(['Name','Email','Status','Action'],members.map(m=>[esc(m.name),esc(m.email),statuses(!m.active?'Revoked':m.grants.length?'Active':'Awaiting access'),m.id===state.me.user.id?'—':'<button class="secondary small" data-member="'+m.id+'" data-active="'+(!m.active)+'">'+(m.active?'Revoke membership':'Reactivate')+'</button>']))+'</section>';
 $('#openInvites').onclick=()=>window.navigate('invitations');$('#openAccess').onclick=()=>window.navigate('access');
 $$('[data-member]',c).forEach(b=>b.onclick=()=>confirmModal(b.dataset.active==='true'?'Reactivate membership':'Revoke membership','This changes the member’s access immediately.',async()=>{await api('/members/'+b.dataset.member+'/status',{method:'POST',body:{active:b.dataset.active==='true'}});await refresh()}));
}
export async function invitationsPage(c){
 const invitations=await api('/invitations');if(!window.isRouteCurrent(c))return;
 const refresh=()=>invitationsPage(c);
 c.innerHTML=titleBar('Invitations','Invite someone to join. After acceptance, assign their license and roles from Access.',button('invite','+ Invite member'))+'<section class="panel">'+(invitations.length?table(['Name','Email','Status','Expires','Actions'],invitations.map(i=>[esc(i.name),esc(i.email),statuses(i.status),esc(new Date(i.expires_at).toLocaleString()),i.status==='pending'?'<button class="danger small" data-revoke="'+i.id+'">Revoke</button>':'—'])):empty('No invitations yet.'))+'</section>';
 $('#invite').onclick=()=>modal('Invite member',field('Full name','name','text','','required')+field('Email address','email','email','','required')+(state.config.demo?'':field('Exact OIDC subject (new user)','subject','text','','') )+'<div class="wide notice info">A single-use invitation expires in seven days. The recipient joins with no access or paid license. Share the link securely; email delivery is not configured.</div>',async f=>{
  const result=await api('/invitations',{method:'POST',body:{name:f.name,email:f.email,...(f.subject?{subject:f.subject}:{})}});
  await refresh();
  modal('Invitation created','<div class="wide field"><label for="inviteURL">Invitation link — copy now</label><input id="inviteURL" readonly value="'+esc(location.origin+'/join#'+result.token)+'"><small class="muted">Share only with the intended recipient. For another link, revoke and invite again.</small></div>',async()=>{},'Done');
  $('#inviteURL').select();
 },'Create invitation');
 $$('[data-revoke]',c).forEach(b=>b.onclick=()=>confirmModal('Revoke invitation','The recipient will no longer be able to join using the link.',async()=>{await api('/invitations/'+b.dataset.revoke,{method:'DELETE'});await refresh()}));
}
export async function accessPage(c){
 const [members,orgs,clients]=await Promise.all([api('/members'),api('/organizations'),api('/clients')]);if(!window.isRouteCurrent(c))return;
 const refresh=()=>accessPage(c);
 c.innerHTML=titleBar('Access','Assign licenses and scoped roles to people who have joined the workspace.',button('openMatrix','Permission matrix','secondary'))+'<section class="panel">'+table(['Member','License','Roles & scope','Status','Actions'],members.map(m=>[esc(m.name)+'<div class="meta">'+esc(m.email)+'</div>',esc(m.license),m.grants.map(g=>'<div class="row"><span class="badge">'+esc(roleLabel(g.role))+'</span><span class="meta">'+esc(orgs.find(o=>o.id===g.org_id)?.name||'')+(g.client_id?' / '+esc(clients.find(o=>o.id===g.client_id)?.name||'Client'):'')+'</span>'+(m.id!==state.me.user.id&&g.role!=='TenantAdmin'?'<button class="ghost small" data-edit-grant="'+esc(g.id)+'" data-edit-uid="'+esc(m.id)+'" aria-label="Edit '+esc(roleLabel(g.role))+'">Edit</button><button class="ghost small" data-revoke-grant="'+esc(g.id)+'" data-revoke-uid="'+esc(m.id)+'" aria-label="Revoke '+esc(roleLabel(g.role))+'">×</button>':'')+'</div>').join('')||'No access assigned',statuses(!m.active?'Revoked':m.grants.length?'Active':'Awaiting access'),m.id!==state.me.user.id?'<div class="actions"><button class="secondary small" data-license="'+m.id+'">License</button>'+(m.active?'<button class="secondary small" data-new-grant="'+m.id+'">+ Assign role</button>':'')+'</div>':'—']))+'</section>';
 $('#openMatrix').onclick=()=>window.navigate('permissions');
 $$('[data-license]',c).forEach(b=>b.onclick=()=>{const m=members.find(x=>x.id===b.dataset.license);modal('Change license · '+m.name,selectField('License tier','license',optionValues(['Free','Basic','Pro']),m.license)+'<div class="wide muted">Choose Basic or Pro before assigning a production role. License alone grants no permissions.</div>',async f=>{await api('/members/'+m.id+'/license',{method:'PATCH',body:f});await refresh()})});
 $$('[data-new-grant],[data-edit-grant]',c).forEach(b=>b.onclick=()=>{
  const m=members.find(x=>x.id===(b.dataset.newGrant||b.dataset.editUid)),g=m.grants.find(g=>g.id===b.dataset.editGrant);
  const form=modal((g?'Edit scoped role · ':'Assign scoped role · ')+m.name,selectField('Role','role',roleOptions(['ProductionManager','Developer','OrderingCustomer','EndCustomerReviewer']),g?.role||(m.license==='Free'?'OrderingCustomer':'Developer'))+selectField('Organization','orgId',[],'','required')+selectField('Client scope','clientId',[])+'<div class="wide muted">Full organization scope includes current and future client accounts in that role. A Free member must have Basic or Pro to receive a production role.</div>',async f=>{await api('/members/'+m.id+'/grants'+(g?'/'+g.id:''),{method:g?'PATCH':'POST',body:{...f,clientId:f.clientId||null}});toast('Role assigned');await refresh()});
  const updateClients=()=>{const o=form.elements.orgId.value,r=form.elements.role.value;form.elements.clientId.innerHTML='<option value="">Organization scope</option>'+clients.filter(c=>r==='OrderingCustomer'?c.ordering_org===o:r==='EndCustomerReviewer'?c.end_org===o:true).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join('')};
  const updateOrgs=()=>{const r=form.elements.role.value,type=r==='OrderingCustomer'?'ordering':r==='EndCustomerReviewer'?'customer':'studio';form.elements.orgId.innerHTML=orgs.filter(o=>o.type===type).map(o=>'<option value="'+esc(o.id)+'">'+esc(o.name)+'</option>').join('');updateClients()};
  form.elements.role.onchange=updateOrgs;form.elements.orgId.onchange=updateClients;updateOrgs();if(g){form.elements.orgId.value=g.org_id;updateClients();form.elements.clientId.value=g.client_id||'';}
 });
 $$('[data-revoke-grant]',c).forEach(b=>b.onclick=()=>confirmModal('Revoke scoped role','Remove this assignment only? Other assignments and workspace memberships remain unchanged.',async()=>{await api('/members/'+b.dataset.revokeUid+'/grants/'+b.dataset.revokeGrant,{method:'DELETE'});await refresh()}));
}
export async function permissionsPage(c){
 const data=await api('/permissions');if(!window.isRouteCurrent(c))return;
 const headers=['Capability',...data.roles.map(roleLabel)];
 const groups=[...new Set(data.catalog.map(p=>p.group))];
 c.innerHTML=titleBar('Permission matrix','Configure role capabilities for this workspace. Changes apply immediately to existing role assignments.',button('saveMatrix','Save changes')+button('resetMatrix','Restore defaults','secondary'))+'<div class="notice info">Version '+data.version+' · Checked = allowed within assigned scope and license. A dash is an incompatible role. Account managers can hand over accounts, not assign developers. Access administration, estimate, QA and approval rules remain protected.</div><div class="stack permission-matrix">'+groups.map(group=>'<section class="panel"><h2>'+esc(group)+'</h2>'+table(headers,data.catalog.filter(p=>p.group===group).map(p=>[esc(p.label),...data.roles.map(role=>p.eligible.includes(role)?'<input type="checkbox" aria-label="'+esc(p.label+' — '+roleLabel(role))+'" data-permission="'+p.id+'" data-role="'+role+'" '+(data.matrix[p.id]?.includes(role)?'checked':'')+' '+(p.locked?'disabled title="Protected permission"':'')+'>':'<span class="muted">—</span>')]))+'</section>').join('')+'</div>';
 $('#resetMatrix').onclick=()=>{$$('[data-permission]',c).forEach(x=>x.checked=data.catalog.find(p=>p.id===x.dataset.permission).defaults.includes(x.dataset.role))};
 $('#saveMatrix').onclick=()=>confirmModal('Save permission matrix','This changes execution permissions for all members in this workspace. Existing workflow and security constraints remain in force.',async()=>{
  const matrix=Object.fromEntries(data.catalog.map(p=>[p.id,[]]));$$('[data-permission]',c).filter(b=>b.checked).forEach(b=>matrix[b.dataset.permission].push(b.dataset.role));
  await api('/permissions',{method:'PUT',version:data.version,body:{matrix}});state.workspace=await api('/workspace');toast('Permission matrix saved');await permissionsPage(c);
 });
}
