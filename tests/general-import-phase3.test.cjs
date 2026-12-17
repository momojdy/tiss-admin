const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../src/features/admin/screens/general',f),'utf8');
test('Jobs tab is scoped to provider manager view and is read-only',()=>{
 const api=read('generalImportApi.ts'),ui=read('GeneralImportAdminScreen.tsx');
 assert.match(api,/Jobs: 'importer\.provider\.manage'/);
 assert.match(api,/section === 'Jobs'\s*\? await importerRpc<ListResult>\('wantiss_import_admin_jobs'/);
 assert.match(ui,/hasServerPermission\(SECTION_PERMISSION\[key\], 'view'\)/);
 assert.match(ui,/j\.state === 'reconcile'/);
 assert.match(ui,/j\.actual_cost_microusd === null \? 'Unconfirmed'/);
 const view=ui.slice(ui.indexOf("section === 'Jobs' && Array.isArray(data)"),ui.indexOf("section === 'Budgets' && data && !Array.isArray(data)"));
 assert.doesNotMatch(view,/onPress=|importerRpc\(|provider_run_id|payload|secret/);
});
