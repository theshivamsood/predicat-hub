import {state,$,$$,esc,api,safe,toast,field,area,modal,selectField,optionValues,table,empty,fmtDate,download} from './common.js';
const badge=(status)=>'<span class="badge '+(status==='pass'?'green':status==='fail'?'red':status==='warning'?'orange':'neutral')+'">'+esc(({pass:'Pass',fail:'Fail',warning:'Warning',missing:'Missing',optional:'Not run (optional)',not_configured:'Not configured'})[status]||status)+'</span>';
const checksHTML=checks=>(checks||[]).map(c=>'<div class="qa-check row between"><span><b>'+esc(c.name)+'</b>'+(c.target?' <small>'+esc(c.target)+'</small>':'')+'<small class="qa-detail">'+esc(c.detail)+'</small></span>'+badge(c.status==='not_configured'?'not_configured':c.passed?'pass':c.severity==='warning'?'warning':'fail')+'</div>').join('');
const profileText=ps=>ps?.map(p=>p.code+' v'+p.version).join(', ')||'HUB v1';
export function profileSelection(profiles){
 return '<div class="wide field"><label>QA, ACC & delivery targets (select 1–5)</label><div class="qa-target-options">'+profiles.map(p=>'<label class="qa-target-option"><input type="checkbox" name="qaRef" value="'+esc(p.code+'|'+p.version)+'" '+(p.code==='HUB'?'checked':'')+'><span><b>'+esc(p.name)+'</b><small>'+esc(p.code)+' v'+p.version+' · '+p.maxPackageKiB+' KiB · '+(p.requireRuntime?'Browser QA required':'Browser QA optional')+' · '+(p.delivery?.layout==='folders'?'Variant folders':'Variant ZIPs')+'</small></span></label>').join('')+'</div><small>These profile versions are frozen on the new job. Select only the actual delivery targets.</small></div>';
}
export function readProfileSelection(form){
 const vals=new FormData(form).getAll('qaRef');
 if(vals.length<1||vals.length>5)throw Error('Choose 1–5 QA targets.');
 return vals.map(s=>{const [code,v]=s.split('|');return {code,version:Number(v)}});
}
export function mountQaSettings(c,profiles,refresh){
 const host=document.createElement('section');host.className='panel';host.innerHTML='<div class="section-title"><div><h2>QA & delivery target profiles</h2><p>Versioned, workspace-controlled validation and packaging rules. Named targets are not certified until real platform samples are validated.</p></div><button id="addQaProfile" class="primary small">+ QA profile</button></div>'+table(['Target','Version','Package limit','Browser QA','Delivery layout','Delivery fallback',''],profiles.map(p=>[esc(p.name)+'<div class="meta">'+esc(p.code)+'</div>','v'+p.version,p.maxPackageKiB+' KiB'+(p.formatLimits.length?' · '+p.formatLimits.length+' overrides':''),p.requireRuntime?'Required':'Optional',p.delivery?.layout==='folders'?'Folders':'Variant ZIPs',esc(p.delivery?.fallback||'optional'),'<button class="secondary small" data-edit-qa="'+esc(p.code)+'">New version</button> <button class="ghost small" data-qa-history="'+esc(p.code)+'">History</button>']));
 c.querySelector('.stack')?.append(host);
 const editor=(p=null)=>modal(p?'New QA profile version':'Create QA profile',
 '<div class="wide notice info">Only new jobs use this version. Basic package safety checks cannot be disabled. Define actual verified requirements; no advertising-platform compliance is asserted.</div>'+
 (p?'<div class="wide muted">'+esc(p.code)+' · currently v'+p.version+'</div>':field('Target code (uppercase)','code','text','','required pattern="[A-Z][A-Z0-9_\\-]{0,29}"'))+
 field('Profile name','name','text',p?.name||'','required maxlength="100"')+field('Maximum expanded package (KiB)','maxPackageKiB','number',p?.maxPackageKiB||24576,'min="1" max="24576" required')+
 area('Format-specific limits (format=KiB, one per line)','formatLimits',(p?.formatLimits||[]).map(x=>x.format+'='+x.maxKiB).join('\n'))+
 area('Safe-zone margins in px (format=top,right,bottom,left)','safeZones',(p?.safeZones||[]).map(z=>z.format+'='+[z.top,z.right,z.bottom,z.left].join(',')).join('\n'))+
 field('HTML click identifier','clickTag','text',p?.clickTag||'clickTag','required')+field('Browser observation (milliseconds)','observeMs','number',p?.observeMs||1000,'min="250" max="10000" required')+
 '<div class="wide stack"><label class="row"><input type="checkbox" name="requireFallback" '+(p?.requireFallback?'checked':'')+'> Require matching static fallback for HTML</label><label class="row"><input type="checkbox" name="requireRuntime" '+(p?.requireRuntime?'checked':'')+'> Require successful live browser QA for every variant</label></div>'+
 '<div class="wide"><h3>Delivery rules</h3><div class="muted">Each selected target gets a ZIP. Creative entry names and relative asset paths stay unchanged.</div></div>'+
 selectField('Variant layout','deliveryLayout',[{value:'variantZip',label:'One ZIP per language / format'},{value:'folders',label:'One folder per language / format'}],p?.delivery?.layout||'variantZip')+
 field('Variant ZIP / folder name','variantNaming','text',p?.delivery?.variantNaming||'{language}_{format}','required maxlength="100"')+
 '<div class="wide muted">Use {language} and {format}; optional {job}, {version}, {target}. Names may contain letters, numbers, underscores and hyphens.</div>'+
 selectField('Static fallback export','deliveryFallback',[{value:'optional',label:'Include when available'},{value:'required',label:'Require uploaded / static fallback'},{value:'generateIfMissing',label:'Generate from successful live QA if missing'}],p?.delivery?.fallback||'optional')+
 field('Maximum fallback (KiB)','maxFallbackKiB','number',p?.delivery?.maxFallbackKiB||8192,'required min="1" max="8192"')+
 '<div class="wide notice info">Generated fallbacks use the exact candidate live QA end-frame PNG only, never a simulated run. They are marked in the delivery manifest. Actual platform specifications must be configured and independently verified.</div>',
 async f=>{const code=p?.code||f.code.toUpperCase(),formatLimits=f.formatLimits.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{if(!/^\d{2,4}x\d{2,4}\s*=\s*\d+$/.test(l))throw Error('Use one format=KiB limit per line, e.g. 300x250=150.');const [format,max]=l.split('=');return {format:format.trim(),maxKiB:Number(max)}});const safeZones=f.safeZones.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{if(!/^\d{2,4}x\d{2,4}\s*=\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*\d+$/.test(l))throw Error('Use format=top,right,bottom,left pixel margins, e.g. 300x250=10,10,10,10.');const [format,raw]=l.split('=');const [top,right,bottom,left]=raw.split(',').map(Number);return {format:format.trim(),top,right,bottom,left}});await api('/qa/profiles/'+encodeURIComponent(code),{method:'PUT',version:p?.version||0,body:{name:f.name,maxPackageKiB:Number(f.maxPackageKiB),formatLimits,safeZones,clickTag:f.clickTag,observeMs:Number(f.observeMs),requireFallback:!!f.requireFallback,requireRuntime:!!f.requireRuntime,delivery:{layout:f.deliveryLayout,variantNaming:f.variantNaming,fallback:f.deliveryFallback,maxFallbackKiB:Number(f.maxFallbackKiB)}}});toast('QA profile version saved');await refresh()},'Save profile');
 $('#addQaProfile',host).onclick=()=>editor();
 $$('[data-edit-qa]',host).forEach(b=>b.onclick=()=>editor(profiles.find(p=>p.code===b.dataset.editQa)));
 $$('[data-qa-history]',host).forEach(b=>b.onclick=safe(async()=>{const rows=await api('/qa/profiles/'+encodeURIComponent(b.dataset.qaHistory)+'/history');modal('QA profile version history', '<div class="wide">'+table(['Version','Name','Limit','Click identifier','Fallback','Runtime','Delivery'],rows.map(p=>['v'+p.version,esc(p.name),p.maxPackageKiB+' KiB',esc(p.clickTag),p.requireFallback?'Required':'Optional',p.requireRuntime?'Required':'Optional',esc((p.delivery?.layout||'variantZip')+' / '+(p.delivery?.fallback||'optional')+' / '+(p.delivery?.variantNaming||'{language}_{format}'))]))+'</div>',async()=>{},'Close')}));
}
export function renderQaReport(j,v,active='all',simulation=null){
 const qa=v.qa||[],runtime=v.runtime;
 const canRun=(j.permissionRoles?.['qa.perform']||[]).some(r=>['ProductionManager','Developer'].includes(r))&&(j.status==='InProgress'&&j.master_id===v.id||j.status==='AccTest'&&j.candidate_id===v.id);
 const rows=qa.filter(x=>active==='all'||x.lang+'|'+x.format===active);
 const evidence=(run)=>'<div class="row wrap">'+(run.has_initial?'<button class="secondary small" data-qa-image="'+esc(run.id)+'|initial">Initial screenshot</button>':'')+(run.has_final?'<button class="secondary small" data-qa-image="'+esc(run.id)+'|final">Final screenshot</button>':'')+'</div>';
 return '<section class="panel" style="margin-top:16px"><div class="section-title"><div><h2>Quality checks</h2><p>'+esc(profileText(j.qaProfiles))+' · Static validation on upload'+(runtime?' · Browser '+(runtime.required?'required':'optional'):'')+'</p></div>'+badge(!v.passed||runtime?.cells.some(c=>c.status==='fail')?'fail':!runtime||runtime.ready?'pass':'missing')+'</div>'+
 (runtime&&!runtime.ready?'<div class="notice info">A required or failed live browser check must be resolved before approval. Run each missing variant on an available local browser.</div>':'')+
 rows.map(x=>{
  const cell=runtime?.cells.find(c=>c.lang===x.lang&&c.format===x.format),runs=(runtime?.runs||[]).filter(r=>r.lang===x.lang&&r.format===x.format),p=x.lang+'|'+x.format;
  return '<div class="qa-report-card"><div class="row between"><b>'+esc(x.lang)+' / '+esc(x.format)+'</b>'+badge(x.passed?'pass':'fail')+'</div>'+checksHTML(x.checks)+
   (runtime?'<div class="qa-runtime"><div class="row between wrap"><div><h3>Browser QA</h3>'+badge(cell?.status||'missing')+'</div>'+(canRun?'<div class="row wrap"><button class="secondary small" data-run-qa="'+esc(p)+'">Run live QA</button>'+(simulation?'<button class="secondary small" data-run-sim-qa="'+esc(p)+'">Run at simulated time</button>':'')+'</div>':'')+'</div>'+
    (cell?.latest?checksHTML(cell.latest.checks)+evidence(cell.latest):'<small class="muted">No live browser run for this exact version and variant.</small>')+
    (runs.length?'<details><summary>Run history ('+runs.length+')</summary>'+runs.map(r=>'<div class="comment-card"><div class="row between"><span>'+esc(fmtDate(r.created_at))+' · '+esc(r.simulated_at||'Live')+'</span>'+badge(r.passed?'pass':'fail')+'</div>'+checksHTML(r.checks)+evidence(r)+'</div>').join('')+'</details>':'')+'</div>':'')+'</div>';
 }).join('')+'</section>';
}
export function bindQaReport(j,v,simulation,refresh){
 const bind=(selector,sim)=>$$(selector).forEach(b=>b.onclick=safe(async()=>{
  b.disabled=true;const original=b.textContent;b.textContent='Running…';
  try{const [lang,format]=(b.dataset.runQa||b.dataset.runSimQa).split('|');const result=await api('/jobs/'+j.id+'/versions/'+v.id+'/qa/run',{method:'POST',version:j.version,body:{lang,format,...(sim&&simulation?{simulatedAt:simulation}:{})}});toast(result.passed?'Browser QA passed':'Browser QA failed',!result.passed);await refresh()}finally{b.disabled=false;b.textContent=original}
 }));
 bind('[data-run-qa]',false);bind('[data-run-sim-qa]',true);
 $$('[data-qa-image]').forEach(b=>b.onclick=safe(async()=>{const [id,img]=b.dataset.qaImage.split('|');await download('/jobs/'+j.id+'/versions/'+v.id+'/qa/runs/'+id+'/'+img,'qa-'+id.slice(0,8)+'-'+img+'.png')}));
}
export function renderAccMatrix(j){
 const m=j.accMatrix||{cells:[],ready:false},total=m.cells.length,passed=m.cells.filter(c=>c.status==='pass').length;
 const editable=(j.permissionRoles?.['qa.perform']||[]).some(r=>['ProductionManager','Developer'].includes(r))&&j.status==='AccTest'&&!!j.candidate_id;
 const legacy=editable&&!m.required;
 return '<section class="panel"><div class="section-title"><div><h2>ACC validation matrix</h2><p>Exact candidate version · target × language × format</p></div>'+(total?badge(m.ready?'pass':m.cells.some(c=>c.status==='fail')?'fail':'missing'):'')+'</div>'+
 (total?'<div class="row between"><b>'+passed+' / '+total+' variant tests passed</b>'+(legacy?'<button class="secondary small" id="recordLegacyAcc">Legacy combined test</button>':'')+'</div><progress class="qa-progress" max="'+total+'" value="'+passed+'"></progress>'+(m.legacy?'<div class="notice info">Existing job uses a passing legacy combined test. Recording individual evidence requires completing the matrix.</div>':!m.ready?'<div class="notice info">Final submission is blocked until every required matrix cell has a passing result, and all mandatory QA checks pass.</div>':'')+table(['Target','Language','Format','Result','Test link / notes',...(editable?['Action']:[])],m.cells.map((c,i)=>[esc(c.target)+' v'+c.profileVersion,esc(c.lang),esc(c.format),badge(c.status),(c.latest?'<a href="'+esc(c.latest.url)+'" target="_blank" rel="noopener noreferrer">Open test</a>'+(c.latest.note?'<div class="meta">'+esc(c.latest.note)+'</div>':''):'—'),...(editable?['<button class="secondary small" data-acc-cell="'+i+'">'+(c.latest?'Retest':'Record test')+'</button>']:[])])):empty('Upload a complete localized candidate to create the required test matrix.'))+'</section>';
}
export function bindAccMatrix(j,refresh){
 const record=(cell=null)=>modal(cell?'Record ACC test · '+cell.target+' / '+cell.lang+' / '+cell.format:'Record legacy combined ACC test',
 field('Test URL','url','url',cell?.latest?.url||'','required')+selectField('Result','result',optionValues(['pass','fail']),cell?.latest?.result||'pass')+area('Test notes (required for failure)','note',cell?.latest?.note||''),async f=>{await api('/jobs/'+j.id+'/acc',{method:'POST',version:j.version,body:{url:f.url,result:f.result,note:f.note,...(cell?{target:cell.target,lang:cell.lang,format:cell.format,versionId:j.candidate_id}:{})}});toast('ACC evidence recorded');await refresh()},'Record evidence');
 $$('[data-acc-cell]').forEach(b=>b.onclick=()=>record(j.accMatrix.cells[Number(b.dataset.accCell)]));
 if($('#recordLegacyAcc'))$('#recordLegacyAcc').onclick=()=>record();
}
