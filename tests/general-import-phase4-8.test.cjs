const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../src/features/admin',f),'utf8');
test('new moderation and rollout sections are permission-scoped and no automatic activation',()=>{
 const api=read('screens/general/generalImportApi.ts'),ui=read('screens/general/GeneralImportAdminScreen.tsx'),access=read('state/access.ts');
 assert.match(api,/Moderation: 'importer.moderation.review'/);
 assert.match(api,/Rollout: 'importer.provider.manage'/);
 assert.match(access,/importer.moderation.review/);
 assert.match(ui,/wantiss_general_admin_decide/);
 assert.match(ui,/disabled=\{!allVisible\}/);
 assert.match(ui,/wantiss_import_admin_stop_pilot/);
 assert.doesNotMatch(ui,/wantiss_general_activate_checkout|activate_billing|stripe\.com/);
 assert.ok(JSON.parse(read('data/seed.json')).RIGHTS?.includes('Review General products')||read('data/seed.json').includes('"Review General products"'));
});
test('plan and monthly lifetime controls use guarded admin RPCs and preserve billing gate',()=>{
 const api=read('screens/general/generalImportApi.ts'),ui=read('screens/general/GeneralImportAdminScreen.tsx');
 assert.match(api,/Discounts: 'importer.plans.manage'/);
 for(const rpc of ['publish_plan','create_discount','disable_discount','grant_lifetime','adjust_lifetime','set_lifetime_status'])assert.match(ui,new RegExp('wantiss_import_admin_'+rpc));
 assert.match(ui,/p_mode: 'monthly'/); assert.match(ui,/Used and reserved units are preserved/);
 assert.doesNotMatch(ui,/activate_billing|stripe\.com|create_payment_intent/);
});


test('Commerce staff permissions, market policy, order evidence and top-up terms use scoped RPCs',()=>{
 const ui=read('screens/general/GeneralCommerceAdmin.tsx'),access=read('state/access.ts'),keys=read('state/permissionKeys.ts');
 for(const k of ['general.orders.manage','general.promotions.manage']){assert.ok(access.includes(k));assert.ok(keys.includes(k));assert.ok(ui.includes(k));}
 for(const n of ['wantiss_general_admin_market_policy','wantiss_general_order_action','wantiss_general_set_promotion','wantiss_import_admin_save_topup_pack'])assert.ok(ui.includes(n));
 assert.match(ui,/finance.refund/);assert.doesNotMatch(ui,/activate_checkout|activate_billing|service_role/);
});
test('translation review previews canonical size data without writing prices, stock or supplier facts',()=>{
 const ui=read('screens/general/GeneralProductTranslationAdmin.tsx');
 const parser=require('node:url').pathToFileURL(path.join(__dirname,'../src/features/admin/screens/general/generalSizeGuide.ts')).href;
 // The contracts job intentionally has no npm install. Node 22 can strip the parser's type annotations.
 require('node:child_process').execFileSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',`
  import assert from 'node:assert/strict';
  import {readGeneralGarmentTables} from ${JSON.stringify(parser)};
  const source='Supplier garment measurements (cm; length/chest): M 70/110; L 72/114.';
  assert.equal(readGeneralGarmentTables(source)[0].rows[0].measurements[1],110);
  assert.deepEqual(readGeneralGarmentTables('Separate supplier option differs.\\n'+source),[]);
 `]);
 assert.match(ui,/SourceSizeReview description=\{row.description\}/);
 assert.match(ui,/hasServerPermission\(permission,'view'\)/);
 assert.match(ui,/hasServerPermission\(permission,'manage'\)/);
});
