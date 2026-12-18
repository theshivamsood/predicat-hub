// Convert a wall-clock time in a named IANA zone to an exact UTC instant.
// Reject DST gaps and overlaps instead of silently shifting a phase boundary.
export function wallTime(at,zone){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(at);
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second;
}
export function zonedInstant(input,zone){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(input))throw Error('Select a valid date and time.');
 const wall=input.length===16?input+':00':input,epoch=Date.parse(wall+'Z');
 if(!Number.isFinite(epoch)||new Date(epoch).toISOString().slice(0,19)!==wall)throw Error('Select a valid calendar date.');
 if(+wall.slice(0,4)<2000||+wall.slice(0,4)>2100)throw Error('Select a date from 2000 to 2100.');
 const offsets=new Set();
 // Look on both sides of any daylight-saving transition.
 for(const h of [-36,-12,0,12,36]){
  const t=epoch+h*3600000,local=Date.parse(wallTime(new Date(t),zone)+'Z');offsets.add(local-t);
 }
 const matches=[...offsets].map(offset=>new Date(epoch-offset)).filter(at=>wallTime(at,zone)===wall);
 if(matches.length!==1)throw Error(matches.length?'This time occurs twice during a daylight-saving transition. Use UTC for an exact instant.':'This time does not exist in the selected timezone. Choose another time or UTC.');
 const at=matches[0];
 if(at.getUTCFullYear()<2000||at.getUTCFullYear()>2100)throw Error('The UTC instant must be between 2000 and 2100.');
 return at.toISOString();
}
