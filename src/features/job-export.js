import yazl from 'yazl';
import {all} from '../db.js';

const xml=s=>String(s??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const csvField=v=>{let s=String(v??'');if(typeof v!=='number'&&/^[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
const col=i=>{let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s};
export function exportRows(db,ctx,jobs){
 const finance=jobs.some(j=>j.roles.includes('ProductionManager'));
 const header=['Reference','Job','Client','Product','Campaign','Status','Deadline','Type','Languages','Account','Developer'];
 if(finance)header.push('Approved estimated minutes','Actual minutes','Variance minutes','Approved estimate EUR','Logged billable time EUR (uncapped)');
 return [header,...jobs.map(j=>{
  const row=[j.reference,j.title,j.client_name,j.product_name||'Unsorted',j.campaign_name,j.status,j.deadline,j.type,j.languages.join(' '),j.pm_name,j.developer_name];
  if(finance){
   if(!j.roles.includes('ProductionManager'))return [...row,null,null,null,null,null];
   const est=all(db,"SELECT e.minutes,e.total_cents FROM estimates e JOIN jobs j ON j.tenant_id=e.tenant_id AND j.id=e.job_id WHERE e.tenant_id=? AND e.job_id=? AND e.state='approved' AND (e.kind='supplement' OR e.id=j.estimate_id)",ctx.tenant.id,j.id);
   const times=all(db,'SELECT minutes,rate_cents,billable FROM time_entries WHERE tenant_id=? AND job_id=?',ctx.tenant.id,j.id);
   const estimated=est.reduce((a,e)=>a+e.minutes,0),actual=times.reduce((a,e)=>a+e.minutes,0),approved=est.reduce((a,e)=>a+e.total_cents,0),logged=times.reduce((a,e)=>a+(e.billable?Math.round(e.minutes*e.rate_cents/60):0),0);
   row.push(estimated,actual,actual-estimated,approved/100,logged/100);
  }
  return row;
 })];
}
export function sendJobExport(res,rows,format,filename='jobs',sheetName='Jobs'){
 if(format!=='xlsx')return res.type('text/csv').attachment(filename+'.csv').send('\uFEFF'+rows.map(r=>r.map(csvField).join(';')).join('\r\n')+'\r\n');
 // Minimal standards-based OOXML workbook; numeric cells stay numeric, text is inline string (never formula).
 const zip=new yazl.ZipFile(),add=(p,s)=>zip.addBuffer(Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+s),p);
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/package/2006/relationships',office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 add('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
 add('_rels/.rels','<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+office+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
 add('xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="'+office+'"><sheets><sheet name="'+xml(sheetName)+'" sheetId="1" r:id="rId1"/></sheets></workbook>');
 add('xl/_rels/workbook.xml.rels','<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+office+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
 const sheet=rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,k)=>{const a=col(k)+(i+1);return typeof v==='number'&&Number.isFinite(v)?'<c r="'+a+'"><v>'+v+'</v></c>':'<c r="'+a+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>'}).join('')+'</row>').join('');
 add('xl/worksheets/sheet1.xml','<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>'+sheet+'</sheetData><autoFilter ref="A1:'+col(rows[0].length-1)+rows.length+'"/></worksheet>');
 res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment(filename+'.xlsx');zip.outputStream.on('error',e=>res.destroy(e));zip.outputStream.pipe(res);zip.end();
}
