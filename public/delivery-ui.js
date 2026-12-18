import {esc,api,$$,safe,toast,download,table,empty,modal,confirmModal,fmtDate} from './common.js';
const isStudio=j=>j.roles.some(r=>['ProductionManager','Developer'].includes(r));
const mayShare=j=>j.workflow==='ThreeParty'&&j.permissionRoles?.['creatives.share']?.includes('OrderingCustomer');
const layout=v=>v==='folders'?'Variant folders':'Variant ZIPs';
export function deliveryReadiness(j){
 const d=j.deliveryReadiness;if(!d)return '';
 return '<section class="panel"><div class="section-title"><div><h2>Delivery preparation</h2><p>Frozen target rules for this exact candidate. Exports become available only after final approval.</p></div><span class="badge '+(d.ready?'green':'orange')+'">'+(d.ready?'Ready':'Action required')+'</span></div>'+
 (d.issues.length?'<div class="notice info">'+d.issues.map(x=>'<div>'+esc(x)+'</div>').join('')+'</div>':'')+
 table(['Target','Variant','Package name','Fallback'],d.plans.flatMap(p=>p.variants.map(v=>[esc(p.target)+' v'+p.profileVersion,esc(v.lang+' / '+v.format),esc(v.name)+(p.layout==='variantZip'?'.zip':''),v.fallback?esc(v.fallback.filename)+'<div class="meta">'+esc(v.fallback.origin)+'</div>':'Not included'])))+'</section>';
}
export function lockedReleases(j){
 return '<section class="panel"><div class="section-title"><div><h2>Locked releases</h2><p>Packages contain immutable approved files, frozen target rules and checksums.</p></div></div>'+
 (j.releases.length?j.releases.map(r=>'<div class="comment-card" style="margin-top:12px"><div class="row between"><div><h3>Release '+esc(r.id.slice(0,8))+'</h3><small>'+esc(fmtDate(r.created_at))+' · '+r.manifest.length+' approved files · '+esc(r.hash.slice(0,12))+'…</small></div><span class="badge green">'+(r.delivered_at?'Delivered':'Locked')+'</span></div>'+
 (r.packages?.length?table(['Target','Layout','Variants','Fallbacks','Package'],r.packages.map(p=>[esc(p.target)+' v'+p.profileVersion,layout(p.layout),p.variants,p.fallbacks+(p.generated?' · '+p.generated+' generated':''),'<button class="secondary small" data-download-target="'+esc(r.id+'|'+p.target)+'">Download '+esc(p.target)+' ZIP</button>'])):'<div class="muted">Original release layout (pre-V8.3.5).</div>')+
 '<div class="row wrap"><button class="primary small" data-download-release="'+esc(r.id)+'">'+(r.packages?.length?'Download all targets':'Download ZIP')+'</button>'+
 (isStudio(j)?'<button class="secondary small" data-export-history="'+esc(r.id)+'">Export history</button>':'')+
 (mayShare(j)&&r.delivered_at?(r.customerShared?'<span class="badge green">Shared with end client</span><button class="secondary small" data-revoke-release="'+esc(r.id)+'">Revoke delivery share</button>':'<button class="secondary small" data-share-release="'+esc(r.id)+'">Share with end client</button>'):'')+'</div></div>').join(''):empty('Final ACC approval will create a locked release.'))+'</section>';
}
export function bindDelivery(j,refresh){
 const path='/jobs/'+j.id+'/releases/';
 const handleDownload=(selector,fn)=>$$(selector).forEach(b=>b.onclick=safe(async()=>{b.disabled=true;try{await fn(b);toast('Export downloaded')}finally{b.disabled=false}}));
 handleDownload('[data-download-release]',b=>download(path+b.dataset.downloadRelease+'/download'));
 handleDownload('[data-download-target]',b=>{const [id,target]=b.dataset.downloadTarget.split('|');return download(path+id+'/targets/'+encodeURIComponent(target)+'/download')});
 $$('[data-export-history]').forEach(b=>b.onclick=safe(async()=>{const rows=await api(path+b.dataset.exportHistory+'/exports');modal('Immutable export history','<div class="wide">'+(rows.length?table(['Target','Attempt','Filename','SHA-256','Date'],rows.map(r=>[esc(r.target==='*'?'All targets':r.target),r.attempt,esc(r.filename),'<code title="'+esc(r.sha256)+'">'+esc(r.sha256.slice(0,16))+'…</code>',esc(new Date(r.created_at).toLocaleString())])):empty('No exports recorded.'))+'</div>',async()=>{},'Close')}));
 for(const [selector,action,question] of [['[data-share-release]','share','Grant the end client access to this delivered release?'],['[data-revoke-release]','revoke','Revoke the end client’s access to this delivered release? Previously downloaded copies cannot be recalled.']])$$(selector).forEach(b=>b.onclick=()=>confirmModal(action==='share'?'Share delivery':'Revoke delivery share',question,async()=>{await api(path+(b.dataset.shareRelease||b.dataset.revokeRelease)+'/'+action,{method:'POST',body:{},version:j.version});toast(action==='share'?'Delivery shared':'Delivery share revoked');await refresh()}));
}
