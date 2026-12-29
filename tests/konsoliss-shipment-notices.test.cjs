const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const consumer=path.resolve(__dirname,'../src/screens/Konsoliss');
const root=fs.existsSync(consumer)?consumer:path.resolve(__dirname,'../src/features/admin/screens/content/konsolissPreview');
const {noticeTarget}=require(path.join(root,'hub/model.ts'));
const {offerForNotice,money,canSelect}=require(path.join(root,'sourcing/model.ts'));
const {parseCbm,parseCbmInput}=require(path.join(root,'konsolissNumbers.ts'));
const {parseSnapshot,summaryFromHome,summariesAgree}=require(path.join(root,'konso/model.ts'));
const id='ca8f482d-1086-41f4-9ee7-e86ce318f8de',other='cabf582d-1086-41f4-9ee7-e86ce318f8de';
test('shipment notices and sourcing revisions open only the intended target',()=>{
 const shipment=metadata=>noticeTarget({notification_type:'konsoliss_shipment_status',metadata});
 assert.deepEqual(shipment({container_id:id}),{kind:'shipment',id});
 assert.deepEqual(shipment({container_id:'invalid',piece_id:id}),{kind:'none'});
 const offer=metadata=>noticeTarget({notification_type:'konsoliss_sourcing_updated',metadata});
 assert.deepEqual(offer({request_id:id,offer_id:other}),{kind:'sourcing',id,offerId:other});
 assert.deepEqual(offer({request_id:id}),{kind:'sourcing',id});
 assert.deepEqual(offer({request_id:id,offer_id:null}),{kind:'none'});
 const old={id:'old',request_id:id},current={id:other,request_id:id,withdrawn_at:'2026-01-01',expires_at:'2099-02-01'};
 assert.equal(offerForNotice(id,other,[old,current]),current);
 assert.equal(offerForNotice(id,other,[old]),null);
 assert.equal(offerForNotice(other,other,[old,current]),null);
 assert.equal(canSelect({status:'quoted',id},current),false);
 assert.equal(money(12345,'fr'),'USD $123,45');
});
test('six-place measurements remain precise and an excess of one millionth is rejected',()=>{
 for(const v of [0,.000001,.001001,67.999999,68])assert.equal(parseCbm(String(v)),v);
 for(const v of [1e-17,'.0000001','0.1234567','0e1','',null,Infinity])assert.ok(Number.isNaN(parseCbm(v)));
 assert.equal(parseCbmInput('0,001234'),.001234);
 const summary=summaryFromHome({reservedCbm:1,allocatedCbm:.999999,loadedCbm:.999999});
 assert.ok(!summariesAgree(summary,{...summary,allocated_cbm:1}));
 assert.equal(summaryFromHome({reservedCbm:1,allocatedCbm:1.000001,loadedCbm:1}),null);
 assert.throws(()=>parseSnapshot({summary:{...summary,unassigned_cbm:0},containers:[],offers:[],unassigned:[],allocation_reconciled:true}));
});

test('Haitian Creole month names preserve the shipment calendar even outside UTC',()=>{
 const {konsolissShortDate}=require(path.join(root,'bookingCopy.ts'));
 const date='2026-10-01T00:00:00.000Z';
 assert.equal(konsolissShortDate(date,'ht',true),'1 okt. 2026');
 assert.equal(konsolissShortDate(date,'ht-HT',true,false),'1 okt.');
 assert.equal(konsolissShortDate('bad','ht',true),'—');
 assert.equal(new Set(Array.from({length:12},(_,i)=>konsolissShortDate(new Date(Date.UTC(2026,i,1)).toISOString(),'ht',true))).size,12);
 for(const locale of ['fr','es','en','zh-Hans'])assert.match(konsolissShortDate(date,locale,true),/2026/);
});
