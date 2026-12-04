const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../src/features/admin/screens/content/MarketAdminCatalogue.ts'),'utf8'),moduleUnderTest={exports:{}},timers=new Map();let timerId=0;
new Function('require','module','exports','setTimeout','clearTimeout',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(()=>({COUNTRIES:[{code:'HT',name:'Haïti'},{code:'FR',name:'France'}]}),moduleUnderTest,moduleUnderTest.exports,fn=>{const id=++timerId;timers.set(id,fn);return id},id=>timers.delete(id));
const {addShoppingMarket,readAdminMarkets,updateAdminMarket}=moduleUnderTest.exports;
const row={market_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',country_code:'HT',display_name:'Haïti',sort_order:10,is_listed:true};
const tick=()=>new Promise(setImmediate);
for(const [name,invoke,result] of [
 ['addition',(client,signal)=>addShoppingMarket(client,'FR','France',signal),{data:row.market_id}],
 ['administrative read',(client,signal)=>readAdminMarkets(client,signal),{data:[row]}],
 ['edit',(client,signal)=>updateAdminMarket(client,row,'Haiti',true,undefined,signal),{data:{...row,display_name:'Haiti'}}],
])test(name+' is bounded and cancellable even if transport ignores abort; late success cannot acknowledge it',async()=>{
 for(const mode of ['timeout','abort']){
  let resolve,requestSignal;const response=new Promise(r=>resolve=r),controller=new AbortController();
  const client={rpc:()=>({abortSignal(signal){requestSignal=signal;return response}})};
  const pending=invoke(client,controller.signal),rejected=assert.rejects(pending,/Reload/);await tick();assert.ok(requestSignal);
  if(mode==='timeout')[...timers.values()].forEach(fn=>fn());else controller.abort();
  await rejected;assert.equal(requestSignal.aborted,true);resolve(result);await tick();assert.equal(timers.size,0);
 }
});
test('an already cancelled management request cannot start any RPC',async()=>{
 const controller=new AbortController();controller.abort();let calls=0;const client={rpc(){calls++;throw Error('should not start')}};
 await assert.rejects(addShoppingMarket(client,'FR','France',controller.signal));await assert.rejects(readAdminMarkets(client,controller.signal));await assert.rejects(updateAdminMarket(client,row,'Haiti',true,undefined,controller.signal));assert.equal(calls,0);
});
