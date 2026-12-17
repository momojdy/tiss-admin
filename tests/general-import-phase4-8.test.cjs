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
