import test from 'node:test';
import assert from 'node:assert/strict';
import {staffText,staffRows} from '../src/features/admin/auth/staffText.ts';
import {readFileSync} from 'node:fs';
const rules=[...readFileSync('src/features/admin/auth/authLogic.ts','utf8').matchAll(/\['([^']+)', \(p\) =>/g)].map(match=>match[1]);
test('Staff access, invite, recovery messages and password rules have localized copy',()=>{
 assert.equal(staffRows.length,69);
 for(const language of ['fr','es','ht','zh-Hans']){
  for(const [original] of staffRows){
   assert.equal(staffText('en',original),original);
   const value=staffText(language,original);
   assert.ok(value.trim());
   assert.notEqual(value,original);
  }
  assert.equal(rules.length,4);
  for(const label of rules)assert.notEqual(staffText(language,label),label);
  assert.notEqual(staffText(language,'Your staff access has been revoked.'),staffText(language,'Your staff access is suspended. Contact a Super Admin.'));
  assert.equal(staffText(language,'Highshop'),'Highshop');
 }
});
