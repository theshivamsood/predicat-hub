import {state,$,$$,esc,assetURL,empty,toast} from './common.js';
import {wallTime,zonedInstant} from './review-time.js';
import {renderQaReport} from './qa-ui.js';
const keyFor=a=>a.lang+'|'+a.format;
export function variants(v){
 return [...Map.groupBy(v?.manifest||[],keyFor)].map(([key,files])=>({key,files,entry:files.find(f=>f.filename==='index.html')||files.find(f=>/^index\.(png|jpe?g|gif|webp)$/.test(f.filename))}));
}
export const isAnchored=c=>typeof c.x==='number'&&typeof c.y==='number'&&Number.isFinite(c.x)&&Number.isFinite(c.y);
export const canAnnotate=(j,vid)=>j.commentableVersionIds?.includes(vid)??false;
export function reviewState(j){
 const key=[state.tenant,state.me?.user.id,j.id].join('/');
 if(state.review?.key!==key){state.review={key,compareId:'',simulation:null,timezone:'UTC',safe:false,insets:{},safeFormat:'all',selectedPin:null,placing:null,split:50,feedbackVersion:'all',feedbackPair:'all',feedbackStatus:'all',...(state.reviewRoute||{})};state.reviewRoute=null;}
 return state.review;
}
const pairText=k=>k.replace('|',' / ');
const entryUrl=(j,v,e,simulation)=>assetURL('/jobs/'+j.id+'/versions/'+v.id+'/preview/'+encodeURIComponent(e.lang)+'/'+encodeURIComponent(e.format)+'/'+encodeURIComponent(e.filename))+(simulation&&e.filename==='index.html'?'?simulateAt='+encodeURIComponent(simulation):'');
const dateLabel=s=>s?s.replace('T',' ').slice(0,19)+' UTC':'Live time';
const status=c=>c.moderation==='rejected'?'rejected':c.moderation==='pending'?'pending':c.state;
const statusBadge=c=>'<span class="badge '+(status(c)==='resolved'?'green':status(c)==='rejected'?'red':status(c)==='pending'?'orange':'neutral')+'">'+esc(status(c))+'</span>';
const options=(items,selected)=>items.map(([value,label])=>'<option value="'+esc(value)+'" '+(value===selected?'selected':'')+'>'+esc(label)+'</option>').join('');
const formatName=(v,e,suffix='')=>e.lang+' '+e.format+suffix;
function asset(j,v,e,simulation,suffix=''){
 const [w,h]=e.format.split('x').map(Number),src=entryUrl(j,v,e,simulation);
 return e.filename==='index.html'?'<iframe title="'+esc(formatName(v,e,suffix))+'" sandbox="allow-scripts" src="'+esc(src)+'" width="'+w+'" height="'+h+'"></iframe>':'<img alt="'+esc(formatName(v,e,suffix))+'" src="'+esc(src)+'" width="'+w+'" height="'+h+'" style="width:'+w+'px;height:'+h+'px">';
}
function pinned(j,v,p,r){
 const notes=j.comments.filter(c=>c.version_id===v.id&&keyFor(c)===p.key);
 const anchors=notes.filter(isAnchored);
 return {notes,anchors,markers:anchors.map((c,i)=>'<button type="button" class="review-pin '+(status(c)==='resolved'?'resolved ':'')+(c.id===r.selectedPin?'selected':'')+'" style="left:'+Math.max(0,Math.min(100,c.x*100))+'%;top:'+Math.max(0,Math.min(100,c.y*100))+'%" data-review-pin="'+esc(c.id)+'" aria-label="Feedback pin '+(i+1)+'">'+(i+1)+'</button>').join('')};
}
export function manifestDiff(before,after){
 const a=new Map(before.map(f=>[f.filename,f.hash])),b=new Map(after.map(f=>[f.filename,f.hash]));
 return [...new Set([...a.keys(),...b.keys()])].sort().map(name=>({name,kind:!a.has(name)?'Added':!b.has(name)?'Removed':a.get(name)!==b.get(name)?'Changed':'Unchanged',before:a.get(name),after:b.get(name)}));
}
function fileDiff(old,p){
 const rows=manifestDiff(old.files,p.files),changed=rows.filter(x=>x.kind!=='Unchanged'),counts=['Added','Removed','Changed'].map(k=>changed.filter(x=>x.kind===k).length+' '+k.toLowerCase()).join(' · ');
 return '<details class="review-diff"><summary>File changes · '+esc(counts)+'</summary>'+(changed.length?'<ul>'+changed.map(x=>'<li><span class="badge '+(x.kind==='Added'?'green':x.kind==='Removed'?'red':'orange')+'">'+esc(x.kind)+'</span> <b>'+esc(x.name)+'</b><small>'+esc(x.before?.slice(0,12)||'—')+' → '+esc(x.after?.slice(0,12)||'—')+'</small></li>').join('')+'</ul>':'<p class="muted">Identical file hashes.</p>')+'</details>';
}
function previewCard(j,v,p,earlier,r){
 const e=p.entry;if(!e)return '<div class="notice">Missing entry point for '+esc(pairText(p.key))+'.</div>';
 const [w,h]=e.format.split('x').map(Number);
 const oldPair=earlier&&variants(earlier).find(x=>x.key===p.key),old=oldPair?.entry;
 const compare=!!old,notes=pinned(j,v,p,r),placing=r.placing===p.key&&!earlier;
 const inset=r.insets[e.format]??r.insets.all??8;
 const selected=notes.anchors.find(c=>c.id===r.selectedPin);
 return '<article class="creative-preview review-card"><div class="creative-meta row between"><span><b>'+esc(e.format)+'</b> · '+esc(e.lang)+'</span><span class="badge neutral">'+notes.notes.length+' feedback</span></div>'+
 (earlier?'<div class="compare-legend">'+(compare?'<span>Before · v'+earlier.number+'</span><span>After · v'+v.number+'</span>':'<span>No matching variant in v'+earlier.number+'</span>')+'</div>':'')+
 '<div class="preview-stage review-stage"><div class="review-canvas" style="--native-width:'+w+'px;aspect-ratio:'+w+'/'+h+';--split:'+r.split+'%" data-native-width="'+w+'">'+
 (compare?'<div class="review-frame review-before">'+asset(j,earlier,old,r.simulation,' before v'+earlier.number)+'</div>':'')+
 '<div class="review-frame '+(compare?'review-after':'')+'">'+asset(j,v,e,r.simulation)+'</div>'+
 '<div class="safe-overlay review-safe" '+(r.safe?'':'hidden')+' style="inset:'+inset+'%"></div>'+
 (!earlier?'<div class="review-pin-layer">'+notes.markers+'</div>':'')+
 (compare?'<div class="review-wipe" data-wipe-handle aria-hidden="true"><span>‹ ›</span></div>':'')+
 (placing?'<button class="pin-surface" type="button" data-place-pin="'+esc(p.key)+'" aria-label="Place comment pin (keyboard: center)">Click a point to pin feedback</button>':'')+
 '</div></div>'+
 (compare?'<div class="comparison-control"><label>Reveal before / after <input aria-label="Comparison slider '+esc(pairText(p.key))+'" type="range" min="0" max="100" step="5" value="'+r.split+'" data-compare-slider></label></div>':'')+
 (compare?fileDiff(oldPair,p):'')+
 (r.simulation&&e.filename!=='index.html'?'<div class="review-note">Static image — time simulation does not apply.</div>':'')+
 '<div class="creative-meta row wrap">'+(!earlier&&canAnnotate(j,v.id)?'<button class="secondary small" data-review-comment="'+esc(p.key)+'">Comment</button><button class="'+(placing?'primary':'secondary')+' small" data-pin-mode="'+esc(p.key)+'">'+(placing?'Cancel pin':'Pin comment')+'</button>':'')+
 (notes.notes.length?'<button class="ghost small" data-pair-feedback="'+esc(p.key)+'">View feedback</button>':'')+'</div>'+
 (!earlier&&selected?'<div class="pin-detail"><div class="row between"><b>'+esc(selected.author_name)+'</b>'+statusBadge(selected)+'</div><p class="preline">'+esc(selected.body)+'</p><small>'+esc(selected.audience)+' · '+esc(dateLabel(selected.simulated_at))+'</small><button class="ghost small" data-pair-feedback="'+esc(p.key)+'">Open feedback</button></div>':'')+'</article>';
}
export function renderReview(j){
 const r=reviewState(j),versions=j.versions||[],selected=versions.find(v=>v.id===state.previewVersion)||versions[0];
 state.previewVersion=selected?.id;
 if(!selected)return '<div class="panel">'+empty('No creative version is available yet.')+'</div>';
 const pairs=variants(selected);
 if(!pairs.some(p=>p.key===state.previewPair))state.previewPair='all';
 const active=state.previewPair;
 const earlier=versions.find(v=>v.id===r.compareId&&v.number<selected.number);
 if(!earlier)r.compareId='';
 if(r.safeFormat!=='all'&&!pairs.some(p=>p.entry?.format===r.safeFormat))r.safeFormat='all';
 const selectedFormats=[...new Set(pairs.map(p=>p.entry?.format).filter(Boolean))];
 const zones=[...new Set(['UTC',j.policySnapshot?.timezone,Intl.DateTimeFormat().resolvedOptions().timeZone,'Europe/Brussels'].filter(Boolean))];
 const timestamp=wallTime(new Date(r.simulation||Date.now()),r.timezone);
 const current=j.reviewTargetVersionId===selected.id;
 const versionInfo='Version '+selected.number+' · '+esc(selected.kind)+(current?' · Current review version':'');
 return '<section class="panel review-panel"><div class="section-title"><div><h2>Creative preview</h2><p class="muted">'+versionInfo+'</p></div><button id="reviewReplay" class="secondary small">Replay previews</button></div>'+
 '<div class="review-toolbar"><label>Version<select id="previewVersion" aria-label="Version">'+options(versions.map(v=>[v.id,'v'+v.number+' / '+v.kind+(v.passed?' · QA passed':' · QA failed')]),selected.id)+'</select></label>'+
 '<label>Format & language<select id="previewPair" aria-label="Creative pair">'+options([['all','All formats & languages'],...pairs.map(p=>[p.key,pairText(p.key)])],active)+'</select></label>'+
 '<label>Compare with<select id="reviewCompare" aria-label="Compare with">'+options([['','No comparison'],...versions.filter(v=>v.number<selected.number).map(v=>[v.id,'v'+v.number+' / '+v.kind])],r.compareId)+'</select></label>'+
 '<button id="safeZone" class="secondary small" aria-pressed="'+r.safe+'">Safe zone</button></div>'+
 '<form class="review-time" id="reviewTime"><label>Simulated date & time<input type="datetime-local" id="simulationTime" aria-label="Simulated date & time" value="'+esc(timestamp)+'" min="2000-01-01T00:00:00" max="2100-12-31T23:59:59" step="1" required></label><label>Timezone<select id="simulationZone" aria-label="Simulation timezone">'+options(zones.map(z=>[z,z]),r.timezone)+'</select></label><button type="submit" class="secondary small">Simulate</button><button id="resetSimulation" type="button" class="ghost small" '+(r.simulation?'':'disabled')+'>Reset time</button></form>'+
 (r.simulation?'<div class="notice info" role="status">Simulation active · '+esc(dateLabel(r.simulation))+' (clock advances from this point). Uploaded assets and approvals are unchanged. Reset to live time before approval.</div>':'')+
 (r.safe?'<div class="review-toolbar safe-settings"><label>Safe zone for<select id="safeFormat">'+options([['all','All formats'],...selectedFormats.map(f=>[f,f])],r.safeFormat)+'</select></label><label>Margin (%)<input id="safeInset" type="number" min="0" max="40" step="1" value="'+(r.insets[r.safeFormat]??r.insets.all??8)+'"></label><button id="applySafeZone" class="secondary small">Apply margin</button><small>Review overlay only; not a platform compliance check.</small></div>':'')+
 (earlier?'<div class="notice info">Comparing matching variants from v'+earlier.number+' and v'+selected.number+'. Turn off comparison to place or view pins.</div>':'')+
 '<div class="creative-grid review-grid">'+pairs.filter(p=>active==='all'||p.key===active).map(p=>previewCard(j,selected,p,earlier,r)).join('')+'</div></section>'+
 renderQaReport(j,selected,active,r.simulation);
}
let sizeObserver;
export function disconnectReview(){sizeObserver?.disconnect();sizeObserver=null}
function sizeCanvases(){
 disconnectReview();
 sizeObserver=new ResizeObserver(entries=>{for(const entry of entries){const el=entry.target;el.style.setProperty('--review-scale',String(entry.contentRect.width/Number(el.dataset.nativeWidth)))}});
 for(const el of $$('.review-canvas')){el.style.setProperty('--review-scale',String(el.clientWidth/Number(el.dataset.nativeWidth)));sizeObserver.observe(el)}
}
export function bindReview(j,{rerender,comment,feedback}){
 if(!$('#previewVersion'))return;
 const r=reviewState(j);
 sizeCanvases();
 $('#reviewReplay').onclick=()=>rerender();
 $('#previewVersion').onchange=e=>{state.previewVersion=e.target.value;state.previewPair='all';r.compareId='';r.selectedPin=null;r.placing=null;rerender()};
 $('#previewPair').onchange=e=>{state.previewPair=e.target.value;r.placing=null;r.selectedPin=null;rerender()};
 $('#reviewCompare').onchange=e=>{r.compareId=e.target.value;r.placing=null;r.selectedPin=null;rerender()};
 $('#safeZone').onclick=()=>{r.safe=!r.safe;rerender()};
 $('#reviewTime').onsubmit=e=>{e.preventDefault();const field=$('#simulationTime');if(!field.reportValidity())return;try{r.simulation=zonedInstant(field.value,$('#simulationZone').value);r.timezone=$('#simulationZone').value;r.placing=null;rerender()}catch(err){toast(err.message,true)}};
 $('#resetSimulation').onclick=()=>{r.simulation=null;r.placing=null;rerender()};
 if($('#safeFormat'))$('#safeFormat').onchange=e=>{r.safeFormat=e.target.value;$('#safeInset').value=r.insets[r.safeFormat]??r.insets.all??8};
 if($('#applySafeZone'))$('#applySafeZone').onclick=()=>{const el=$('#safeInset');if(!el.reportValidity())return;const n=Number(el.value);if(!Number.isFinite(n)||n<0||n>40)return toast('Enter a margin from 0 to 40%.',true);if(r.safeFormat==='all')r.insets={all:n};else r.insets[r.safeFormat]=n;rerender()};
 const updateSplit=n=>{r.split=Math.max(0,Math.min(100,n));$$('[data-compare-slider]').forEach(x=>x.value=r.split);$$('.review-canvas').forEach(x=>x.style.setProperty('--split',r.split+'%'))};
 $$('[data-compare-slider]').forEach(el=>el.oninput=e=>updateSplit(Number(e.target.value)));
 $$('[data-wipe-handle]').forEach(el=>{const move=e=>{const bounds=el.parentElement.getBoundingClientRect();updateSplit(Math.round((e.clientX-bounds.left)/bounds.width*20)*5)};el.onpointerdown=e=>{e.preventDefault();el.setPointerCapture(e.pointerId);move(e)};el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))move(e)}});

 $$('[data-pin-mode]').forEach(b=>b.onclick=()=>{r.placing=r.placing===b.dataset.pinMode?null:b.dataset.pinMode;r.selectedPin=null;rerender();if(r.placing)$('[data-place-pin]')?.focus()});
 $$('[data-place-pin]').forEach(b=>b.onclick=e=>{const bounds=b.getBoundingClientRect();const clamp=n=>Math.max(0,Math.min(1,n));const anchor=e.detail===0?{x:.5,y:.5}:{x:clamp((e.clientX-bounds.left)/bounds.width),y:clamp((e.clientY-bounds.top)/bounds.height)};r.placing=null;rerender();comment(b.dataset.placePin,anchor)});
 $$('[data-review-comment]').forEach(b=>b.onclick=()=>comment(b.dataset.reviewComment,null));
 $$('[data-review-pin]').forEach(b=>b.onclick=()=>{const c=j.comments.find(c=>c.id===b.dataset.reviewPin);if(!c)return;r.selectedPin=c.id;r.simulation=c.simulated_at||null;r.placing=null;rerender();$('.pin-detail')?.scrollIntoView({block:'nearest'})});
 $$('[data-pair-feedback]').forEach(b=>b.onclick=()=>{r.feedbackVersion=state.previewVersion;r.feedbackPair=b.dataset.pairFeedback;r.feedbackStatus='all';feedback()});
}
export function renderFeedback(j,card){
 const r=reviewState(j),versions=j.versions||[];
 if(r.feedbackVersion!=='all'&&!versions.some(v=>v.id===r.feedbackVersion))r.feedbackVersion='all';
 const visibleVersions=r.feedbackVersion==='all'?versions:versions.filter(v=>v.id===r.feedbackVersion);
 const keys=[...new Set(visibleVersions.flatMap(v=>variants(v).map(p=>p.key)))];
 if(r.feedbackPair!=='all'&&!keys.includes(r.feedbackPair))r.feedbackPair='all';
 const rows=j.comments.filter(c=>(r.feedbackVersion==='all'||c.version_id===r.feedbackVersion)&&(r.feedbackPair==='all'||keyFor(c)===r.feedbackPair)&&(r.feedbackStatus==='all'||status(c)===r.feedbackStatus));
 const canPost=visibleVersions.some(v=>canAnnotate(j,v.id));
 const canDispatch=j.permissionRoles?.['creatives.review']?.includes('OrderingCustomer')&&['CustomerApproval','EndClientApproval','FinalApproval'].includes(j.status);
 return '<div class="panel"><div class="section-title"><h2>Feedback</h2><div class="row">'+(canPost?'<button class="secondary small" id="addComment">+ Comment</button>':'')+(canDispatch?'<button class="primary small" id="dispatchFeedback">Dispatch feedback</button>':'')+'</div></div>'+
 '<div class="review-toolbar"><label>Version<select id="feedbackVersion" aria-label="Feedback version">'+options([['all','All versions'],...versions.map(v=>[v.id,'v'+v.number])],r.feedbackVersion)+'</select></label><label>Format & language<select id="feedbackPair" aria-label="Feedback creative pair">'+options([['all','All formats & languages'],...keys.map(k=>[k,pairText(k)])],r.feedbackPair)+'</select></label><label>Status<select id="feedbackStatus" aria-label="Feedback status">'+options([['all','All statuses'],['open','Open'],['pending','Pending moderation'],['dispatched','Dispatched'],['resolved','Resolved'],['rejected','Rejected']],r.feedbackStatus)+'</select></label><span class="muted">'+rows.length+' of '+j.comments.length+' comments</span></div>'+
 '<div class="stack">'+(rows.length?rows.map(c=>card(c,versions.find(v=>v.id===c.version_id))).join(''):empty('No feedback matches these filters.'))+'</div></div>';
}
export function bindFeedback(j,{reload,showPreview}){
 const r=reviewState(j);
 for(const [id,key] of [['feedbackVersion','feedbackVersion'],['feedbackPair','feedbackPair'],['feedbackStatus','feedbackStatus']])if($('#'+id))$('#'+id).onchange=e=>{r[key]=e.target.value;if(key==='feedbackVersion')r.feedbackPair='all';reload()};
 $$('[data-view-pin]').forEach(b=>b.onclick=()=>{const c=j.comments.find(c=>c.id===b.dataset.viewPin);if(!c)return;state.previewVersion=c.version_id;state.previewPair=keyFor(c);r.compareId='';r.simulation=c.simulated_at||null;r.placing=null;r.selectedPin=isAnchored(c)?c.id:null;showPreview()});
}
