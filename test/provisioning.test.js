import test from 'node:test';
import assert from 'node:assert/strict';
import {WORKSPACE_SLUG_PATTERN,suggestWorkspaceSlug} from '../public/provisioning.js';
test('workspace slug contract compiles with backend Unicode and browser Unicode-sets flags',()=>{
 for(const flag of ['u','v']){
  const re=new RegExp('^'+WORKSPACE_SLUG_PATTERN+'$',flag);
  for(const s of ['springbok-agency','ab','1-agency','a'.repeat(40)])assert(re.test(s),s);
  for(const s of ['Springbok Agency','a','_studio','-studio','ab_cd','a'.repeat(41),''])assert(!re.test(s),s);
 }
 assert.equal(suggestWorkspaceSlug('Élan & Studio'),'elan-studio');
 assert.equal(suggestWorkspaceSlug('  Springbok Agency  '),'springbok-agency');
 assert.equal(suggestWorkspaceSlug('ا'), '');
 assert(suggestWorkspaceSlug('Very long name '.repeat(5)).length<=40);
});
