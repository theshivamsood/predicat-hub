import { openDb } from '../src/db.js';
import { resolve } from 'node:path';
import { existsSync, chmodSync } from 'node:fs';
const path=resolve(process.argv[2]||'./data/backup-'+Date.now()+'.sqlite');
if(existsSync(path))throw Error('Backup destination exists.');
const db=openDb();db.prepare('VACUUM INTO ?').run(path);db.close();chmodSync(path,0o600);console.log(path);
