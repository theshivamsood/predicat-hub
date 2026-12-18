import {all,get,run,transaction} from '../db.js';
import {now} from '../shared.js';
import {localDay} from './accounts.js';
import {addBusinessDays} from './scheduling.js';
import {notifyJob} from './jobs.js';
export function processDeadlineAlerts(db,at=new Date()){
 let sent=0;
 for(const j of all(db,`SELECT j.* FROM jobs j JOIN tenants t ON t.id=j.tenant_id WHERE t.status='active' AND j.deadline IS NOT NULL AND j.status NOT IN('Delivered','Closed','Cancelled')`)){
  const tenant=get(db,'SELECT * FROM tenants WHERE id=?',j.tenant_id);
  const policy=get(db,'SELECT timezone FROM tenant_policy_versions WHERE tenant_id=? AND version=?',j.tenant_id,j.policy_version);
  if(!policy)continue;
  const cal=(j.calendar_id&&get(db,'SELECT * FROM business_calendars WHERE tenant_id=? AND id=?',j.tenant_id,j.calendar_id))||{timezone:policy.timezone,working_days:'[1,2,3,4,5]',holidays:'[]'};
  const today=localDay(cal.timezone,at),limit=addBusinessDays(today,2,cal);
  const kind=j.deadline<today?'missed':j.deadline<=limit?'approaching':null;
  if(!kind)continue;
  transaction(db,()=>{
   const claimed=run(db,'INSERT OR IGNORE INTO deadline_alert_events VALUES(?,?,?,?,?)',j.tenant_id,j.id,j.deadline,kind,now());
   if(!claimed.changes)return;
   notifyJob(db,{tenant,user:{id:null}},j.id,j.reference+(kind==='missed'?': delivery deadline missed ':': delivery due ')+j.deadline,'ordering',{kind:'deadline',at});
   sent++;
  });
 }
 return sent;
}
