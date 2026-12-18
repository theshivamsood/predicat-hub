import {esc,$,$$,safe} from './common.js';
const writableStudio=j=>(j.permissionRoles?.['creatives.upload']||[]).some(r=>['ProductionManager','Developer'].includes(r));
export function uploadPairs(j){
 const kind=j.status==='AccTest'?'candidate':'master',langs=kind==='master'?[j.master_lang]:j.languages.filter(l=>l!==j.master_lang);
 return {kind,pairs:langs.flatMap(lang=>j.formats.map(format=>({lang,format})))};
}
export function renderWorkflow(j){
 const g=j.workflowGuide;if(!g)return '';
 return '<section class="panel workflow-panel" aria-label="Job workflow"><ol class="workflow-steps">'+g.steps.map((s,i)=>'<li class="'+(g.cancelled?'':i<g.index?'done':i===g.index?'current':'')+'" '+(i===g.index&&!g.cancelled?'aria-current="step"':'')+'><span class="step-dot" aria-hidden="true">'+(!g.cancelled&&i<g.index?'✓':i+1)+'</span><span>'+esc(s)+'</span></li>').join('')+'</ol><div class="workflow-next"><div><div class="row wrap"><span class="badge '+(g.waiting?'orange':g.actor?'blue':'green')+'">'+(g.waiting?'Waiting for '+esc(g.actor):g.actor?'Next action':'Complete')+'</span></div><h2>'+esc(g.title)+'</h2><p>'+esc(g.description)+'</p></div>'+(g.cta?'<button class="primary" id="workflowNext" type="button" data-workflow-cta="'+esc(g.cta)+'">Continue: '+esc(g.title)+'</button>':'')+'</div></section>';
}
export function renderUploadArea(j){
 if(!writableStudio(j)||!['InProgress','AccTest'].includes(j.status))return '';
 const {kind,pairs}=uploadPairs(j);
 return '<section class="panel creative-upload-area"><div class="section-title"><div><h2>'+(kind==='master'?'Upload master creative':'Upload localized candidate')+'</h2><p>'+(kind==='master'?'Required master-language formats. Upload HTML, ZIP or a static image.':'The approved master is copied unchanged. Upload remaining variants.')+'</p></div><button class="primary small" id="previewUpload" type="button">'+(pairs.length?'Select creative files':'Create candidate from master')+'</button></div>'+
 (pairs.length?'<div class="row wrap">'+pairs.map(p=>'<span class="badge neutral">'+esc(p.lang+' / '+p.format)+'</span>').join('')+'</div><p class="muted">Choose files or drag and drop them into the matching variant slots. Uploading opens the preview and quality report.</p>':'<p class="muted">No additional language files are needed.</p>')+'</section>';
}
export function uploadFields(pairs){
 return pairs.map((p,i)=>'<div class="field wide"><label for="file'+i+'">'+esc(p.lang+' / '+p.format)+'</label><div class="creative-drop" data-drop-slot="'+i+'"><input id="file'+i+'" type="file" name="file'+i+'" accept=".html,.htm,.zip,.png,.jpeg,.jpg,.gif,.webp" required><span class="muted" data-file-label>Drop one file here or use the file picker</span></div></div>').join('');
}
export function bindDropSlots(form){
 $$('[data-drop-slot]',form).forEach(slot=>{
  const input=$('input',slot),label=$('[data-file-label]',slot);
  const update=()=>{label.textContent=input.files.length?input.files[0].name:'Drop one file here or use the file picker';slot.classList.toggle('has-file',input.files.length>0)};
  input.addEventListener('change',update);
  for(const name of ['dragenter','dragover'])slot.addEventListener(name,e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';slot.classList.add('drag-active')});
  slot.addEventListener('dragleave',()=>slot.classList.remove('drag-active'));
  slot.addEventListener('drop',e=>{e.preventDefault();slot.classList.remove('drag-active');if(e.dataTransfer.files.length!==1){label.textContent='Drop exactly one package for this variant.';return}const transfer=new DataTransfer();transfer.items.add(e.dataTransfer.files[0]);input.files=transfer.files;update()});
 });
}
