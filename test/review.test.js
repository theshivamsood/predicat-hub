import test from 'node:test';
import assert from 'node:assert/strict';
import {zonedInstant,wallTime} from '../public/review-time.js';
import {manifestDiff} from '../public/review-ui.js';
test('review timezone conversion handles winter, summer and DST gaps/overlaps without changing the user clock',()=>{
 assert.equal(zonedInstant('2026-12-31T23:59:59','Europe/Brussels'),'2026-12-31T22:59:59.000Z');
 assert.equal(zonedInstant('2026-07-01T10:00','Europe/Brussels'),'2026-07-01T08:00:00.000Z');
 assert.equal(wallTime(new Date('2026-07-01T08:00:00Z'),'Europe/Brussels'),'2026-07-01T10:00:00');
 assert.throws(()=>zonedInstant('2026-03-29T02:30','Europe/Brussels'),/does not exist/);
 assert.throws(()=>zonedInstant('2026-10-25T02:30','Europe/Brussels'),/occurs twice/);
 assert.throws(()=>zonedInstant('2026-02-31T12:00','UTC'),/calendar date/);
});
test('review manifest comparison detects added, removed, changed and unchanged files by hash',()=>{
 const f=(filename,hash)=>({filename,hash});
 const result=manifestDiff([f('a.js','one'),f('b.css','same'),f('c.png','gone')],[f('a.js','two'),f('b.css','same'),f('d.png','new')]);
 assert.deepEqual(result.map(x=>[x.name,x.kind]),[['a.js','Changed'],['b.css','Unchanged'],['c.png','Removed'],['d.png','Added']]);
});
