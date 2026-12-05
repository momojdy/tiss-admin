const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),base=fs.existsSync(path.join(root,'src/lib/homeGoodiesDiscovery.ts'))?path.join(root,'src/lib'):path.join(root,'src/features/admin/lib');
const loaded=new Map();function load(name){if(loaded.has(name))return loaded.get(name);const m={exports:{}};const result=ts.transpileModule(fs.readFileSync(path.join(base,name+'.ts'),'utf8'),{fileName:name+'.ts',reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});assert.equal(result.diagnostics.length,0);new Function('require','module','exports',result.outputText)(p=>load(p.slice(2)),m,m.exports);loaded.set(name,m.exports);return m.exports;}
const d=load('homeGoodiesDiscovery'),market='30000000-0000-4000-8000-000000000001',other='30000000-0000-4000-8000-000000000002',rev='a'.repeat(64),source='b'.repeat(64),serverTime='2026-12-05T08:00:00Z',validUntil='2026-12-05T08:00:05Z',context={marketId:market,contextRevision:rev,serverTime,validUntil};
const id='10000000-0000-4000-8000-000000000001',ref={feature:'goodies',kind:'product',sourceId:id};
const entry={type:'listing',entryId:JSON.stringify(['goodies','product',id]),listing:{ref,sourceRevision:source,title:'Fixture product',categoryIds:['goodies:restaurants'],merchant:{publicId:'fixture-original-store',displayName:'Fixture store'},media:[],price:{kind:'exact',amount:{minor:'750',currency:'USD',exponent:2},unit:'item',observedAt:serverTime,indicative:false},availability:'available',marketIds:[market],sourceUpdatedAt:serverTime,observedAt:serverTime,validUntil,target:{type:'listing',ref}}};
const req={v:1,channel:'forYou',contextRevision:rev,limit:20};
const page={v:1,channel:'forYou',requestId:'fixture-request',contextRevision:rev,generation:'fixture-generation',serverTime,validUntil,entries:[entry],nextCursor:'fixture-cursor',hasMore:true,coverage:'partial',unavailableFeatures:['woulib']};
test('6.1 strict context and source listing contract',()=>{assert.deepEqual(d.parseGoodiesContext({v:1,...context},market),context);assert.equal(d.parseGoodiesContext({v:1,...context},other),null);assert.ok(d.decodeGoodiesPage(page,market,req));assert.equal(d.decodeGoodiesPage(page,other,req),null);assert.equal(d.decodeGoodiesPage({...page,entries:[{...entry,entryId:'wrong'}]},market,req),null);assert.equal(d.goodiesPrice(entry),'USD 7.50');assert.equal(d.goodiesPrice({...entry,listing:{...entry.listing,price:undefined}}),null);});
test('6.1 malformed price, unauthorized media, and false product metadata rejected',()=>{const patch=l=>d.decodeGoodiesPage({...page,entries:[{...entry,listing:{...entry.listing,...l}}]},market,req);assert.equal(patch({price:{...entry.listing.price,amount:{minor:'750',currency:'PHP',exponent:2}}}),null);assert.equal(patch({merchant:undefined}),null);assert.equal(patch({media:[{id:'x',type:'image',width:1,height:1,thumbnailUrl:'https://example.invalid/a.jpg',access:'public',version:'v1'}]}),null);assert.equal(patch({sourceRevision:'fake'}),null);});
test('6.1 append rejects duplicate, changed generation, expired prior page',()=>{const first=d.decodeGoodiesPage(page,market,req);const second={...first,entries:[],nextCursor:null,hasMore:false};assert.ok(d.mergeGoodiesPage(first,second));assert.equal(d.mergeGoodiesPage(first,{...second,entries:[entry]}),null);assert.equal(d.mergeGoodiesPage(first,{...second,generation:'other'}),null);assert.equal(d.mergeGoodiesPage(first,{...second,serverTime:validUntil}),null);});
test('6.1 original destination is server-resolved and strictly bound, no client route string',async()=>{const intent=d.makeGoodiesIntent(entry,market,rev);assert.ok(intent);let call;const rpc=async(name,args)=>{call={name,args};return {data:{v:1,kind:'product',sourceId:id,storeId:'fixture-original-store',sourceRevision:source,contextRevision:rev},error:null}};const out=await d.resolveGoodiesDestination(rpc,intent,new AbortController().signal);assert.equal(out.storeId,'fixture-original-store');assert.equal(call.name,'wantiss_goodies_discovery_route_v1');assert.equal(call.args.p_id,id);assert.equal('storeId' in call.args,false);await assert.rejects(d.resolveGoodiesDestination(async()=>({data:{...out,v:1,sourceId:'different'},error:null}),intent,new AbortController().signal));await assert.rejects(d.resolveGoodiesDestination(async()=>({data:{code:'UNAVAILABLE',retryable:false,requestId:'fixture'},error:null}),intent,new AbortController().signal));});
test('6.1 actual transport obtains context, uses bound market, validates page',async()=>{const calls=[];const rpc=async(name,args)=>{calls.push({name,args});return {error:null,data:name.endsWith('context_v1')?{v:1,...context}:page}};const signal=new AbortController().signal;const ctx=await d.readGoodiesContext(rpc,market,signal);assert.ok(await d.readGoodiesPage(rpc,ctx,signal));assert.deepEqual(calls[1].args.p_request,req);assert.equal(calls[1].args.p_market,market);});
test('6.1 read-only staff aggregate contract rejects malformed counts and duplicate market',()=>{const status={v:1,enabledAdapters:0,queuedRefs:2,candidates:0,verifiedMedia:0,markets:[{countryCode:'PH',marketId:market,allowed:false,reason:'RELEASE_NOT_APPROVED'}]};assert.ok(d.parseGoodiesAdminStatus(status));assert.equal(d.parseGoodiesAdminStatus({...status,candidates:-1}),null);assert.equal(d.parseGoodiesAdminStatus({...status,markets:[...status.markets,...status.markets]}),null);});
if(process.env.HOME_CONSUMER_ROOT){test('6.1 shared transport and cards identical in both repositories',()=>{for(const file of ['homeGoodiesDiscovery.ts','GoodiesDiscoveryCards.tsx'])assert.equal(fs.readFileSync(path.join(base,file),'utf8'),fs.readFileSync(path.join(process.env.HOME_CONSUMER_ROOT,'src/lib',file),'utf8'));});}

