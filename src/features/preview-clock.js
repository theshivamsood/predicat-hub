// Canonical UTC timestamps are shared by the read-only preview and the feedback context.
export function simulationTimestamp(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))return null;
 const d=new Date(value);
 return Number.isFinite(d.getTime())&&d.getUTCFullYear()>=2000&&d.getUTCFullYear()<=2100&&d.toISOString()===value?d:null;
}

// Only the response copy is modified, and only for an explicitly simulated HTML entry.
// Keep the original doctype to avoid quirks mode. All script input is a validated epoch number.
export function simulatedHtml(bytes,at){
 const html=Buffer.from(bytes).toString('utf8');
 const clock='<script>(function(){const NativeDate=Date;const at='+at.getTime()+';const start=performance.now();const clock=()=>Math.floor(at+performance.now()-start);try{Object.defineProperty(performance,"timeOrigin",{value:at-start,configurable:true})}catch{}window.Date=new Proxy(NativeDate,{apply(){return new NativeDate(clock()).toString()},construct(target,args,newTarget){return Reflect.construct(target,args.length?args:[clock()],newTarget)},get(target,key,recv){return key==="now"?clock:Reflect.get(target,key,recv)}})})();</script>';
 // Leading BOM/whitespace and doctype, if present; never inject after creative scripts.
 const prefix=html.match(/^(?:\uFEFF)?\s*<!doctype\s+html[^>]*>\s*/i)?.[0]||html.match(/^\uFEFF/)?.[0]||'';
 return Buffer.from(prefix+clock+html.slice(prefix.length),'utf8');
}
