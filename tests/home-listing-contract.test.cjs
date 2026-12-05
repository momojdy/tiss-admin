const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),base=fs.existsSync(path.join(root,'src/lib/homeListingContract.ts'))?path.join(root,'src/lib'):path.join(root,'src/features/admin/lib');
function load(file,req){const m={exports:{}};const s=fs.readFileSync(path.join(base,file),'utf8');const result=ts.transpileModule(s,{fileName:file,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});assert.equal(result.diagnostics.length,0);new Function('require','module','exports',result.outputText)(req,m,m.exports);return m.exports;}
const selection=load('homeChannelSelection.ts',()=>assert.fail('unexpected import'));
const channel=load('homeChannelContract.ts',name=>{assert.equal(name,'./homeChannelSelection');return selection});
const c=load('homeListingContract.ts',name=>{assert.equal(name,'./homeChannelContract');return channel});
const context={marketId:'00000000-0000-4000-8000-000000000001',serverTime:'2026-12-05T05:00:00Z'},other='00000000-0000-4000-8000-000000000002';
const observed='2026-12-05T04:59:00Z',future='2026-12-05T05:01:00Z',ref={feature:'goodies',kind:'product',sourceId:'synthetic:a/b'};
const money={minor:'100',currency:'HTG',exponent:2};
const price={kind:'exact',amount:money,observedAt:observed,validUntil:future,indicative:false};
const media={id:'media-1',type:'image',width:640,height:480,thumbnailUrl:'https://example.invalid/fixture.png',version:'v1',access:'public'};
const listing={ref,sourceRevision:'rev-1',title:'Synthetic validation fixture',categoryIds:['food'],media:[media],price,availability:'available',marketIds:[context.marketId],sourceUpdatedAt:observed,observedAt:observed,validUntil:future,target:{type:'listing',ref}};
const reject=(fn,base,patches)=>{for(const patch of patches)assert.equal(fn({...base,...patch}),null,JSON.stringify(patch));};
test('v1 listing validates an explicit projection, makes defensive nested copies and preserves missing versus zero',()=>{
 const input=structuredClone(listing),out=c.parseDiscoveryListing(input,context);assert.deepEqual(out,listing);input.ref.sourceId='mutated';input.media[0].width=1;input.price.amount.minor='0';input.marketIds.push(other);assert.deepEqual(out,listing);
 const minimal={...listing,media:[],categoryIds:[],price:undefined};const m=c.parseDiscoveryListing(minimal,context);assert.ok(m);assert.equal('price' in m,false);assert.deepEqual(m.media,[]);
 assert.ok(c.parseDiscoveryListing({...listing,distanceMeters:0},context));assert.equal(c.LISTING_VERSION,1);
});
test('reference uses shared feature enum, bounded opaque source IDs, and unambiguous tuple identity',()=>{
 for(const feature of channel.CHANNEL_FEATURES)assert.ok(c.parseListingRef({...ref,feature}));
 for(const kind of c.LISTING_KINDS)assert.ok(c.parseListingRef({...ref,kind}));
 reject(c.parseListingRef,ref,[{feature:'wallet'},{feature:'arts'},{kind:'unknown'},{sourceId:''},{sourceId:' x'},{sourceId:'x\n'},{sourceId:'x'.repeat(257)},{table:'goodies_products'},{ownerId:'private'}]);
 const keys=new Set();for(const feature of channel.CHANNEL_FEATURES)for(const kind of c.LISTING_KINDS)for(const sourceId of ['a:b','a/b','a,b','["a","b"]','é','餐'])keys.add(c.listingRefKey({feature,kind,sourceId}));
 assert.equal(keys.size,channel.CHANNEL_FEATURES.length*c.LISTING_KINDS.length*6);assert.throws(()=>c.listingRefKey({...ref,sourceId:''}));
});
test('money is exact decimal minor units with bounded canonical shape, not floating point or an implied currency',()=>{
 assert.deepEqual(c.parseListingMoney(money),money);
 for(const minor of ['0','999999999999999999999999999999'])assert.ok(c.parseListingMoney({...money,minor}));
 reject(c.parseListingMoney,money,[{minor:100},{minor:'-1'},{minor:'01'},{minor:'1.0'},{minor:'1e2'},{minor:'1'.repeat(31)},{currency:'htg'},{currency:''},{exponent:-1},{exponent:10},{exponent:2.5},{value:1}]);
});
test('price variants enforce explicit money, ordered compatible ranges, expiry and no fabricated quote or free price',()=>{
 const p=v=>c.parseListingPrice(v,context.serverTime);
 for(const kind of ['exact','from','currentBid'])assert.ok(p({...price,kind}));
 for(const kind of ['quoteRequired','unavailable'])assert.ok(p({...price,kind,amount:undefined}));
 assert.ok(p({...price,kind:'free',amount:{...money,minor:'0'}}));
 assert.ok(p({...price,kind:'range',amount:{...money,minor:'99999999999999999999999999998'},max:{...money,minor:'99999999999999999999999999999'}}));
 reject(p,price,[{kind:'free'},{kind:'free',amount:undefined},{kind:'quoteRequired'},{kind:'unavailable'},{kind:'range'},{max:money},{amount:undefined},{validUntil:context.serverTime},{observedAt:future},{observedAt:'2026-02-30T04:59:00Z'},{unit:'unknown'},{indicative:1}]);
 for(const max of [{...money,minor:'99'},{...money,currency:'USD'},{...money,exponent:0}])assert.equal(p({...price,kind:'range',max}),null);
});
test('optional conversion must contain explicit rate provenance, different currency and unexpired values; no rate calculation',()=>{
 const p=v=>c.parseListingPrice(v,context.serverTime),conversion={amount:{...money,currency:'USD',minor:'1'},rateRef:'rate-fixture',asOf:observed,expiresAt:future};
 assert.ok(p({...price,conversion}));
 for(const patch of [{rateRef:''},{asOf:future},{expiresAt:context.serverTime},{amount:money},{secret:'x'}])assert.equal(p({...price,conversion:{...conversion,...patch}}),null);
 assert.equal(p({...price,kind:'range',max:money,conversion}),null);
 assert.equal(p({...price,kind:'quoteRequired',amount:undefined,conversion}),null);
});
test('media requires real positive proportions, HTTPS locator, access flag, identity/version and authorization expiry',()=>{
 const m=v=>c.parseListingMedia(v,context.serverTime);assert.deepEqual(m(media),media);
 assert.ok(m({...media,type:'video',access:'authorized',expiresAt:future,posterUrl:'https://example.invalid/poster'}));
 reject(m,media,[{width:0},{height:-1},{width:1.5},{height:Infinity},{width:100001},{thumbnailUrl:'javascript:alert(1)'},{thumbnailUrl:'http://example.invalid/image'},{thumbnailUrl:'https://user:pass@example.invalid/image'},{thumbnailUrl:'https://example.invalid\\@evil.invalid/'},{thumbnailUrl:undefined},{type:'file'},{version:''},{access:'authorized'},{expiresAt:context.serverTime},{privatePath:'secret'}]);
});
test('market and temporal consistency fail closed, source target must match, private and unknown fields rejected',()=>{
 const p=v=>c.parseDiscoveryListing(v,context);
 reject(p,listing,[{marketIds:[]},{marketIds:[other]},{marketIds:[context.marketId,context.marketId]},{marketIds:['HT']},{marketIds:new Array(1)},{availability:'unknown'},{availability:'unavailable'},{title:' '},{sourceRevision:''},{categoryIds:['x','x']},{categoryIds:new Array(1)},{media:[media,media]},{media:new Array(1)},{target:{type:'listing',ref:{...ref,sourceId:'other'}}},{target:{type:'listing',ref,href:'https://example.invalid'}},{target:{type:'feature',feature:'goodies'}},{sourceUpdatedAt:future},{observedAt:future},{validUntil:context.serverTime},{publishedAt:future},{deadline:context.serverTime},{validUntil:'2026-02-30T05:01:00Z'},{validUntil:'2026-12-05T13:01:00+08:00'},{distanceMeters:-1},{business_id:'private'},{userId:'private'},{details:{secret:'x'}},{badges:[{kind:'unapproved',text:'claim'}]}]);
 assert.equal(c.parseDiscoveryListing(listing,{...context,marketId:other}),null);assert.equal(c.parseDiscoveryListing(listing,{...context,serverTime:future}),null);
 assert.ok(p({...listing,marketIds:[context.marketId,other],availability:'scheduleRequired',deadline:future}));
});
test('optional public merchant, rating, activity and offer reference retain distinct meanings and reject malformed/private metadata',()=>{
 const merchant={publicId:'public-merchant',displayName:'Synthetic merchant',verified:false};
 const p=v=>c.parseDiscoveryListing(v,context),ratings={subject:'merchant',value:4.5,count:2},activity={kind:'sold',count:0,asOf:observed};
 assert.deepEqual(p({...listing,merchant,ratings,activity,offerRef:{...ref,kind:'voucher'}}).ratings,ratings);
 reject(p,listing,[{merchant:{...merchant,privateEmail:'private'}},{ratings},{ratings:{subject:'listing',value:5.1,count:1}},{ratings:{subject:'listing',value:4,count:0}},{activity:{...activity,count:-1}},{activity:{...activity,asOf:future}},{offerRef:{...ref,feature:'unknown'}}]);
});
test('real Phase 2.2 envelope accepts only validated listing entries; rejects category mixing, malformed body and wrong context',()=>{
 const entry={type:'listing',entryId:c.listingRefKey(ref),listing},request={v:1,channel:'forYou',contextRevision:'server-context',limit:20};
 const page={v:1,channel:request.channel,requestId:'r',contextRevision:request.contextRevision,generation:'g',serverTime:context.serverTime,validUntil:future,entries:[entry],nextCursor:null,hasMore:false,coverage:'complete'};
 const decode=x=>c.parseListingEntry(x,context);assert.deepEqual(channel.parseChannelPage(page,request,decode).entries,[entry]);
 assert.equal(channel.parseChannelPage({...page,entries:[{...entry,listing:{...listing,marketIds:[other]}}]},request,decode),null);
 assert.equal(channel.parseChannelPage({...page,entries:[entry,entry]},request,decode),null);
 for(const patch of [{type:'sponsored'},{type:'editorial'},{type:'category'},{entryId:''},{listing:undefined},{private:'x'}])assert.equal(decode({...entry,...patch}),null);
 assert.equal(channel.parseChannelPage({...page,contextRevision:'other'},request,decode),null);
});

