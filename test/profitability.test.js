import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateProfitability,summarizeProfitability} from '../src/features/profitability.js';
const job={id:'test',status:'InProgress',title:'Job'},est=[{minutes:300,total_cents:50000},{minutes:60,total_cents:10000}],times=[{minutes:60,cost_cents:4500,rate_cents:9500,billable:1},{minutes:30,cost_cents:4500,rate_cents:9500,billable:0}];
test('financial calculation uses all cost, only billable revenue, approved scope, rate snapshots and current forecast rate',()=>{
 const r=calculateProfitability(job,est,times,{total_minutes:480},{cost_cents:6000},[{state:'draft',totalCents:1000},{state:'approved',totalCents:5000},{state:'closed',totalCents:7000}]);
 assert.equal(r.approvedMinutes,360);assert.equal(r.approvedCents,60000);assert.equal(r.actualMinutes,90);assert.equal(r.nonBillableMinutes,30);assert.equal(r.actualCostCents,6750);assert.equal(r.loggedBillableCents,9500);
 assert.equal(r.invoiceDraftCents,1000);assert.equal(r.invoicedCents,12000);assert.equal(r.invoiceContributionCents,5250);assert.equal(r.remainingMinutes,390);assert.equal(r.forecastCostCents,45750);assert.equal(r.forecastContributionCents,14250);assert.equal(r.forecastMarginPercent,23.8);
});
test('unknowns and cancelled/unapproved scope never imply a zero-cost profit; overrun and zero value remain explicit',()=>{
 const unknown=calculateProfitability(job,est,times,null,null,[]);assert.equal(unknown.forecastCostCents,null);assert.equal(unknown.forecastMarginPercent,null);
 const closed=calculateProfitability({...job,status:'Closed'},est,times,null,null,[]);assert.equal(closed.remainingMinutes,0);assert.equal(closed.forecastCostCents,6750);
 const noTime=calculateProfitability({...job,status:'Delivered'},est,[],null,null,[]);assert.equal(noTime.forecastContributionCents,null);assert(noTime.flags.includes('Completed but no time logged'));
 const cancelled=calculateProfitability({...job,status:'Cancelled'},est,times,null,null,[]);assert.equal(cancelled.forecastContributionCents,null);
 const unapproved=calculateProfitability(job,[],times,null,null,[]);assert.equal(unapproved.remainingMinutes,null);assert.equal(unapproved.forecastContributionCents,null);
 const over=calculateProfitability(job,[{minutes:0,total_cents:0}],times,null,null,[]);assert.equal(over.forecastContributionCents,-6750);assert.equal(over.forecastMarginPercent,null);assert(over.flags.includes('Over estimated hours'));
 const total=summarizeProfitability([unknown,closed]);assert.equal(total.actualCostCents,13500);assert.equal(total.forecastMissing,1);assert.equal(total.forecastContributionCents,null);assert.equal(total.forecastMarginPercent,null);
 const weighted=summarizeProfitability([closed,over]);assert.equal(weighted.forecastContributionCents,46500);assert.equal(weighted.forecastMarginPercent,77.5);
});
