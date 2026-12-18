import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync, chmodSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
export function openDb(path=process.env.DB_PATH || './data/hub.sqlite') {
  if(path!==':memory:') mkdirSync(dirname(resolve(path)),{recursive:true,mode:0o700});
  const db=new DatabaseSync(path);
  if(path!==':memory:')chmodSync(resolve(path),0o600);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;');
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const dir=fileURLToPath(new URL('./migrations/',import.meta.url));
  for(const name of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort()) {
    if(db.prepare('SELECT 1 FROM schema_migrations WHERE name=?').get(name)) continue;
    transaction(db,()=>{db.exec(readFileSync(resolve(dir,name),'utf8'));db.prepare('INSERT INTO schema_migrations VALUES(?,?)').run(name,new Date().toISOString())});
  }
  return db;
}
export function transaction(db,fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
export const all=(db,sql,...params)=>db.prepare(sql).all(...params);
export const get=(db,sql,...params)=>db.prepare(sql).get(...params);
export const run=(db,sql,...params)=>db.prepare(sql).run(...params);
