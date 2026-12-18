import { randomUUID, createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { run } from './db.js';
export const id=()=>randomUUID();
export const now=()=>new Date().toISOString();
export const sha=x=>createHash('sha256').update(x).digest('hex');
export const token=()=>randomBytes(32).toString('base64url');
export const json=JSON.stringify;
export const parse=JSON.parse;
export class Problem extends Error {constructor(status,code,message){super(message);this.status=status;this.code=code;}}
export const fail=(status,code,message)=>{throw new Problem(status,code,message)};
export const requireThat=(value,status,code,message)=>{if(!value)fail(status,code,message)};
export const missing=()=>fail(404,'resource.not_found','Resource not found.');
export const guard=(ok,message)=>requireThat(ok,409,'job.guard_failed',message);
export const forbidden=(message='You do not have permission for this action.')=>fail(403,'auth.forbidden',message);
export const text=(max=200)=>z.string().trim().min(1).max(max);
export const uuid=z.string().uuid();
export const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===v},'Invalid calendar date');
export const month=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const cents=z.number().int().min(0).max(100000000);
export const url=z.string().url().max(2048).refine(x=>/^https?:\/\//i.test(x),'Only HTTP(S) links allowed');
export function dto(schema,data){const r=schema.safeParse(data);if(!r.success)fail(422,'validation.failed',r.error.issues.map(i=>i.path.join('.')+': '+i.message).join('; '));return r.data}
export function audit(db,ctx,action,type,resource,details={}){run(db,'INSERT INTO audit(tenant_id,actor_id,action,resource_type,resource_id,details,created_at) VALUES(?,?,?,?,?,?,?)',ctx.tenant?.id??null,ctx.user?.id??null,action,type,resource,json(details),now());}
export function etag(req,record){const value=req.header('If-Match');requireThat(value,428,'concurrency.required','Send If-Match with the current version.');requireThat(value===String(record.version)||value==='"'+record.version+'"',409,'concurrency.conflict','This record has changed. Refresh and retry.');}
export function csv(rows){const esc=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};return rows.map(r=>r.map(esc).join(',')).join('\r\n')+'\r\n'}
export const sendCsv=(res,name,rows)=>res.type('text/csv').attachment(name).send('\uFEFF'+csv(rows));
