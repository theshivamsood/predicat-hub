import {catalogPage,teamPage,invitationsPage,accessPage,permissionsPage} from './management-ui.js';
import {joinPage} from './join-ui.js';
import {state,$,$$,esc,api,safe,toast,initials,empty,modal,fmtDate,readFilters,saveFilters,roleLabel} from './common.js';
import {dashboard,jobDetail} from './jobs-ui.js';
import {disconnectReview} from './review-ui.js';
import {parseRoute,routeHref,views} from './routes.js';
import {adminPage,ownerPage,brandPage,timesPage,reportsPage,schedulesPage} from './operational-ui.js';
import {studioPage} from './studio-ui.js';
import {profitabilityPage} from './profitability-ui.js';
import {planningPage} from './planning-ui.js';
import {absencesPage} from './accounts-ui.js';
const app=$('#app');
window.navigate=(page,id)=>navigate(page,id);
window.syncRoute=mode=>syncRoute(mode);
window.isRouteCurrent=c=>c?.isConnected&&activeGeneration===generation;
const hasPermission=p=>state.workspace?.permissions?.includes(p);
const navItems=()=>state.tenant?[
 ['home','Overview','▦'],...(state.workspace?.roles.includes('OrderingCustomer')?[['absences','Planned absence','◷']]:[]),['brand','Brand kit','◈'],...(hasPermission('time.log')?[['times','Timesheet','◷']]:[]),
 ...(hasPermission('planning.manage')?[['planning','Production planning','▦']]:[]),...(hasPermission('finance.manage')?[['profitability','Profitability','↗'],['reports','Reports & billing','▤']]:[]),
 ...(state.workspace?.roles.some(r=>['ProductionManager','OrderingCustomer'].includes(r))?[['schedules','Recurring jobs','◴']]:[]),
 ...(state.workspace?.license==='Pro'&&state.workspace?.studioEnabled&&hasPermission('studio.manage')?[['studio','Creative Studio','✦']]:[]),
 ...(state.workspace?.roles.some(r=>['TenantAdmin','ProductionManager','OrderingCustomer'].includes(r))?[['organizations','Organizations','▧'],['clients','Clients','▤'],['products','Products','◇'],['campaigns','Campaigns','▦']]:[]),
 ...(state.workspace?.roles.includes('TenantAdmin')?[['team','Team','♙'],['invitations','Invitations','✉'],['access','Access','⚿'],['permissions','Permission matrix','▥'],['admin','Workspace settings','⚙']]:[]),
 ...(state.me?.user.owner?[['owner','SaaS administration','▧']]:[])
]:state.me?.user.owner?[['owner','SaaS administration','▧']]:[];
function shell(){
 const user=state.me.user,items=navItems();
 app.innerHTML='<div class="shell"><aside class="sidebar"><div class="brand"><div class="brandmark">P</div><div>PREDICAT<small>HUB</small></div></div><select class="workspace-switch" id="workspace" aria-label="Workspace"><option value="">'+(user.owner?'SaaS Administrator':'Select workspace')+'</option>'+state.me.workspaces.map(t=>'<option value="'+esc(t.id)+'" '+(state.tenant===t.id?'selected':'')+' '+(t.status!=='active'?'disabled':'')+'>'+esc(t.name)+(t.status!=='active'?' (inactive)':'')+'</option>').join('')+'</select><nav class="nav"><div class="nav-label">Workspace</div>'+items.map(([p,label,icon])=>(p==='organizations'?'<div class="nav-label">Business management</div>':p==='team'?'<div class="nav-label">Administration</div>':'')+'<button data-nav="'+p+'" class="'+(state.page===p||state.page==='job'&&p==='home'?'active':'')+'"><span aria-hidden="true">'+icon+'</span>'+esc(label)+'</button>').join('')+'</nav><div class="profile"><div class="avatar">'+esc(initials(user.name))+'</div><div><b>'+esc(user.name)+'</b><small>'+esc(state.workspace?state.workspace.roles.map(roleLabel).join(' · ')+' · '+state.workspace.license:'SaaS Administrator')+'</small></div><button id="logout" class="secondary small">Sign out</button></div></aside><main class="main"><header class="topbar"><div class="topcrumb">Workspace / <b>'+esc(state.page==='job'?'Job detail':items.find(i=>i[0]===state.page)?.[1]||'Overview')+'</b></div><div class="top-actions">'+(state.tenant?'<form class="searchbox" id="globalSearch"><span aria-hidden="true">⌕</span><input aria-label="Search jobs" placeholder="Search jobs" value="'+esc(state.filters.q||'')+'"><kbd>↵</kbd></form><button class="secondary small" id="notifications">Notifications</button>':'')+'<button class="secondary small" id="copyPageLink">Copy link</button><button class="ghost small" id="mobileLogout" title="Sign out">↪</button></div></header><div class="content" id="content"><div class="loading">Loading…</div></div></main></div>';
 $$('[data-nav]').forEach(x=>x.onclick=()=>navigate(x.dataset.nav));
 $('#workspace').onchange=e=>{const tenant=e.target.value;if(tenant)return transition({page:'home',tenant});if(state.me.user.owner)return transition({page:'owner'});e.target.value=state.tenant};
 $('#logout').onclick=$('#mobileLogout').onclick=safe(signOut);
 $('#copyPageLink').onclick=safe(async()=>{try{await navigator.clipboard.writeText(location.href);toast('Page link copied')}catch{modal('Share page link', '<div class="wide field"><label for="shareAddress">Page URL</label><input id="shareAddress" readonly value="'+esc(location.href)+'"><p class="muted">Copy this link. The recipient must sign in and have access.</p></div>',async()=>{},'Done');$('#shareAddress').select()}});
 if($('#globalSearch'))$('#globalSearch').onsubmit=e=>{e.preventDefault();state.filters.q=e.currentTarget.querySelector('input').value;saveFilters();return navigate('home')};
 if($('#notifications')){const bell=$('#notifications');api('/notifications').then(n=>{if(bell.isConnected){const count=n.filter(x=>!x.read_at).length;bell.textContent=count?'Notifications ('+count+')':'Notifications'}}).catch(()=>{})}
 if($('#notifications'))$('#notifications').onclick=safe(async()=>{const epoch=state.navigationEpoch,n=await api('/notifications');if(epoch!==state.navigationEpoch)return;modal('Notifications','<div class="wide stack">'+(n.length?n.map(x=>'<button type="button" class="secondary between" data-notification="'+esc(x.job_id)+'">'+esc(x.message)+(x.redirected_from_user_id?' <span class="badge blue">Coverage</span>':'')+' <small>'+esc(fmtDate(x.created_at))+'</small></button>').join(''):empty('No notifications yet.'))+'</div>',async()=>{await api('/notifications/read',{method:'POST'});toast('Notifications marked as read');if($('#notifications'))$('#notifications').textContent='Notifications'},'Mark all read');$$('[data-notification]').forEach(b=>b.onclick=()=>{$('#modal').close();navigate('job',b.dataset.notification)})});
}
async function loadPreferences(){if(state.tenant){const p=await api('/preferences');state.view=views.includes(p.view)?p.view:'list';state.scope=p.kpiScope||'filtered';state.filters=readFilters()}}
const calendarMonth=()=>state.calendarDate.getFullYear()+'-'+String(state.calendarDate.getMonth()+1).padStart(2,'0');
function currentRoute(){
 const {page,tenant}=state;
 if(page==='owner')return {page};
 if(page==='home')return {page,tenant,view:state.view,month:calendarMonth()};
 if(page==='planning')return {page,tenant,...state.planningRoute};
 if(page==='times')return {page,tenant,month:state.timesMonth};
 if(page==='profitability')return {page,tenant,...state.profitabilityRoute};
 if(page==='studio')return {page,tenant,templateId:state.templateId};
 if(page==='job')return {page,tenant,id:state.jobId,tab:state.jobTab,version:state.previewVersion,pair:state.previewPair,feedbackVersion:state.review?.feedbackVersion||state.reviewRoute?.feedbackVersion,feedbackPair:state.review?.feedbackPair||state.reviewRoute?.feedbackPair,feedbackStatus:state.review?.feedbackStatus||state.reviewRoute?.feedbackStatus};
 return {page,tenant};
}
function writeRoute(route,mode='push'){
 const href=routeHref(route);if(href===location.pathname+location.search)return;
 history[mode==='replace'?'replaceState':'pushState'](null,'',href);
}
let generation=0,queue=Promise.resolve(),activeGeneration=0;
function syncRoute(mode='push'){if(state.me&&activeGeneration===generation&&state.page!=='error')writeRoute(currentRoute(),mode)}
function defaultRoute(){
 const workspaces=state.me.workspaces.filter(t=>t.status==='active'),saved=localStorage.getItem('hub.tenant');
 const tenant=workspaces.find(t=>t.id===saved)?.id||workspaces[0]?.id;
 return tenant?{page:'home',tenant}:state.me.user.owner?{page:'owner'}:null;
}
async function signOut(){
 await api('/auth/logout',{method:'POST'});
 localStorage.removeItem('hub.tenant');sessionStorage.removeItem('hub.loginRoute');
 location.replace('/login');
}
function routeProblem(message,title='Page unavailable'){
 state.page='error';state.job=null;state.review=null;document.title=title+' · Predicat Hub';
 app.innerHTML='<div class="login-main"><div class="login-box"><h1>'+esc(title)+'</h1><p>'+esc(message)+'</p>'+(defaultRoute()?'<button id="authorizedHome" class="primary">'+(title==='Awaiting workspace access'?'Check access':'Open my workspace')+'</button>':'')+'<button id="logout" class="secondary">Sign out</button></div></div>';
 if($('#authorizedHome'))$('#authorizedHome').onclick=()=>{state.workspace=null;return transition(defaultRoute())};
 $('#logout').onclick=safe(signOut);
}
function navigate(page,id){
 if(page==='owner')return transition({page});
 if(!state.tenant)return transition(defaultRoute());
 if(page==='job')return transition({page,tenant:state.tenant,id,tab:'overview'});
 if(page==='home')return transition({page,tenant:state.tenant,view:state.view,month:calendarMonth()});
 if(page==='planning')return transition({page,tenant:state.tenant,...(state.planningRoute||{period:'week'})});
 if(page==='times')return transition({page,tenant:state.tenant,month:state.timesMonth});
 if(page==='studio')return transition({page,tenant:state.tenant,templateId:id||null});
 return transition({page,tenant:state.tenant});
}
function transition(route,{mode='push',fromLocation=false}={}){
 const gen=++generation;state.navigationEpoch=gen;
 if(route&&!fromLocation)writeRoute(route,mode);
 if($('#modal').open)$('#modal').close();
 disconnectReview();
 // Serialize full-page renders so stale requests cannot bind to a different tenant/page.
 app.inert=true;
 queue=queue.catch(()=>{}).then(async()=>{
  if(gen!==generation)return;
  try{await activate(route,gen)}catch(e){
   if(gen!==generation)return;
   if(e.status===401){location.reload();return}
   if(activeGeneration===gen&&$('#content')){
    $('#content').innerHTML='<div class="panel"><div class="notice">'+esc(e.message)+'</div><button class="secondary" id="retry">Retry</button></div>';
    $('#retry').onclick=()=>transition(route,{fromLocation:true});
   }else routeProblem(e.message);
  }finally{if(gen===generation)app.inert=false}
 });
 return queue;
}
async function activate(route,gen){
 if(!state.me)return;
 if(!route){routeProblem(defaultRoute()?'The requested page does not exist.':'Your account has no active workspace. Contact your administrator.');return}
 if(route.page==='entry'){route=defaultRoute();if(!route){routeProblem('Your account has no active workspace. Contact your administrator.');return}}
 const tenant=route.page==='owner'?null:route.tenant;
 // Membership is required before requesting workspace data. Backend still checks every API.
 if(route.page==='owner'&&!state.me.user.owner||tenant&&!state.me.workspaces.some(t=>t.id===tenant&&t.status==='active')){
  routeProblem('You do not have access to this page or workspace. Sign in with an authorized account.');return
 }
 const changed=state.tenant!==tenant||tenant&&!state.workspace;
 if(changed){
  state.tenant=tenant;state.workspace=null;state.filters={};state.job=null;state.review=null;state.collapsed=new Set();state.planningRoute=null;state.timesMonth=null;state.profitabilityRoute=null;
  state.calendarDate=new Date();
  state.workspace=tenant?await api('/workspace'):null;
  if(tenant){localStorage.setItem('hub.tenant',tenant);if(state.workspace.roles.length)await loadPreferences()}
 }
 if(tenant&&!changed)state.workspace=await api('/workspace');
 if(gen!==generation)return;
 if(tenant&&!state.workspace.roles.length){routeProblem('You have joined this workspace. Your administrator must assign a license and role before you can access production data. Check access again after assignment.','Awaiting workspace access');return}
 if(route.page!=='owner'&&route.page!=='job'&&!navItems().some(([page])=>page===route.page)){
  routeProblem('You do not have access to this page.');return
 }
 state.page=route.page;state.job=null;state.review=null;state.reviewRoute=null;state.jobId=null;state.previewVersion=null;state.previewPair='all';
 if(route.page==='home'){
  if(views.includes(route.view))state.view=route.view;
  state.calendarDate=route.month?new Date(route.month+'-01T00:00:00'):new Date();
 }else if(route.page==='job'){
  state.jobId=route.id;state.jobTab=route.tab||'overview';state.previewVersion=route.version||null;state.previewPair=route.pair||'all';
  if(route.tab==='feedback')state.reviewRoute={feedbackVersion:route.feedbackVersion||'all',feedbackPair:route.feedbackPair||'all',feedbackStatus:route.feedbackStatus||'all'};
  else state.reviewRoute=null;
 }else if(route.page==='planning')state.planningRoute={period:route.period||'week',date:route.date||null};
 else if(route.page==='times')state.timesMonth=route.month||'';
 else if(route.page==='profitability')state.profitabilityRoute={group:route.group||'job',client:route.client||null,campaign:route.campaign||null,status:route.status||null};
 else if(route.page==='studio')state.templateId=route.templateId||null;
 activeGeneration=gen;
 writeRoute(currentRoute(),'replace');shell();window.scrollTo(0,0);
 const c=$('#content'),page=route.page;
 const renderers={home:dashboard,job:jobDetail,absences:absencesPage,admin:adminPage,team:teamPage,invitations:invitationsPage,access:accessPage,permissions:permissionsPage,organizations:c=>catalogPage(c,'organizations'),clients:c=>catalogPage(c,'clients'),products:c=>catalogPage(c,'products'),campaigns:c=>catalogPage(c,'campaigns'),owner:ownerPage,brand:brandPage,times:timesPage,planning:planningPage,reports:reportsPage,profitability:profitabilityPage,schedules:schedulesPage,studio:studioPage};
 await renderers[page](c,state.jobId);
 if(gen===generation){const heading=c.querySelector('h1')?.textContent;document.title=(heading?heading+' · ':'')+'Predicat Hub'}
}
window.addEventListener('popstate',()=>{
 if(!state.me)return init();
 return transition(parseRoute(location.pathname,location.search),{fromLocation:true});
});
function login(config){
 app.innerHTML='<div class="login"><div class="login-side"><div class="brand"><div class="brandmark">P</div><div>PREDICAT<small style="color:#b5c3d8">HUB</small></div></div><div><h1>One workspace.<br>From brief<br>to delivery.</h1><p>Manage creative production, review campaigns, and deliver approved assets with confidence.</p></div><div class="login-caption" style="color:#b5c3d8">Production management for creative teams.</div></div><div class="login-main"><div class="login-box"><div><div class="eyebrow">Predicat Hub</div><h1>Welcome back</h1><p class="muted" style="margin-top:7px">Sign in to your production workspace.</p></div>'+(config.oidc?'<a class="button primary" id="oidcLogin" href="/api/v1/auth/oidc/start">Continue with your identity provider</a>':'')+(config.demo?'<div class="notice info">Local demo mode. Use a demo role below to explore the workflow.</div><form id="loginForm"><div class="field"><label for="email">Email address</label><input id="email" name="email" type="email" autocomplete="username" required value="pm@demo.test"></div><div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required value="PredicatDemo!2026"></div><div class="form-error" id="loginError"></div><button class="primary" type="submit">Sign in</button></form><div class="demo-groups">'+[
 ['Production studio',[['pm','Production Manager'],['dev','Creative Developer']]],
 ['Customers',[['agency','Agency Account Manager / Direct Client'],['agency2','Account Manager — Colleague (demo only)'],['review','Advertiser / End Client']]],
 ['Administration',[['admin','Workspace Administrator'],['owner','SaaS Administrator'],['other','Second Studio (demo only)']]]
 ].map(([group,roles])=>'<div class="demo-group"><div class="demo-label">'+esc(group)+'</div><div class="demo-grid">'+roles.map(([key,l])=>'<button type="button" class="secondary small" data-demo="'+key+'">'+esc(l)+'</button>').join('')+'</div></div>').join('')+'</div>':'')+'</div></div></div>';
 if($('#oidcLogin'))$('#oidcLogin').onclick=()=>{const r=parseRoute(location.pathname,location.search);if(r&&r.page!=='entry')sessionStorage.setItem('hub.loginRoute',routeHref(r));else sessionStorage.removeItem('hub.loginRoute')};
 if($('#loginForm'))$('#loginForm').onsubmit=async e=>{e.preventDefault();const submit=e.submitter||e.currentTarget.querySelector('button[type=submit]');submit.disabled=true;$$('[data-demo]').forEach(b=>b.disabled=true);try{await api('/auth/login',{method:'POST',body:Object.fromEntries(new FormData(e.target))});await init()}catch(err){if($('#loginError'))$('#loginError').textContent=err.message+(err.status===401?' Check that npm run demo initialized this database.':'')}finally{submit.disabled=false;$$('[data-demo]').forEach(b=>b.disabled=false)}};
 $$('[data-demo]').forEach(b=>b.onclick=()=>{$('#email').value=b.dataset.demo+'@demo.test';$('#password').value='PredicatDemo!2026';$('#loginForm').requestSubmit()});
}
async function init(){
 try{
  state.config=await api('/auth/config');
  if(location.pathname==='/join'||sessionStorage.getItem('hub.joinToken')){await joinPage(app);return;}
  state.me=await api('/auth/me');
  state.tenant=null;state.workspace=null;
  let route=parseRoute(location.pathname,location.search);
  const returning=sessionStorage.getItem('hub.loginRoute');sessionStorage.removeItem('hub.loginRoute');
  if(route?.page==='entry'&&returning){
   // OIDC returns to '/' — restore a validated same-origin route from this browser tab.
   const url=new URL(returning,location.origin);if(url.origin===location.origin)route=parseRoute(url.pathname,url.search)||route;
  }
  await transition(route,{fromLocation:true});
 }catch(e){
  app.inert=false;
  if(e.status===401){state.me=null;state.tenant=null;state.workspace=null;state.job=null;state.review=null;document.title='Sign in · Predicat Hub';
   if(parseRoute(location.pathname)?.page==='entry')writeRoute({page:'entry'},'replace');
   login(state.config||{demo:false,oidc:false});
  }else app.innerHTML='<div class="loading">'+esc(e.message)+' <button id="retry" class="secondary">Retry</button></div>';
  if($('#retry'))$('#retry').onclick=init;
 }
}
init();
