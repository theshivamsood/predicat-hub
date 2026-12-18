import test from 'node:test';
import assert from 'node:assert/strict';
import {capacityOn,distributeMinutes} from '../src/features/planning.js';
test('planning distribution preserves exact integer effort and never schedules a zero-capacity day',()=>{
 const slots=[{date:'2027-01-04',capacity:120},{date:'2027-01-05',capacity:0},{date:'2027-01-06',capacity:60}];
 assert.deepEqual(distributeMinutes(541,slots),[{date:'2027-01-04',minutes:361},{date:'2027-01-06',minutes:180}]);
 assert.deepEqual(distributeMinutes(60,[{date:'2027-01-04',capacity:0}]),[]);
 assert.equal(distributeMinutes(1,[{date:'2027-01-04',capacity:1},{date:'2027-01-05',capacity:1}])[0].date,'2027-01-04');
});
test('capacity respects holidays, workdays, default opening hours and per-date overrides',()=>{
 const calendar={work:new Set([1,2,3,4,5]),holidays:new Set(['2027-01-05']),minutes:480};
 const capacity={weeklyMinutes:[0,120,null,300,600,0,0],exceptions:[{date:'2027-01-05',minutes:240},{date:'2027-01-06',minutes:60}]};
 assert.equal(capacityOn('2027-01-04',calendar,capacity),120);
 assert.equal(capacityOn('2027-01-05',calendar,capacity),0);
 assert.equal(capacityOn('2027-01-06',calendar,capacity),60);
 assert.equal(capacityOn('2027-01-07',calendar,capacity),480);
 assert.equal(capacityOn('2027-01-08',calendar,capacity),0);
 assert.equal(capacityOn('2027-01-09',calendar,capacity),0);
});
