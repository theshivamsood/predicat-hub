import {posix} from 'node:path';
import {Script} from 'node:vm';
import {HUB_PROFILE} from './qa-policy.js';
const image=a=>a?.mime.startsWith('image/');
const txt=a=>Buffer.from(a.bytes).toString('utf8');
const itemBytes=a=>Buffer.from(a.bytes);
export function dimensions(a){
 const b=itemBytes(a);try{
  if(a.mime==='image/png'&&b.length>=24&&b.toString('ascii',12,16)==='IHDR')return [b.readUInt32BE(16),b.readUInt32BE(20)];
  if(a.mime==='image/gif'&&b.length>=10)return [b.readUInt16LE(6),b.readUInt16LE(8)];
  if(a.mime==='image/jpeg'){
   let i=2;while(i+3<b.length){if(b[i++]!==255)return null;while(b[i]===255)i++;const m=b[i++];if(m===0xda||m===0xd9)break;if(m===0x01||m>=0xd0&&m<=0xd7)continue;const n=b.readUInt16BE(i);if(n<2||i+n>b.length)break;
    if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(m)&&n>=7)return [b.readUInt16BE(i+5),b.readUInt16BE(i+3)];i+=n}
  }
  if(a.mime==='image/webp'&&b.length>=30){
   const kind=b.toString('ascii',12,16);if(kind==='VP8X')return [1+b.readUIntLE(24,3),1+b.readUIntLE(27,3)];
   if(kind==='VP8 '&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a)return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
   if(kind==='VP8L'&&b[20]===0x2f){const bits=b.readUInt32LE(21);return [1+(bits&0x3fff),1+((bits>>>14)&0x3fff)]}
  }
 }catch{}return null;
}
const fmt=a=>dimensions(a)?.join('x')||'unreadable';
const byPattern=(s,re)=>[...s.matchAll(re)].map(m=>m[1]??m[2]??m[3]).filter(Boolean);
const attr=(tag,k)=>tag.match(new RegExp(String.raw`(?:^|\s)${k}\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))`,'i'))?.slice(1).find(x=>x!==undefined);
// Static local references are a conservative lint, independently of profile settings.
function references(a){
 const s=txt(a).replace(/<!--[\s\S]*?-->/g,'').replace(/\/\*[\s\S]*?\*\//g,'');
 const list=[];
 if(a.mime.startsWith('text/html')){
  for(const tag of s.matchAll(/<([a-z][\w:-]*)\b[^>]*>/gi)){
   const raw=tag[0],name=tag[1].toLowerCase();
   for(const k of ['src','href','poster']){const value=attr(raw,k);if(value)list.push(value)}
   const srcset=attr(raw,'srcset');if(srcset&&!srcset.trim().startsWith('data:'))for(const v of srcset.split(','))list.push(v.trim().split(/\s+/)[0]);
  }
 }
 if(a.mime.startsWith('text/css')||a.mime.startsWith('text/html')){
  list.push(...byPattern(s,/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)/gi));
  list.push(...byPattern(s,/@import\s*(?:"([^"]*)"|'([^']*)')/gi));
 }
 // Detect literal imports and conventional resource declarations in local JS; runtime QA catches dynamic requests.
 if(a.mime.startsWith('application/javascript')||a.mime.startsWith('text/html')){
  list.push(...byPattern(s,/(?:\bimport\s*(?:[^;\n]*?\sfrom\s*)?|\bimport\(\s*|\bfetch\(\s*|\bimportScripts\(\s*|\bnew\s+(?:WebSocket|EventSource)\(\s*)["']([^"']+)["']/g));
  list.push(...byPattern(s,/\b(?:src|href)\s*=\s*["']((?:https?:|\/\/)[^"']+)["']/gi));
 }
 return list.map(x=>x.trim()).filter(Boolean);
}
function localReference(from,value,files){
 if(value[0]==='#'||/^data:/i.test(value))return {ok:true};
 if(/^(?:[a-z][a-z\d+.-]*:|\/|\\)/i.test(value))return {ok:false,external:true};
 let path;try{path=decodeURIComponent(value.split(/[?#]/)[0]);}catch{return {ok:false}};
 if(!path||path.includes('\\')||path.includes('\0')||path.startsWith('/')||/^[a-z][a-z\d+.-]*:/i.test(path))return {ok:false,external:true};
 const name=posix.normalize(posix.join(posix.dirname(from),path));
 return {ok:!name.startsWith('../')&&name!=='..'&&files.has(name),external:name.startsWith('../')||name==='..'};
}
function classicScripts(items,html){
 const scripts=[];
 for(const a of items.filter(a=>a.mime.startsWith('application/javascript'))){const code=txt(a);if(!/(?:^|[;\n])\s*(?:import\s+(?!\()|export\s+)/m.test(code))scripts.push({name:a.filename,code})}
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){const type=attr(m[1],'type');if(!attr(m[1],'src')&&(!type||/^(?:text|application)\/(?:java|ecma)script$/i.test(type)))scripts.push({name:'index.html inline',code:m[2]})}
 return scripts;
}
export function checkPackage(items,format,type,profiles=[HUB_PROFILE]){
 const checks=[],add=(name,passed,detail,severity='error',target=null)=>checks.push({name,passed:!!passed,detail,severity,target});
 const entry=items.find(a=>a.filename==='index.html')||items.find(a=>/^index\.(png|jpe?g|gif|webp)$/.test(a.filename));
 const total=items.reduce((sum,a)=>sum+a.size,0),html=entry?.mime.startsWith('text/html')?txt(entry):'';
 const sources=items.filter(a=>/^(text\/|application\/javascript)/.test(a.mime)),names=new Set(items.map(a=>a.filename));
 add('Entry point',!!entry,'Root index.html or static index image required.');
 add('Package safety ceiling',total<=24*1024*1024,'Expanded bytes: '+total+' / '+24*1024*1024);
 const missing=[],external=[];
 for(const a of sources)for(const value of references(a)){const check=localReference(a.filename,value,names);if(!check.ok)(check.external?external:missing).push(a.filename+': '+value.slice(0,160))}
 add('External resources',!external.length,external.length?external.slice(0,8).join('; '):'No external or root-escaping resource references detected.');
 add('Local assets',!missing.length,missing.length?missing.slice(0,8).join('; '):'Referenced local files exist (static scan).');
 if(html){
  const tags=[...html.matchAll(/<meta\b[^>]*>/gi)].map(m=>m[0]).filter(tag=>attr(tag,'name')?.toLowerCase()==='ad.size');
  const [w,h]=format.split('x'),expected=tags.length===1&&new RegExp('(?:^|[,;\\s])width\\s*=\\s*'+w+'(?:$|[,;\\s])','i').test(attr(tags[0],'content')||'')&&new RegExp('(?:^|[,;\\s])height\\s*=\\s*'+h+'(?:$|[,;\\s])','i').test(attr(tags[0],'content')||'');
  add('ad.size',expected,'Exactly one matching meta ad.size: width='+w+',height='+h);
  add('Active embeds',!items.filter(a=>a.mime.startsWith('text/html')).some(a=>/<\s*(?:iframe|object|embed|form|base)\b|http-equiv\s*=\s*["']?refresh/i.test(txt(a))),'Active embeds, forms, document base and meta refresh are prohibited.');
  const syntax=[];for(const s of classicScripts(items,html)){try{new Script(s.code,{filename:s.name})}catch(e){syntax.push(s.name+': '+String(e.message).slice(0,180))}}
  add('JavaScript syntax',!syntax.length,syntax.length?syntax.join('; '):'Classic JavaScript parsed without execution; module/runtime behavior needs browser QA.');
  const literal=sources.some(a=>/\bnew\s+Date\s*\(\s*["']\d{4}-\d{2}-\d{2}/.test(txt(a)));
  add('Hardcoded dates',!literal,literal?'Date literal detected. Verify whether a test override or intended phase boundary.':'No ISO date literals detected by this heuristic.','warning');
 }else if(entry){
  add('Static creative',image(entry),'Image required.');add('Dimensions',fmt(entry)===format,'Expected '+format+'; actual '+fmt(entry));add('Creative type',type==='Static','An animated/HTML5 job requires HTML entry point.');
 }
 const fb=items.find(a=>/^fallback\.(png|jpe?g|gif)$/i.test(a.filename));
 const sourceText=sources.map(txt).join('\n');
 for(const p of profiles){
  const max=(p.formatLimits.find(x=>x.format===format)?.maxKiB??p.maxPackageKiB)*1024;
  add('Package weight',total<=max,total+' expanded bytes / '+max+' configured bytes','error',p.code);
  if(html){
   const identifier=p.clickTag.replace(/[$]/g,'\\$');
   const found=new RegExp('(?:\\b(?:var|let|const)\\s+|\\bwindow\\s*\\.\\s*|(?:^|[^\\w$]))'+identifier+'(?=\\s*[=;,:)]|\\s*$)','m').test(sourceText);
   add('Click handling',type==='CSS'||found,'Expected configured identifier '+p.clickTag+' (static declaration/assignment lint).','error',p.code);
   if(p.requireFallback||fb)add('Static fallback',!!fb&&fmt(fb)===format,fb?'Expected '+format+'; '+fb.filename+' actual '+fmt(fb):'Required root fallback.png, fallback.jpg/.jpeg or fallback.gif missing.','error',p.code);
  }
 }
 return {checks,passed:checks.every(c=>c.passed||c.severity==='warning')};
}
