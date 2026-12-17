const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const read = file => fs.readFileSync(path.join(__dirname,'../src/features/admin',file), 'utf8');
test('General requires ecosystem access plus explicit import permission', () => {
  const access = read('state/access.ts');
  assert.match(access, /service !== 'General' \|\| canViewGeneralImport\(\)/);
  const screen = read('screens/general/GeneralImportAdminScreen.tsx');
  assert.match(screen, /hasServerPermission\(SECTION_PERMISSION\[key\], 'view'\)/);
  assert.match(screen, /hasServerPermission\(SECTION_PERMISSION\[section\], 'manage'\)/);
  assert.match(screen, /!r.self_business/);
  assert.match(read('screens/ecosystem/ServiceHubScreen.tsx'), /canViewServiceHub\(serviceName\) \? <GeneralImportAdminScreen/);
  assert.equal(JSON.parse(read('data/seed.json')).SVC.filter(s=>s[0]==='General').length,1);
});
test('USD micros are exact and counts reject invalid values', () => {
  const source = read('screens/general/generalImportApi.ts');
  const pure = source.slice(source.indexOf('export function integer(')).replace(/export /g,'');
  const context = {};
  vm.runInNewContext(stripTypeScriptTypes(pure) + '\nthis.helpers = {integer,usdMicros,showUsd};',context);
  const {integer,usdMicros,showUsd}=context.helpers;
  assert.equal(usdMicros('0.000001'),1);
  assert.equal(usdMicros('2.50'),2500000);
  assert.equal(usdMicros('0'),0);
  assert.equal(showUsd(2500000),'2.5');
  assert.equal(showUsd(0),'0');
  assert.equal(showUsd(1),'0.000001');
  assert.equal(integer('100', 'Limit', 1,100),100);
  for(const v of ['-1','1.0000001','abc','1e3','1000001',true]) assert.throws(()=>usdMicros(v));
  for(const v of ['0','101','1.1','1e2',true]) assert.throws(()=>integer(v,'Limit',1,100));
});
test('admin actions remain draft/control-only without extract or billing', () => {
  const s = read('screens/general/GeneralImportAdminScreen.tsx');
  for(const name of ['review_request','set_access','admin_grant_trial','admin_adjust_trial','admin_revoke_trial','admin_create_plan','admin_set_budget','admin_set_policy']) assert.match(s, new RegExp('wantiss_import_'+name));
  assert.doesNotMatch(s, /p_imports_enabled|p_taobao_enabled|p_1688_enabled|supabase.functions.invoke|apify\.com|stripe\./);
});