test('listing entry identity is the canonical source tuple, including opaque IDs at the reference limit',()=>{
 const canonical={type:'listing',entryId:c.listingRefKey(ref),listing};
 assert.ok(c.parseListingEntry(canonical,context));
 assert.equal(c.parseListingEntry({...canonical,entryId:'unrelated-to-source'},context),null);
 assert.equal(c.parseListingEntry({...canonical,entryId:JSON.stringify([ref.feature,ref.kind,'another'])},context),null);
 assert.equal(c.parseListingEntry({...canonical,entryId:JSON.stringify([ref.feature,ref.kind,ref.sourceId],null,1)},context),null);
 const longRef={...ref,sourceId:'"'.repeat(256)},longListing={...listing,ref:longRef,target:{type:'listing',ref:longRef}};
 const entry={type:'listing',entryId:c.listingRefKey(longRef),listing:longListing};
 const req={v:1,channel:'forYou',contextRevision:'server-context',limit:1},page={v:1,channel:'forYou',contextRevision:req.contextRevision,requestId:'r',generation:'g',serverTime:context.serverTime,validUntil:future,entries:[entry],nextCursor:null,hasMore:false,coverage:'complete'};
 assert.ok(channel.parseChannelPage(page,req,x=>c.parseListingEntry(x,context)));
});
test('Unicode title length agrees with PostgreSQL code points and listing lifetime cannot exceed nested expiry',()=>{
 assert.ok(c.parseDiscoveryListing({...listing,title:'🌎'.repeat(512)},context));
 assert.equal(c.parseDiscoveryListing({...listing,title:'🌎'.repeat(513)},context),null);
 const soon='2026-12-05T05:00:01Z';
 for(const changed of [{price:{...price,validUntil:soon}},{media:[{...media,access:'authorized',expiresAt:soon}]},{price:{...price,conversion:{amount:{...money,currency:'USD'},rateRef:'rate',asOf:observed,expiresAt:soon}}},{deadline:soon}]){
  assert.equal(c.parseDiscoveryListing({...listing,...changed},context),null);
  assert.ok(c.parseDiscoveryListing({...listing,...changed,validUntil:soon},context));
 }
});
