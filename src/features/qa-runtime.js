import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {fail} from '../shared.js';
import {simulatedHtml} from './preview-clock.js';

const ORIGIN='https://hub-qa.invalid',PREFIX='/creative/';
const MAX_EVIDENCE_BYTES=4*1024*1024,MAX_PIXELS=4_000_000;
let busy=false;
export function runtimeBrowserPath(config){
 if(config.production)return null; // Local runner only; production needs a separately isolated worker.
 if(config.qaBrowserPath)return existsSync(config.qaBrowserPath)?config.qaBrowserPath:null;
 if(process.platform==='win32'){
  const paths=[...['PROGRAMFILES','PROGRAMFILES(X86)','LOCALAPPDATA'].flatMap(k=>process.env[k]?[join(process.env[k],'Microsoft','Edge','Application','msedge.exe'),join(process.env[k],'Google','Chrome','Application','chrome.exe')]:[])];
  return paths.find(p=>existsSync(p))||null;
 }
 return null;
}
export function runtimeAvailability(config){return {available:!!runtimeBrowserPath(config),localOnly:true}}
const timeout=(promise,ms)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Browser observation timed out.')),ms)})]).finally(()=>clearTimeout(timer))};
const safeDetail=items=>items.slice(0,8).map(x=>String(x).slice(0,240)).join('; ');
function pngOrNull(buf){return buf?.length<=MAX_EVIDENCE_BYTES?buf:null}
export async function runBrowserQA(config,items,format,observeMs,simulatedAt=null,profiles=[]){
 const executablePath=runtimeBrowserPath(config);
 if(!executablePath)fail(503,'qa.browser_unavailable','Local browser QA unavailable. Install/use approved Chrome or Edge and set QA_BROWSER_PATH to its executable. Production needs an isolated worker.');
 if(busy)fail(409,'qa.browser_busy','Another local browser QA run is in progress. Try again shortly.');
 const [width,height]=format.split('x').map(Number);
 if(width*height>MAX_PIXELS)fail(422,'qa.viewport_limit','Browser QA supports up to 4 million viewport pixels.');
 const entry=items.find(a=>a.filename==='index.html')||items.find(a=>/^index\.(png|jpe?g|gif|webp)$/.test(a.filename));
 if(!entry)fail(409,'qa.entry_missing','Creative entry point is missing.');
 busy=true;let browser,context,initial=null,final=null;
 const checks=[],errors=[],blocked=[],missing=[],failed=[],layout=[];
 const add=(name,passed,detail,severity='error')=>checks.push({name,passed:!!passed,detail,severity});
 try{
  let chromium;try{({chromium}=await import('playwright-core'));}catch{fail(503,'qa.browser_dependency','Local browser runner requires the installed playwright-core development dependency. Run npm ci.')}
  // No user browser profile, cookies, credentials, preview server or filesystem URL is provided.
  // Never disable Chromium's sandbox except in the isolated automated test fixture.
  const testOnly=!!config.qaTestUnsandboxed&&!!process.env.NODE_TEST_CONTEXT;
  try{browser=await chromium.launch({executablePath,headless:true,chromiumSandbox:!testOnly,timeout:12000,args:[...(testOnly?config.qaTestArgs||[]:[]),'--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND','--disable-sync']})}
  catch(e){fail(503,'qa.browser_launch','The isolated local browser could not launch. Check browser path and corporate execution policy. The sandbox is not disabled for local users.')}
  context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block',acceptDownloads:false,javaScriptEnabled:true,timezoneId:'UTC',locale:'en-US',permissions:[]});
  const files=new Map(items.map(a=>[a.filename,a]));
  const prefix=ORIGIN+PREFIX;
  await context.route('**/*',async route=>{
   try{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==ORIGIN||!u.pathname.startsWith(PREFIX)||req.method()!=='GET'){blocked.push(req.url());return await route.abort()}
    const path=decodeURIComponent(u.pathname.slice(PREFIX.length)),a=files.get(path);
    if(!a){missing.push(path);return await route.abort()}
    if(req.isNavigationRequest()&&path!==entry.filename){blocked.push('Navigation: '+path);return await route.abort()}
    const headers={'content-type':a.mime,'cache-control':'no-store','content-security-policy':"sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' "+prefix+"; style-src 'unsafe-inline' "+prefix+"; img-src data: blob: "+prefix+"; font-src data: "+prefix+"; media-src "+prefix+"; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'"};
    await route.fulfill({status:200,headers,body:simulatedAt&&a.filename==='index.html'?simulatedHtml(a.bytes,simulatedAt):Buffer.from(a.bytes)});
   }catch(e){try{await route.abort()}catch{}}
  });
  if(context.routeWebSocket)await context.routeWebSocket('**/*',ws=>{blocked.push('WebSocket');ws.close()});
  const page=await context.newPage();page.setDefaultTimeout(5000);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('requestfailed',req=>failed.push(req.url()));
  page.on('popup',p=>{blocked.push('Popup prevented');p.close().catch(()=>{})});
  try{
   const response=await page.goto(prefix+encodeURIComponent(entry.filename),{waitUntil:'domcontentloaded',timeout:6000});add('Browser load',!!response&&response.ok(),'Synthetic in-memory package at exact viewport '+format+'.');
   initial=pngOrNull(await page.screenshot({type:'png',timeout:3000}));
   await new Promise(resolve=>setTimeout(resolve,observeMs));
   const observed=await timeout(page.evaluate(()=>{
    const doc=document.documentElement,body=document.body;
    const images=[...document.images].filter(x=>!x.complete||!x.naturalWidth).map(x=>x.getAttribute('src')||'image');
    const over=[],textBoxes=[];
    if(doc.scrollWidth>innerWidth+1||doc.scrollHeight>innerHeight+1||body&&(body.scrollWidth>innerWidth+1||body.scrollHeight>innerHeight+1))over.push('Document overflow');
    for(const el of [...document.querySelectorAll('body *')].slice(0,3000)){
     const rect=el.getBoundingClientRect(),s=getComputedStyle(el);
     if(rect.width>0&&rect.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&s.opacity!=='0'&&(rect.left<-.5||rect.top<-.5||rect.right>innerWidth+.5||rect.bottom>innerHeight+.5))over.push(el.tagName+(el.id?'#'+el.id:''));
     if(rect.width>0&&rect.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&s.opacity!=='0'&&textBoxes.length<200&&(el.matches('button,a,[role=button],input[type=button]')||[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())))textBoxes.push({selector:el.tagName+(el.id?'#'+el.id:''),left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom});
     if(over.length>=30)break;
    }
    return {images,over,textBoxes};
   }),3000);
   add('Image decode',!observed.images.length,observed.images.length?'Undecoded: '+safeDetail(observed.images):'Displayed images decoded.');
   add('Layout overflow',!observed.over.length,observed.over.length?safeDetail(observed.over):'No visible element overflow detected at observation point.','warning');
   for(const p of profiles){
    const zone=(p.safeZones||[]).find(z=>z.format===format);
    if(!zone){checks.push({name:'Safe zone · '+p.code,passed:true,severity:'info',status:'not_configured',detail:'No target-specific safe zone defined for this format.'});continue}
    const violations=observed.textBoxes.filter(r=>r.left<zone.left-.5||r.top<zone.top-.5||r.right>width-zone.right+.5||r.bottom>height-zone.bottom+.5);
    add('Safe zone · '+p.code,!violations.length,violations.length?'Text/CTA outside configured margins: '+safeDetail(violations.map(r=>r.selector)):'No measured visible text/CTA box outside the configured pixel margins.','warning');
   }
   const fallback=items.find(a=>/^fallback\.(png|jpe?g|gif)$/i.test(a.filename));
   if(fallback){
    try{const actual=await timeout(page.evaluate(async src=>{const img=new Image();img.src=src;await img.decode();return img.naturalWidth+'x'+img.naturalHeight},prefix+encodeURIComponent(fallback.filename)),3000);add('Fallback decode',actual===format,'Expected '+format+'; decoded '+actual)}
    catch(e){add('Fallback decode',false,'Fallback image could not be decoded.')}
   }
   final=pngOrNull(await page.screenshot({type:'png',timeout:3000}));
   add('Screenshot evidence',!!initial&&!!final,initial&&final?'Two viewport screenshots captured.':'Screenshot missing or exceeds 4 MiB evidence limit.','warning');
  }catch(e){add('Browser observation',false,String(e.message).slice(0,500))}
  add('JavaScript / console errors',!errors.length,errors.length?safeDetail(errors):'No page or console errors observed in the configured time window.');
  add('Prohibited requests',!blocked.length,blocked.length?safeDetail(blocked):'No external requests or popup attempts observed.');
  add('Asset loading',!missing.length&&!failed.length,missing.length||failed.length?safeDetail([...missing,...failed]):'No failed resource loads observed.');
  return {checks,passed:checks.every(c=>c.passed||c.severity==='warning'),initial,final};
 }finally{try{await context?.close()}catch{}try{await browser?.close()}catch{}busy=false}
}
