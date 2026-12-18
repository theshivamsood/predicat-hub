import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRoute,routeHref} from '../public/routes.js';
const tenant='4705d407-532a-4a81-bc99-c52d7370c531',id='3df7157c-d581-4c85-8118-24276dd83a5c',version='a392a496-ac48-4a7b-8b12-d146bf586ab0';
function roundtrip(route){
 const href=routeHref(route),url=new URL(href,'http://localhost'),parsed=parseRoute(url.pathname,url.search);
 assert.equal(routeHref(parsed),href);return parsed;
}
test('canonical workspace, overview, job tabs, preview variant, planning, timesheet and template routes round-trip',()=>{
 for(const page of ['home','brand','times','planning','reports','profitability','schedules','studio','admin','absences','organizations','clients','products','campaigns','team','invitations','access','permissions'])assert.equal(roundtrip({page,tenant}).page,page);
 for(const view of ['list','board','calendar'])assert.equal(roundtrip({page:'home',tenant,view,month:'2026-12'}).view,view);
 for(const tab of ['overview','preview','generation','feedback','delivery','activity'])assert.equal(roundtrip({page:'job',tenant,id,tab}).tab,tab);
 const preview=roundtrip({page:'job',tenant,id,tab:'preview',version,pair:'PT-BR|300x250'});
 assert.equal(preview.version,version);assert.equal(preview.pair,'PT-BR|300x250');
 const feedback=roundtrip({page:'job',tenant,id,tab:'feedback',feedbackVersion:version,feedbackPair:'EN|300x250',feedbackStatus:'resolved'});
 assert.equal(feedback.feedbackStatus,'resolved');assert.equal(feedback.feedbackVersion,version);
 assert.equal(roundtrip({page:'planning',tenant,period:'month',date:'2024-02-29'}).date,'2024-02-29');
 assert.equal(roundtrip({page:'profitability',tenant,client:id,campaign:version,group:'campaign',status:'InProgress'}).group,'campaign');
 assert.equal(roundtrip({page:'times',tenant,month:'2026-11'}).month,'2026-11');
 assert.equal(roundtrip({page:'studio',tenant,templateId:id}).templateId,id);
 assert.equal(roundtrip({page:'owner'}).page,'owner');assert.equal(roundtrip({page:'join'}).page,'join');
 assert.deepEqual(parseRoute('/'),{page:'entry'});
});
test('unknown paths, bad IDs, prototype properties and malformed query fields are not valid routes or state',()=>{
 for(const path of ['/api/v1/jobs','/health/ready','/not-a-page','/main.js','/workspaces/not-an-id/overview','/workspaces/'+tenant+'/constructor','/workspaces/'+tenant+'/jobs/'+id+'/invalid','/workspaces/'+tenant+'/reports-billing/extra','/workspaces/'+tenant+'/jobs/'+id+'/preview/extra'])assert.equal(parseRoute(path),null,path);
 assert.equal(parseRoute('/workspaces/'+tenant+'/planning/month','?date=2026-02-30').date,null);
 assert.equal(parseRoute('/workspaces/'+tenant+'/overview/calendar','?month=2026-13').month,null);
 const invalid=parseRoute('/workspaces/'+tenant+'/jobs/'+id+'/preview','?version=not-uuid&pair=bad&return=https://example.com');
 assert.equal(invalid.version,null);assert.equal(invalid.pair,null);
 assert(!routeHref(invalid).includes('return'));
 assert.throws(()=>routeHref({page:'constructor',tenant}));
});
