// Canonical, same-origin application URLs. Identifiers are locators, not authorization.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const views=['list','board','calendar'];
export const tabs=['overview','preview','generation','feedback','delivery','activity'];
const pagePaths={home:'overview',brand:'brand-kit',times:'timesheet',planning:'planning',reports:'reports-billing',profitability:'profitability',schedules:'recurring-jobs',studio:'creative-studio',admin:'settings',absences:'planned-absence',organizations:'organizations',clients:'clients',products:'products',campaigns:'campaigns',team:'team',invitations:'invitations',access:'access',permissions:'permissions'};
const financialStatuses=['Brief','InProgress','Preview','CustomerApproval','EndClientApproval','AccTest','FinalApproval','Locked','Delivered','Closed','Cancelled'];
const byPath=Object.fromEntries(Object.entries(pagePaths).map(([k,v])=>[v,k]));
const isId=x=>typeof x==='string'&&UUID.test(x);
const date=x=>{if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x))return null;const d=new Date(x+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===x?x:null};
const month=x=>typeof x==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(x)?x:null;
const pair=x=>typeof x==='string'&&/^[A-Z0-9-]{1,35}\|[0-9]{1,5}x[0-9]{1,5}$/.test(x)?x:null;
export function parseRoute(pathname,search=''){
 const query=new URLSearchParams(search),parts=pathname.replace(/\/$/,'').split('/').slice(1);
 if(pathname==='/')return {page:'entry'};
 if(parts[0]==='join'&&parts.length===1)return {page:'join'};
 if(parts[0]==='login'&&parts.length===1)return {page:'entry'};
 if(parts[0]==='owner'&&parts.length===1)return {page:'owner'};
 if(parts[0]!=='workspaces'||!isId(parts[1]))return null;
 const tenant=parts[1];
 if(parts[2]==='jobs'&&isId(parts[3])&&(parts.length===4||parts.length===5&&tabs.includes(parts[4]))){
  const tab=parts[4]||'overview';
  return {page:'job',tenant,id:parts[3],tab,...(tab==='preview'?{version:isId(query.get('version'))?query.get('version'):null,pair:pair(query.get('pair'))}:{}),
   ...(tab==='feedback'?{feedbackVersion:isId(query.get('version'))?query.get('version'):null,feedbackPair:pair(query.get('pair')),feedbackStatus:['open','pending','dispatched','resolved','rejected'].includes(query.get('status'))?query.get('status'):null}:{})};
 }
 if(parts.length===2)return {page:'home',tenant};
 const page=Object.hasOwn(byPath,parts[2])?byPath[parts[2]]:null;
 if(!page)return null;
 if(page==='home'&&(parts.length===3||parts.length===4&&views.includes(parts[3])))return {page,tenant,view:parts[3]||null,month:month(query.get('month'))};
 if(page==='planning'&&(parts.length===3||parts.length===4&&['week','month'].includes(parts[3])))return {page,tenant,period:parts[3]||'week',date:date(query.get('date'))};
 if(page==='studio'&&parts.length===5&&parts[3]==='templates'&&isId(parts[4]))return {page,tenant,templateId:parts[4]};
 if(parts.length!==3)return null;
 if(page==='profitability')return {page,tenant,group:['client','campaign'].includes(query.get('group'))?query.get('group'):'job',client:isId(query.get('client'))?query.get('client'):null,campaign:isId(query.get('campaign'))?query.get('campaign'):null,status:financialStatuses.includes(query.get('status'))?query.get('status'):null};
 return {page,tenant,...(page==='times'?{month:month(query.get('month'))}:{})};
}
export function routeHref(r){
 if(r.page==='entry')return '/login';
 if(r.page==='join')return '/join';
 if(r.page==='owner')return '/owner';
 if(!isId(r.tenant))throw Error('Invalid workspace route.');
 const base='/workspaces/'+r.tenant,q=new URLSearchParams();let path;
 if(r.page==='job'){
  if(!isId(r.id))throw Error('Invalid job route.');
  const tab=tabs.includes(r.tab)?r.tab:'overview';path=base+'/jobs/'+r.id+'/'+tab;
  if(tab==='preview'){if(isId(r.version))q.set('version',r.version);if(pair(r.pair))q.set('pair',r.pair)}
  if(tab==='feedback'){if(isId(r.feedbackVersion))q.set('version',r.feedbackVersion);if(pair(r.feedbackPair))q.set('pair',r.feedbackPair);if(['open','pending','dispatched','resolved','rejected'].includes(r.feedbackStatus))q.set('status',r.feedbackStatus)}
 }else if(r.page==='home'){
  const view=views.includes(r.view)?r.view:'list';path=base+'/overview/'+view;if(view==='calendar'&&month(r.month))q.set('month',r.month);
 }else if(r.page==='planning'){
  path=base+'/planning/'+(r.period==='month'?'month':'week');if(date(r.date))q.set('date',r.date);
 }else{
  if(!Object.hasOwn(pagePaths,r.page))throw Error('Invalid page route.');
  path=base+'/'+pagePaths[r.page];if(r.page==='studio'&&isId(r.templateId))path+='/templates/'+r.templateId;if(r.page==='times'&&month(r.month))q.set('month',r.month);if(r.page==='profitability'){if(['client','campaign'].includes(r.group))q.set('group',r.group);if(isId(r.client))q.set('client',r.client);if(isId(r.campaign))q.set('campaign',r.campaign);if(financialStatuses.includes(r.status))q.set('status',r.status)}
 }
 return path+(q.size?'?'+q:'');
}
