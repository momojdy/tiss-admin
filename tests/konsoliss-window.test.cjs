const test=require('node:test'),assert=require('node:assert/strict');
const {recordWindow}=require('../src/features/admin/screens/konsoliss/chatHistory.ts');
test('Hub history pages on the selected date, retains exact ties and fails closed on partial reads',async()=>{
 const items=Array.from({length:201},(_,i)=>({id:'ab124578-1234-4567-8123-'+String(201-i).padStart(12,'0'),updated_at:'2026-12-29T00:00:00.123456+00:00'}));
 let fail=false;
 function build(){
  let start=0;
  return {
   order(field,opts){assert.ok(['updated_at','id'].includes(field));assert.equal(opts.ascending,false);return this},
   or(filter){
    assert.match(filter,/^updated_at.lt.*123456.*updated_at.eq/);
    start=items.findIndex(r=>filter.includes(r.id))+1;assert.ok(start);return this;
   },
   limit(n){return fail&&start?{error:Error('offline'),data:null}:{data:items.slice(start,start+n),error:null}}
  };
 }
 const first=await recordWindow(build,2,'updated_at');
 assert.equal(first.more,true);assert.deepEqual(first.data,items.slice(0,200));
 fail=true;assert.equal((await recordWindow(build,3,'updated_at')).data,null);
 fail=false;items.shift();
 const refreshed=await recordWindow(build,2,'updated_at');
 assert.equal(refreshed.more,false);assert.deepEqual(refreshed.data,items);
});
