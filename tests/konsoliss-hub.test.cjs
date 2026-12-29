const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'../src/features/admin/screens/content/konsolissPreview');
const {previewHubApi,fixtureHub}=require(path.join(root,'hub/model.ts'));
test('Content Editor uses only the Hub fixture adapter',async()=>{
 const home=fs.readFileSync(path.join(root,'konsolissHomeScreen.tsx'),'utf8');
 assert.match(home,/previewHubApi as hubApi/);assert.match(home,/api=\{hubApi\} preview/);
 assert.doesNotMatch(home,/from '.\/hub\/api'/);
 assert.match(home,/HubBookingPreview/);
 assert.equal(await previewHubApi.load('preview'),fixtureHub);
});
test('publication guard uses the existing generated file path in BEFORE UPDATE',()=>{
 const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261229015246_konsoliss_hub_guard_existing_document_path.sql'),'utf8');
 assert.match(sql,/o\.name=old\.storage_path/);
 assert.doesNotMatch(sql,/o\.name=new\.storage_path/);
 assert.match(sql,/Upload a private PDF before publication/);
 assert.match(sql,/konsoliss_hub_document/);
});

test('fixture payment history separates verified records and wallet activity without making live requests',async()=>{
 const {firstPaymentPage}=require(path.join(root,'hub/model.ts'));
 const wallet=await previewHubApi.loadPayments('preview','wallet',firstPaymentPage('wallet'));
 const records=await previewHubApi.loadPayments('preview','records',firstPaymentPage('records'));
 assert.deepEqual(wallet.rows,fixtureHub.payments);
 assert.deepEqual(records.rows,fixtureHub.paymentRecords);
 assert.ok(wallet.rows.length&&records.rows.length);
 assert.deepEqual(wallet.next,{}); assert.deepEqual(records.next,{});
});
