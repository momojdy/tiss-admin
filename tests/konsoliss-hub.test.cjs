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

test('approved Hub full-screen presentation retains the booking card and all action groups',()=>{
 const hub=fs.readFileSync(path.join(root,'hub/KonsolissHub.tsx'),'utf8');
 const home=fs.readFileSync(path.join(root,'konsolissHomeScreen.tsx'),'utf8');
 assert.match(hub,/testID="hub-booking-summary"[^\n]*backgroundColor:'#A90E02'/);
 assert.match(hub,/const primary:HubPage\[\]=\['messages','notifications','requests','payments'\]/);
 assert.match(hub,/const secondary:HubPage\[\]=\['documents','addresses','claims','support'\]/);
 assert.match(hub,/testID="hub-standard-header"[^\n]*height:100/);
 assert.match(hub,/testID="hub-back"[^\n]*onPress=\{back\}/);
 assert.match(hub,/testID="hub-standard-header-stripe"[^\n]*height:20,backgroundColor:stripe/);
 assert.match(hub,/originIndicator\(palette,'konsoliss',dark\?'dark':'light','notificationIndicator'/);
 assert.match(hub,/compact&&r.due\?text/);
 assert.match(hub,/compact&&r.detail&&r.amount\?text/);
 assert.match(home,/sh!=='hub'&&!hubReturn&&sh!=='load'&&sh!=='sourcing'/);
 assert.match(home,/stripeOverride=\{konsoStripe\}/);
});

test('Content Editor Hub uses the unchanged original 20-booking sample component',()=>{
 const home=fs.readFileSync(path.join(root,'konsolissHomeScreen.tsx'),'utf8');
 const hub=fs.readFileSync(path.join(root,'hub/KonsolissHub.tsx'),'utf8');
 const sample=fs.readFileSync(path.join(root,'KonsolissShipmentSamples.tsx'));
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'source-manifest.json'),'utf8'));
 assert.match(home,/shipmentPreview=\{sh==='shipments'\|\|sh==='orders'\}/);
 assert.match(home,/<HubBookingPreview t=\{t\} copy=\{copy\} dark=\{dark\} showSamples=\{!hubBooking\?\.id\}/);
 assert.match(hub,/samples\?<KonsolissShipmentSamples dark=\{dark\} onShowLive=\{\(\)=>setSamples\(false\)\}/);
 const hash=require('node:crypto').createHash('sha256').update(sample).digest('hex');
 assert.equal(hash,'6252a1e19bf1191429322e7a5f67b3e5a858ea3bf8d168f2edf10a8ad9601069');
 assert.equal(manifest.sources['KonsolissShipmentSamples.tsx'],hash);
 assert.equal(manifest.generated['KonsolissShipmentSamples.tsx'],hash);
 assert.doesNotMatch(sample.toString(),/supabase\.|\.rpc\(/);
});
test('the guide ships all three visuals without requiring an online CMS image',()=>{
 const guide=fs.readFileSync(path.join(root,'sourcing/ShopGuide.tsx'),'utf8');
 for(const name of ['guide-open.png','guide-marketplace.png']){
  const image=fs.readFileSync(path.join(root,'sourcing',name));
  assert.equal(image.toString('ascii',1,4),'PNG');
  assert.ok(image.readUInt32BE(16)>=390);
  assert.ok(guide.includes("require('./"+name+"')"));
 }
 assert.match(guide,/paired&&step.slot==='copy'\?1:0/);
 assert.match(guide,/remote=!!url&&!failed.includes\(url\)/);
});
test('the conversation composer stays outside the scrolling messages and sheet stripes stay off',()=>{
 const source=file=>fs.readFileSync(path.join(root,file),'utf8');
 const chat=source('hub/KonsolissHub.tsx');
 const start=chat.indexOf('testID="hub-conversation"');
 assert.ok(start>0&&chat.indexOf('testID="hub-composer"')>chat.indexOf('</ScrollView>',start));
 assert.match(chat,/hub-standard-header-stripe/);
 assert.doesNotMatch(source('konsolissHomeScreen.tsx'),/konsoliss-request-header-stripe/);
 assert.doesNotMatch(source('cbm/document.ts'),/capacityStripe/);
 assert.doesNotMatch(source('konso/KonsoScreen.tsx'),/refreshing=\{busy\}/);
 assert.match(source('konso/KonsoScreen.tsx'),/busy&&!illustrative\?<ActivityIndicator size="small"/);
});
test('only live staff screens issue receipt and recall operations',()=>{
 for(const module of ['KonsolissHubOperations','KonsolissSourcingOperations']){
  const source=fs.readFileSync(path.join(root,'../../konsoliss',module+'.tsx'),'utf8');
  assert.match(source,/konsoliss_chat_action/);
  assert.match(source,/read_at,recalled_at,reply_to_id/);
  assert.match(source,/Mark as read/);
 }
 const editor=fs.readFileSync(path.join(root,'ChatTools.tsx'),'utf8');
 assert.doesNotMatch(editor,/supabase|shared\/messaging/);
});

test('localized editor examples retain references and use the same action keys as customers',async()=>{
 for(const locale of ['fr','ht','es','zh-Hans']){
  const page=await previewHubApi.load('preview',locale);
  assert.deepEqual(page.actions.map(r=>r.titleKey),['actionTracking','actionSourcing','actionFee']);
  assert.match(page.actions[0].detail,/KS-1024/);
  assert.match(page.actions[1].detail,/SS-1028/);
  assert.notEqual(page.activity[0].title,fixtureHub.activity[0].title);
  assert.notEqual((await previewHubApi.thread('preview','ticket-example',1,locale))[0].body,'We have received your request.');
 }
 assert.equal(fixtureHub.activity[0].title,'Package received at warehouse');
});
