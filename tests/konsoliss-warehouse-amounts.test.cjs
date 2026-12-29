const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const consumer=path.resolve(__dirname,'../src/screens/Konsoliss');
const root=fs.existsSync(consumer)?consumer:path.resolve(__dirname,'../src/features/admin/screens/content/konsolissPreview');
const {quoteCents,storageRateCents,parseCbmInput,warehouseUsd,warehouseReturnTotal,validServiceCents}=require(path.join(root,'konsolissNumbers.ts'));
const {bookingCopy}=require(path.join(root,'bookingCopy.ts'));
test('staff dollar inputs use exact minor units and reject ambiguous or over-precise quotes',()=>{
 for(const [raw,expected] of [['1.01',101],['0,29',29],[',01',1],['10000',1000000],[' 2,9 ',290]])assert.equal(quoteCents(raw,1000000),expected);
 for(const bad of ['','1,','1.005','2.9999','10,3.1','000.00','1e3','+2','1 000','0x12','-0.10','10000.01','NaN','Infinity'])assert.equal(quoteCents(bad,1000000),null);
 assert.equal(quoteCents('100000.00',10000000),10000000);
 assert.equal(quoteCents('100000.01',10000000),null);
 assert.equal(parseCbmInput('0,000001'),.000001);
 assert.ok(Number.isNaN(parseCbmInput('0.1000001')));
 for(const invalid of [1.25,null,-1,0,Infinity,1000001])assert.equal(validServiceCents(invalid),false);
});
test('sub-cent daily rates are distinguishable from money paid in cents across all five languages',()=>{
 assert.equal(storageRateCents('0,0001'),.01);
 assert.equal(storageRateCents('0.00001'),null);
 assert.equal(storageRateCents('1000.0001'),null);
 assert.equal(storageRateCents('  ',12.345),12.345);
 assert.equal(storageRateCents(''),null);
 assert.equal(warehouseUsd(12.345,'en',true),'USD 0.12345');
 assert.equal(warehouseUsd(.01,'fr',true),'USD 0,0001');
 for(const lang of ['en','fr','ht','es','zh-Hans']){
  assert.match(warehouseUsd(.01,lang,true),/0[.,]0001/);
  assert.match(warehouseUsd(100,lang,true),/1[.,]00$/);
  assert.equal(warehouseUsd(.01,lang),'—');
  assert.equal(warehouseUsd(null,lang),'—');
  const source='Quotation unavailable. Try again.';
  if(lang!=='en')assert.notEqual(bookingCopy(lang,source),source);
 }
});
test('a return requires both authoritative components and the matching shipping method',()=>{
 const quote={service_cents:500,shipping_cents:250,return_mode:'arranged'};
 assert.equal(warehouseReturnTotal(quote),750);
 for(const override of [{shipping_cents:null},{shipping_cents:0},{shipping_cents:.5},{shipping_cents:-1},{shipping_cents:10000001},{service_cents:null},{service_cents:0},{return_mode:'customer_courier'},{return_mode:null}])assert.equal(warehouseReturnTotal({...quote,...override}),null);
 assert.equal(warehouseReturnTotal({...quote,return_mode:'customer_courier',shipping_cents:0}),500);
});
test('missing or malformed wallet amounts never become a balance',()=>{
 const {walletBalanceCents}=require(path.join(root,'konsolissNumbers.ts'));
 for(const value of [null,undefined,false,{},'', '  ','1.005','1e3','1,05','-1','NaN',Infinity,1.009,'90071992547409.92'])assert.equal(walletBalanceCents(value),null);
 for(const [value,cents] of [[0,0],['0.00',0],[.29,29],['12.50',1250],['200',20000]])assert.equal(walletBalanceCents(value),cents);
});
test('staff price and policy writes use current versions and independent reasons',()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../src/features/admin/screens/konsoliss/KonsolissWarehouseOperations.tsx'),'utf8');
 assert.match(src,/konsoliss_warehouse_configure_storage'.*p_expected_revision:cfg\?\.revision/);
 assert.match(src,/konsoliss_warehouse_configure_returns'.*p_expected_revision:returnCfg\?\.revision/);
 assert.match(src,/konsoliss_warehouse_waive_storage'.*p_reason:form.holdReason/);
 assert.match(src,/konsoliss_warehouse_quote_service'.*p_cents:serviceCents.*p_expected_version:service.quote_version/);
 assert.doesNotMatch(src,/Math.round\(Number\(form\./);
});
