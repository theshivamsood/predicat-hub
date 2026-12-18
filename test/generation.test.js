import test from 'node:test';
import assert from 'node:assert/strict';
import {renderPreset,phaseAt,countdownAt} from '../src/features/generation-renderer.js';
import {checkPackage} from '../src/features/qa-static.js';
test('date phases are inclusive at start, exclusive at end; default gaps and countdown never negative',()=>{
 const phases=[{from:1000,to:2000,name:'a'},{from:3000,to:4000,name:'b'}];
 assert.equal(phaseAt(phases,999),null);assert.equal(phaseAt(phases,1000).name,'a');assert.equal(phaseAt(phases,1999).name,'a');assert.equal(phaseAt(phases,2000),null);assert.equal(phaseAt(phases,3000).name,'b');assert.equal(phaseAt(phases,4000),null);
 assert.deepEqual(countdownAt(2000,1999),{ended:false,days:0,hours:0,minutes:0,seconds:1});assert.equal(countdownAt(2000,2000).ended,true);assert.equal(countdownAt(2000,3000).seconds,0);
});
test('preset renders dimensions, localized escaped copy, safe data, click declaration and static QA',()=>{
 const cfg={template:'offer',background:'#123456',foreground:'#ffffff',accent:'#ffffff',ctaColor:'#000000',clickUrl:'https://example.test/a',countdown:{target:'2028-01-01T10:00:00.000Z'}};
 const l={headline:'<script>bad()</script>',body:'Some & text',cta:'Learn more',phases:[],countdownEndText:'Done'};
 for(const f of ['300x250','728x90','160x600']){
  const html=renderPreset(cfg,l,f,()=>'', 'FR');assert(html.includes('&lt;script&gt;bad()&lt;/script&gt;'));assert(!html.includes('<script>bad()</script>'));assert(html.includes('lang="fr"'));
  const r=checkPackage([{filename:'index.html',mime:'text/html; charset=utf-8',bytes:Buffer.from(html),size:Buffer.byteLength(html)}],f,'HTML5');
  assert(r.passed,JSON.stringify(r.checks.filter(x=>!x.passed)));
 }
});
