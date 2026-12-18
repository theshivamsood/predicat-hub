import {state,$,$$,esc,api,safe,toast,field,area,selectField,modal,table,empty,titleBar,statusBadge,fmtDate,opts} from './common.js';

const h=m=>m===null||m===undefined?'—':new Intl.NumberFormat('en-GB',{maximumFractionDigits:2}).format(m/60)+' h';
const val=m=>m==null?'':String(m/60);
const minutes=v=>v===''?null:Math.round(Number(v)*60);
const dateLabel=d=>d?fmtDate(d):'—';
const shortDate=d=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
const dayLabel=d=>new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
const shift=(d,n,p)=>{const a=new Date(d+'T00:00:00Z');if(p==='month'){a.setUTCDate(1);a.setUTCMonth(a.getUTCMonth()+n)}else a.setUTCDate(a.getUTCDate()+n*7);return a.toISOString().slice(0,10)};
const preferences=new Map();
function workloadCell(d){
 const overload=d.plannedMinutes>d.forecastCapacityMinutes,ratio=d.forecastCapacityMinutes?d.plannedMinutes/d.forecastCapacityMinutes:d.plannedMinutes?2:0;
 return '<div class="capacity-cell '+(overload?'capacity-over':'')+(d.holiday?' capacity-holiday':'')+'"><div class="row between"><b>'+h(d.plannedMinutes)+'</b><small>'+h(d.forecastCapacityMinutes)+'</small></div><div class="capacity-track"><span style="width:'+Math.min(100,ratio*100)+'%"></span></div><small>'+h(d.actualMinutes)+' actual'+(d.holiday?' · Holiday':'')+(d.overloadedDays?' · '+d.overloadedDays+' overloaded days':overload?' · Overloaded':'')+'</small></div>';
}
const metric=(label,value,detail)=>'<div class="metric"><label>'+esc(label)+'</label><strong>'+esc(value)+'</strong><small>'+esc(detail)+'</small></div>';
export async function planningPage(c){
 let pref={...(preferences.get(state.tenant)||{filter:'all',search:''}),period:state.planningRoute?.period||'week',anchor:state.planningRoute?.date||''};
 const navigatePeriod=()=>{state.planningRoute={period:pref.period,date:pref.anchor||null};window.syncRoute()};
 let latestRefresh=0;
 const refresh=async()=>{
  const refreshId=++latestRefresh;const params=new URLSearchParams({period:pref.period});if(pref.anchor)params.set('date',pref.anchor);
  const data=await api('/planning?'+params);if(!window.isRouteCurrent(c)||refreshId!==latestRefresh)return;pref={...pref,anchor:data.anchor};preferences.set(state.tenant,pref);state.planningRoute={period:data.period,date:data.anchor};window.syncRoute('replace');
  const totals=data.totals,filterRows=()=>data.jobs.filter(j=>(pref.filter==='all'||pref.filter==='risk'&&j.active&&j.issues.length||pref.filter==='unplanned'&&j.active&&j.unallocatedMinutes>0||pref.filter==='active'&&j.active)&&(!pref.search||[j.title,j.client,j.reference,j.developer||''].join(' ').toLowerCase().includes(pref.search.toLowerCase())));
  const headers=pref.period==='week'?(data.team[0]?.daily||Array.from({length:7},(_,i)=>shiftDay(data.from,i)).map(date=>({date}))).map(d=>dayLabel(d.date)+' '+shortDate(d.date)):data.weeks.map(w=>'Week of '+shortDate(w));
  c.innerHTML=titleBar('Production planning','Manage developer availability, forecast remaining effort and balance planned production hours.')+
   '<div class="row wrap planning-toolbar"><div class="segmented"><button type="button" class="secondary small '+(pref.period==='week'?'selected':'')+'" data-planning-period="week">Week</button><button type="button" class="secondary small '+(pref.period==='month'?'selected':'')+'" data-planning-period="month">Month</button></div><button class="secondary small" id="planningPrev" aria-label="Previous period">‹</button><b>'+esc(shortDate(data.from)+' – '+shortDate(data.to)+' '+data.to.slice(0,4))+'</b><button class="secondary small" id="planningNext" aria-label="Next period">›</button><button class="secondary small" id="planningToday">Today</button><input id="planningDate" type="date" aria-label="Jump to date" value="'+esc(data.anchor)+'"></div>'+
   (data.scope!=='workspace'?'<div class="notice info">Scoped view: only authorized clients are included. Other work may occupy developer capacity.</div>':'')+
   '<div class="metrics planning-metrics">'+metric('Forecast effort',h(totals.plannedMinutes),'Remaining work in this period')+metric('Available future capacity',h(totals.forecastCapacityMinutes),'Calendar and availability')+metric('Actual logged',h(totals.actualMinutes),'All authorized job time in period')+metric('Overloaded developer-days',String(totals.overloadedDays),'Forecast exceeds availability')+metric('Unallocated effort',h(totals.unallocatedMinutes),'Across all active jobs')+'</div>'+
   '<section class="panel planning-team"><div class="section-title"><div><h2>Developer workload</h2><p>Forecast / future available hours · actual logged below. Holidays and individual availability are excluded from capacity.</p></div><span class="badge neutral">Calendar v'+data.calendarVersion+'</span></div>'+
   (data.team.length?'<div class="table-wrap planning-grid"><table><thead><tr><th>Developer</th>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'<th>Period forecast</th></tr></thead><tbody>'+data.team.map(d=>'<tr><td><b>'+esc(d.name)+'</b><div class="meta">Capacity '+h(d.capacityMinutes)+'</div>'+(data.canManageCapacity?'<button class="secondary small" data-capacity="'+esc(d.id)+'">Availability</button>':'')+'</td>'+(pref.period==='week'?d.daily:d.weeks).map(x=>'<td>'+workloadCell(x)+'</td>').join('')+'<td>'+workloadCell(d)+'</td></tr>').join('')+'</tbody></table></div>':empty('No eligible Creative Developers in this scope.'))+'</section>'+
   '<section class="panel"><div class="section-title"><div><h2>Job planning</h2><p>'+totals.atRisk+' active jobs with planning issues · planning forecasts are indicative, not bookings.</p></div></div><div class="row wrap planning-filter"><input id="planningSearch" aria-label="Search planning jobs" placeholder="Search reference, job, client or developer" value="'+esc(pref.search)+'"><select id="planningFilter" aria-label="Job planning filter">'+[['all','Active jobs & actuals'],['active','Active jobs'],['risk','At risk'],['unplanned','Unallocated effort']].map(([v,l])=>'<option value="'+v+'" '+(v===pref.filter?'selected':'')+'>'+l+'</option>').join('')+'</select></div><div id="planningRows"></div></section>';
  function rows(){
   const rr=filterRows();$('#planningRows').innerHTML=rr.length?table(['Job','Developer','Delivery','Approved estimate / actual','Remaining / period forecast','Issues','Actions'],rr.map(j=>[
    '<button data-open-plan-job="'+esc(j.id)+'" class="ghost small planning-job-link">'+esc(j.title)+'</button><div class="meta">'+esc(j.reference+' · '+j.client)+'</div>'+statusBadge(j.status),
    esc(j.developer||'Unassigned / unavailable'),esc(dateLabel(j.deadline))+'<div class="meta">Plan '+esc(dateLabel(j.forecastStart))+' – '+esc(dateLabel(j.forecastEnd))+'</div>',
    h(j.estimatedMinutes)+' / '+h(j.actualMinutes)+'<div class="meta">Period actual '+h(j.periodActualMinutes)+'</div>',
    h(j.remainingMinutes)+' / '+h(j.plannedMinutes)+(j.plan.totalMinutes!==null?'<div class="meta">Planning budget '+h(j.plan.totalMinutes)+'</div>':'')+(j.unallocatedMinutes?'<div class="meta">Unallocated '+h(j.unallocatedMinutes)+'</div>':''),
    j.issues.length?j.issues.map(x=>'<div class="planning-issue">'+esc(x)+'</div>').join(''):'<span class="badge green">No detected issues</span>',
    j.active?'<div class="row wrap"><button class="secondary small" data-edit-plan="'+esc(j.id)+'">Plan</button><button class="secondary small" data-reassign-plan="'+esc(j.id)+'">Reassign</button><button class="secondary small" data-plan-deadline="'+esc(j.id)+'">Deadlines</button></div>':'—'
   ])):empty('No jobs match the selected filters.');
   $$('[data-open-plan-job]').forEach(b=>b.onclick=()=>window.navigate('job',b.dataset.openPlanJob));
   $$('[data-edit-plan]').forEach(b=>b.onclick=safe(()=>editPlan(data.jobs.find(j=>j.id===b.dataset.editPlan),refresh)));
   $$('[data-reassign-plan]').forEach(b=>b.onclick=safe(()=>reassign(data.jobs.find(j=>j.id===b.dataset.reassignPlan),refresh)));
   $$('[data-plan-deadline]').forEach(b=>b.onclick=()=>editDeadlines(data.jobs.find(j=>j.id===b.dataset.planDeadline),refresh));
  }
  rows();$('#planningSearch').oninput=e=>{pref.search=e.target.value;rows()};$('#planningFilter').onchange=e=>{pref.filter=e.target.value;rows()};
  $$('[data-planning-period]').forEach(b=>b.onclick=safe(async()=>{pref.period=b.dataset.planningPeriod;navigatePeriod();await refresh()}));
  $('#planningPrev').onclick=safe(async()=>{pref.anchor=shift(data.anchor,-1,pref.period);navigatePeriod();await refresh()});$('#planningNext').onclick=safe(async()=>{pref.anchor=shift(data.anchor,1,pref.period);navigatePeriod();await refresh()});
  $('#planningToday').onclick=safe(async()=>{pref.anchor=data.today;navigatePeriod();await refresh()});$('#planningDate').onchange=safe(async e=>{if(e.target.value){pref.anchor=e.target.value;navigatePeriod();await refresh()}});
  $$('[data-capacity]').forEach(b=>b.onclick=safe(()=>editCapacity(data.team.find(d=>d.id===b.dataset.capacity),refresh)));
 };
 await refresh();
}
function shiftDay(d,n){const a=new Date(d+'T00:00:00Z');a.setUTCDate(a.getUTCDate()+n);return a.toISOString().slice(0,10)}
async function editCapacity(d,refresh){
 const path='/planning/developers/'+d.id+'/capacity',result=await api(path),v=result.current,labels=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
 const hist=result.history.length?'<details class="wide"><summary>Availability version history</summary>'+table(['Version','Changed','Date overrides'],result.history.map(r=>[r.version,esc(new Date(r.createdAt).toLocaleString()),r.exceptions.length]))+'</details>':'';
 modal('Availability · '+d.name,'<div class="wide notice info">Blank uses the current workspace calendar; 0 means not available. Dates override weekly hours but cannot open a holiday or exceed workspace opening hours. Do not enter medical or personal reasons.</div>'+
 [1,2,3,4,5,6,0].map(i=>field(labels[i]+' (hours)','day'+i,'number',val(v.weeklyMinutes[i]),'min="0" max="24" step="0.25" placeholder="Calendar default"')).join('')+
 area('Date overrides (YYYY-MM-DD=hours, one per line)','exceptions',v.exceptions.map(x=>x.date+'='+x.minutes/60).join('\n'))+
 '<div class="wide muted">Example: 2027-01-04=0 marks a day unavailable. Use 4 for half-day capacity.</div>'+hist,
 async f=>{const exceptions=f.exceptions.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{if(!/^\d{4}-\d{2}-\d{2}\s*=\s*\d+(?:\.\d+)?$/.test(l))throw Error('Use YYYY-MM-DD=hours, one per line.');const [date,hours]=l.split('=');return {date:date.trim(),minutes:Math.round(Number(hours)*60)}});await api(path,{method:'PUT',version:v.version,body:{weeklyMinutes:labels.map((_,i)=>minutes(f['day'+i])),exceptions}});toast('Availability version saved');await refresh()},'Save availability');
}
async function editPlan(j,refresh){
 const path='/jobs/'+j.id+'/plan',result=await api(path),p=result.current;
 modal('Plan · '+j.reference,'<div class="wide notice info">Set a forecast window and optional total effort budget. Blank uses approved estimate and delivery date. Actual time is deducted from the budget. This does not change commercial estimates, approvals or assignment.</div>'+
 field('Planned start','startDate','date',p.startDate)+field('Planned finish','endDate','date',p.endDate)+field('Planning effort (total hours, optional)','totalHours','number',val(p.totalMinutes),'min="0" max="16666" step="0.25"')+area('Reason','reason','','required maxlength="500"')+
 (result.history.length?'<details class="wide"><summary>Planning history</summary>'+table(['Version','Start','Finish','Effort','Reason'],result.history.map(r=>[r.version,esc(dateLabel(r.startDate)),esc(dateLabel(r.endDate)),h(r.totalMinutes),esc(r.reason)]))+'</details>':''),
 async f=>{await api(path,{method:'PUT',version:j.version,body:{startDate:f.startDate||null,endDate:f.endDate||null,totalMinutes:minutes(f.totalHours),reason:f.reason}});toast('Planning forecast updated');await refresh()},'Save plan');
}
async function reassign(j,refresh){
 const path='/jobs/'+j.id,choices=await api(path+'/assignment-candidates');
 modal('Reassign · '+j.reference,selectField('Creative Developer','developerId',[{value:'',label:'Unassigned'},...opts(choices.developers)],j.developerId||'')+area('Assignment reason','reason','','required maxlength="500"')+'<div class="wide muted">Remaining forecast follows the new developer. Historical time entries stay attributed to their original authors.</div>',async f=>{await api(path+'/assign',{method:'POST',version:j.version,body:{developerId:f.developerId||null,reason:f.reason}});toast('Developer reassigned');await refresh()},'Reassign');
}
function editDeadlines(j,refresh){
 modal('Deadlines · '+j.reference,field('First preview','previewDeadline','date',j.previewDeadline)+field('ACC test','accDeadline','date',j.accDeadline)+field('Delivery','deadline','date',j.deadline)+field('Go live','goLive','date',j.goLive)+area('Reason','reason','','required maxlength="500"'),async f=>{await api('/jobs/'+j.id,{method:'PATCH',version:j.version,body:{previewDeadline:f.previewDeadline||null,accDeadline:f.accDeadline||null,deadline:f.deadline||null,goLive:f.goLive||null,reason:f.reason}});toast('Deadlines updated');await refresh()},'Save deadlines');
}
