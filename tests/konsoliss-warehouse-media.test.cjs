const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const base='src/features/admin/screens/konsoliss/';
const media=read(base+'KonsolissWarehouseEvidence.tsx');
const ops=read(base+'KonsolissWarehouseOperations.tsx');
const src=read(base+'warehouseImageBytes.ts');
const exportsObject={};
Function('exports',ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exportsObject);
const {warehouseJpegBytes}=exportsObject;
test('ArrayBuffer upload JPEG decoder preserves bytes and enforces boundaries',()=>{
 for(const length of [4,5,6,7,1024,5242880]){
  const buffer=Buffer.alloc(length,31);buffer[0]=255;buffer[1]=216;buffer[length-2]=255;buffer[length-1]=217;
  assert.deepEqual(Buffer.from(warehouseJpegBytes(buffer.toString('base64'))),buffer);
 }
 for(const bad of ['', '!!!!','Zm9v','/9gAAA==',Buffer.alloc(5242881).toString('base64')])assert.throws(()=>warehouseJpegBytes(bad));
});
test('photo workflow reserves, transfers bytes, then verifies publication; unfinished uploads discard safely',()=>{
 const reserve=media.indexOf('konsoliss_warehouse_prepare_photo'),upload=media.indexOf('.upload(ph.path,bytes'),publish=media.indexOf('konsoliss_warehouse_publish_photo');
 assert.ok(reserve>=0&&reserve<upload&&upload<publish);
 assert.match(media,/upsert:false/);
 assert.match(media,/contentType:'image\/jpeg'/);
 assert.match(media,/session\.role==='super_admin'&&session\.status==='active'/);
 assert.ok(media.indexOf('konsoliss_warehouse_begin_discard_photo')<media.indexOf('.remove([ph.path])'));
 assert.ok(media.indexOf('.remove([ph.path])')<media.indexOf('konsoliss_warehouse_discard_photo'));
 assert.doesNotMatch(media,/getPublicUrl|data:image/);
});
test('service quote, payment-before-work, storage operations and exact admin notice route',()=>{
 assert.match(ops,/konsoliss_warehouse_quote_service.*p_expected_version:service\.quote_version/);
 assert.match(ops,/service\.status==='paid'\?[\s\S]*?konsoliss_warehouse_complete_service/);
 assert.match(ops,/konsoliss_warehouse_cancel_service/);
 assert.match(ops,/konsoliss_warehouse_set_storage_hold/);
 assert.match(ops,/p\.storage\?\.due_cents/);
 assert.match(read('src/features/admin/shell/NotificationsSheet.tsx'),/admin_konsoliss_warehouse.*konsolissWarehousePiece/);
});

test('Admin test workspace uses the same isolated versioned preview records and never uploads test evidence to live storage',()=>{
 assert.match(ops,/konsoliss_warehouse_preview_list/);
 assert.match(ops,/konsoliss_warehouse_preview_snapshot.*p_owner:owner/);
 assert.match(ops,/konsoliss_warehouse_preview_save.*p_revision:snapshot.current.revision/);
 assert.match(ops,/Test identifiers cannot be used in live operations/);
 assert.doesNotMatch(ops,/WarehouseSampleGallery|preview_add_evidence|KonsolissWarehouseEvidence/);
 const editor=read('src/features/admin/screens/content/KonsolissEditor.tsx');
 assert.match(editor,/My packages.*Carrier information.*Package details/);
 assert.match(editor,/originIndicator\(palette,'konsoliss',dark\?'dark':'light','notificationIndicator'/);
 assert.match(read('src/features/admin/screens/content/FeaturePaletteEditor.tsx'),/Warehouse page stripe · notification indicator/);
});

test('warehouse screens never render or fetch package photos, even in preview',()=>{
 assert.doesNotMatch(ops,/WarehousePhotoDisclosure|KonsolissWarehouseEvidence|preview_add_evidence|Add test evidence/);
 const preview=read('src/features/admin/screens/content/konsolissPreview/KonsolissWarehouse.tsx');
 assert.doesNotMatch(preview,/WarehousePhotoDisclosure|WarehousePhotoGallery|WarehouseSampleGallery|useWarehousePhotoUrls|photo_path&&/);
 assert.doesNotMatch(read('src/features/admin/screens/content/konsolissPreview/warehousePreview.ts'),/preview_add_evidence|condition and photos/);
});

test('staff pickup controls require preparation, receipt scan, collection code and waybill; own courier cannot use legacy release',()=>{
 assert.match(ops,/konsoliss_warehouse_configure_returns/);
 assert.match(ops,/konsoliss_warehouse_prepare_pickup/);
 assert.match(ops,/pickupInputs=/);
 assert.match(ops,/konsoliss_warehouse_collect_return/);
 assert.match(ops,/p_code:form.pickupCode.trim\(\),p_scan:form.pickupScan.trim\(\),p_courier:form.pickupCourier.trim\(\),p_waybill:form.pickupWaybill.trim\(\)/);
 assert.match(ops,/p.return_status==='paid'&&p.return_mode==='customer_courier'/);
 assert.match(ops,/secureTextEntry=\{secret\}/);
});

test('staff list distinguishes paid-space reservation from measured volume in both live and test modes',()=>{
 assert.match(ops,/x\.cbm_reserved_only&&x\.measured_cbm==null\?' reserved · Awaiting measurement'/);
 const screen=read('src/features/admin/screens/content/konsolissPreview/KonsolissWarehouse.tsx');
 assert.match(screen,/p_cbm:declaredCbm,p_description:desc\.trim\(\)\|\|null,p_category:cat,p_value:declaredValue/);
 assert.match(screen,/!canRegister,true/);
});

test('carrier confirmation and measured receipt submit exact piece IDs to authoritative warehouse RPCs; no client-side push dispatch',()=>{
 assert.match(ops,/call\('konsoliss_warehouse_verify_carrier',\{p_piece:p\.id,p_match:true/);
 assert.match(ops,/call\('konsoliss_warehouse_receive',\{p_piece:p\.id,p_reference:form\.receipt/);
 assert.doesNotMatch(ops,/exp\.host|ExpoPushToken|goodies_claim_push_deliveries|goodies_finish_push_delivery/);
});
