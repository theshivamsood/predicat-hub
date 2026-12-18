import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const dirs=['src','public','scripts','test'];
let files=0;
function walk(dir){for(const x of readdirSync(dir,{withFileTypes:true})){const p=join(dir,x.name);if(x.isDirectory())walk(p);else if(p.endsWith('.js')){execFileSync(process.execPath,['--check',p],{stdio:'inherit'});files++}}}
dirs.forEach(walk);console.log('Syntax checked '+files+' JavaScript files.');