test('6.1 staff editor uses its own bounded projection gateway and rejects wrong market or continuation',async()=>{
 const closed={...page,nextCursor:null,hasMore:false};let call;
 const rpc=async(name,args)=>{call={name,args};return {data:closed,error:null}};
 assert.ok(await d.readGoodiesEditorPage(rpc,market,new AbortController().signal));
 assert.deepEqual(call,{name:'wantiss_goodies_discovery_editor_v1',args:{p_market:market}});
 await assert.rejects(d.readGoodiesEditorPage(rpc,other,new AbortController().signal));
 await assert.rejects(d.readGoodiesEditorPage(async()=>({data:page,error:null}),market,new AbortController().signal));
 await assert.rejects(d.readGoodiesEditorPage(async()=>({data:{code:'FORBIDDEN',retryable:false,requestId:'fixture'},error:null}),market,new AbortController().signal));
});

test('6.1 pilot operations decoder distinguishes faults, pause, closure and malformed counters',()=>{
 const raw={v:1,state:'healthy',failedRuns:0,dirtyRefs:0,dirtyScopes:0,staleCandidates:0,scopeViolations:0,lastSuccessAt:serverTime,serverTime,validUntil};
 for(const state of ['healthy','attention','paused','closed'])assert.ok(d.parseGoodiesPreviewOperations({...raw,state}));
 for(const patch of [{state:'unknown'},{failedRuns:-1},{dirtyRefs:Infinity},{lastSuccessAt:validUntil},{validUntil:serverTime},{privateLog:'secret'}])assert.equal(d.parseGoodiesPreviewOperations({...raw,...patch}),null);
});

test('6.1 a page cannot keep a listing visible beyond its own authority deadline',()=>{
 const earlier='2026-12-05T08:00:01Z',short={...entry,listing:{...entry.listing,validUntil:earlier}};
 assert.equal(d.decodeGoodiesPage({...page,entries:[short]},market,req),null);
 assert.ok(d.decodeGoodiesPage({...page,validUntil:earlier,entries:[short]},market,req));
});

test('6.1 shared card keys image requests by verified object version without changing source metadata',()=>{
 const m={exports:{}},source=fs.readFileSync(path.join(base,'GoodiesDiscoveryCards.tsx'),'utf8');
 const req=name=>name==='react'?{useState:()=>[undefined,()=>{}]}:name==='react/jsx-runtime'?{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})}:name==='react-native'?{Image:'Image',Pressable:'Pressable',Text:'Text',View:'View'}:name==='./homeGoodiesDiscovery'?d:assert.fail(name);
 new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText)(req,m,m.exports);
 const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
 const url='https://ycbirmgppwavorwudlrv.supabase.co/storage/v1/object/public/listing-photos/fixture.jpg';
 const image=v=>{const item={...entry,listing:{...entry.listing,media:[{id:'fixture',type:'image',width:640,height:480,thumbnailUrl:url,version:v,access:'public'}]}};const tree=m.exports.GoodiesDiscoveryCards({entries:[item],copy:{}});const card=nodes(tree).find(n=>typeof n.type==='function');const img=nodes(card.type(card.props)).find(n=>n.type==='Image');assert.equal(item.listing.media[0].thumbnailUrl,url);return img.props.source.uri};
 const one=image('object-v1'),two=image('object-v2');assert.notEqual(one,two);assert.equal(new URL(one).searchParams.get('wantiss_v'),'object-v1');assert.equal(new URL(two).searchParams.get('wantiss_v'),'object-v2');
});
