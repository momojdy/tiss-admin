const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const repo=path.resolve(__dirname,'..');
const admin=fs.existsSync(path.join(repo,'src/features/admin/screens/content/konsolissPreview'));
const screen=path.join(repo,admin?'src/features/admin/screens/content/konsolissPreview':'src/screens/Konsoliss');
const {KONSOLISS_COPY_DEFAULTS:defaults,KONSOLISS_IMAGE_SLOTS:slots,KONSOLISS_LOCALES:locales,konsolissLocaleDefaults}=require(path.join(screen,'cms/catalog.ts'));
const read=name=>fs.readFileSync(path.join(screen,name),'utf8');
const hash=name=>crypto.createHash('sha256').update(fs.readFileSync(path.join(screen,name))).digest('hex');
const names=Object.keys(defaults).filter(key=>key.startsWith('sourcing.')&&!key.startsWith('sourcing.flow.'));
const {sourcingLayout,SOURCING_CARD_COLORS,SOURCING_THEMES}=require(path.join(screen,'sourcing/layout.ts'));
test('reference geometry and colors are stable at actual phone-frame widths, not global window width',()=>{
 const reference=sourcingLayout(375);
 const near=(a,b)=>assert.ok(Math.abs(a-b)<.01,a+' != '+b);
 near(reference.margin,52/3);near(reference.gap,34/3);near(reference.cardWidth,493.5/3);near(reference.cardMinHeight,698/3);near(reference.artworkSize,150);
 assert.equal(SOURCING_CARD_COLORS.card,'#FFF9C2');assert.equal(SOURCING_CARD_COLORS.title,'#2B1210');assert.equal(SOURCING_CARD_COLORS.description,'#7A5A52');
 assert.equal(SOURCING_THEMES.light.page,'#FFFBD4');assert.equal(SOURCING_THEMES.dark.page,'#17100F');
 assert.equal(SOURCING_THEMES.light.accent,'#A90E02');assert.equal(SOURCING_THEMES.dark.accent,'#FF5B4A');
 for(const width of [320,360,375,390,430,768]){
  const l=sourcingLayout(width);
  assert.ok(Number.isFinite(l.cardWidth)&&l.cardWidth>0&&l.artworkSize>0);
  near(l.margin*2+l.gap+l.cardWidth*2,l.width);
  assert.ok(l.artworkSize+14*l.scale<=l.cardWidth);
  assert.ok(l.artworkSize<l.cardMinHeight);
  assert.ok(l.width<=width);
 }
 assert.equal(sourcingLayout(0).width,0);
 const ui=read('sourcing/KonsolissSourcingLanding.tsx');
 assert.match(ui,/onLayout=\{event=>setPageWidth\(event.nativeEvent.layout.width\)\}/);
 assert.match(ui,/const artworkDimensions=\{width:layout.artworkSize,height:layout.artworkSize\}/);
 assert.match(ui,/resizeMode="contain" style=\{artworkDimensions\}/);
 assert.match(ui,/artworkFrame:\{flexShrink:0,alignSelf:'center',overflow:'hidden'\}/);
 assert.match(ui,/backgroundColor:SOURCING_CARD_COLORS.card/);
 assert.doesNotMatch(ui,/aspectRatio\s*:/);
});

test('all twelve source-backed Sourcing+ labels and both artwork slots match the deployed CMS contract',()=>{
 const sql=fs.readFileSync(path.join(repo,'supabase/migrations/20261230054935_konsoliss_refund_policy_copy.sql'),'utf8');
 const declaration=sql.match(/required_labels jsonb := ((?:'(?:[^']|'')*'::jsonb)(?:\s*\|\|\s*'(?:[^']|'')*'::jsonb)*);/s);
 assert.ok(declaration,'combined Sourcing+ and Hub CMS contract');
 const server=Object.assign({},...[...declaration[1].matchAll(/'((?:[^']|'')*)'::jsonb/g)].map(value=>JSON.parse(value[1].replaceAll("''","'"))));
 assert.deepEqual(defaults,server);
 assert.equal(names.length,12);
 for(const locale of locales)for(const name of names)assert.ok(konsolissLocaleDefaults(locale)[name]?.trim(),locale+' '+name);
 for(const slot of ['sourcing.smart.artwork','sourcing.buy.artwork','sourcing.guide.share','sourcing.guide.copy','sourcing.guide.open']){assert.ok(slots.includes(slot));assert.ok(sql.includes("'"+slot+"'"));}
});
test('supplied transparent PNGs are bundled and the landing uses CMS text and art',()=>{
 assert.equal(hash('sourcing/smart-sourcing.png'),'24c4e53c899b408fed930e6d2628e84cac582d4268008f67977f7ca4c9869180');
 assert.equal(hash('sourcing/buy-for-me.png'),'f35c6b2c7af2c00434c9e5a14437fb141f35adf424db4010d02811f2ad57c839');
 const content=read('sourcing/KonsolissSourcingLanding.tsx');
 assert.match(content,/CmsImage slot=\{prefix\+'\.artwork'\}/);
 assert.match(content,/titleKey="sourcing.heading"/);
 assert.match(content,/contentKey=\{key\}/);
 assert.match(content,/benefits:3/);assert.match(content,/benefits:4/);
 assert.doesNotMatch(content,/supabase|fetch\(/);
});
test('both homepage entry points open the real sourcing flow, with offline admin preview',()=>{
 const home=read('konsolissHomeScreen.tsx');
 assert.match(home,/onPress=\{\(\)=>setSh\('sourcing'\)\}/);
 assert.match(home,/k===3\)\{[^}]*setSh\('sourcing'\)/);
 assert.match(home,/<KonsolissSourcingFlow/);
 assert.match(home,/onMenu=\{\(\)=>setQuickMenuOpen\(true\)\}/);
 assert.match(home,/sh!=='load'\s*&&\s*sh!=='sourcing'/);
 const flow=read('sourcing/KonsolissSourcingFlow.tsx');
 assert.match(flow,/fontWeight:'400'/);
 assert.match(flow,/sourcing-platform-compact/);
 assert.match(flow,/api.submit\(/);
 assert.match(flow,/api.transition\(/);
 if(admin){
  const editor=fs.readFileSync(path.join(screen,'../KonsolissEditor.tsx'),'utf8');
  const preview=fs.readFileSync(path.join(screen,'../KonsolissConsumerPreviewScreen.tsx'),'utf8');
  assert.match(editor,/\["sourcing","Sourcing\+"\]/);assert.match(preview,/initialPage=\{hubPage\?'hub':konsoPage\?'konso':sourcingPage\?'sourcing':undefined\}/);
  const manifest=JSON.parse(read('source-manifest.json'));
  for(const name of ['sourcing/smart-sourcing.png','sourcing/buy-for-me.png','sourcing/KonsolissSourcingLanding.tsx','sourcing/layout.ts','sourcing/model.ts','sourcing/KonsolissSourcingFlow.tsx','sourcing/SourcingCheckout.tsx','sourcing/SourcingVideo.tsx','cms/catalog.ts','konsolissHomeScreen.tsx'])assert.equal(hash(name),manifest.generated[name],name);
 }
});

test('Smart Sourcing has a distinct service brief and Buy for Me uses server commission',()=>{
 const m=require(path.join(screen,'sourcing/model.ts'));
 assert.equal(m.validSmartBrief('Supplier','Find verified manufacturers',''),true);
 assert.equal(m.validSmartBrief('Supplier','too short',''),false);
 assert.equal(m.validSmartBrief('Supplier','Find verified manufacturers','0'),false);
 assert.equal(m.SERVICE_CODES.length,7);
 const pricing={commission_bps:500,minimum_cents:200};
 assert.equal(m.commissionCents(1000,pricing),200);
 assert.equal(m.commissionCents(10000,pricing),500);
 const landing=read('sourcing/KonsolissSourcingLanding.tsx');
 assert.match(landing,/height:100/);assert.match(landing,/height:20/);
 assert.match(landing,/width:49,height:42/);assert.match(landing,/\[5,7,10\]/);
 const flow=read('sourcing/KonsolissSourcingFlow.tsx');
 assert.match(flow,/api.submit\(smartKey.current,'smart'/);
 assert.match(flow,/api.submit\(key.current,'buy'/);
 assert.doesNotMatch(flow,/api\.payWallet|konsoliss_sourcing_pay_wallet/);
 assert.match(flow,/checkoutConfirmation/);
 assert.match(flow,/checkoutPayment/);
 assert.match(flow,/service_code:service/);
 for(const locale of locales)for(const name of Object.keys(defaults).filter(n=>n.startsWith('sourcing.flow.')))assert.ok(konsolissLocaleDefaults(locale)[name]?.trim(),locale+' '+name);
});

test('checkout is presentational, applies Konsoliss palette, and rejects stale or mismatched quotes',()=>{
 const {checkoutQuoteValid,validExternal,emptyExternal}=require(path.join(screen,'sourcing/model.ts'));
 const r={id:'r',kind:'buy',items:[{quantity:1}],status:'quote_selected',selected_offer_id:'o',work_state:'not_started'},o={id:'o',request_id:'r',items_usd_cents:500,domestic_usd_cents:0,service_usd_cents:200,lines:[{index:0,quantity:1,usd_cents:500}],total_usd_cents:700,expires_at:new Date(Date.now()+60000).toISOString()},p={request_id:'r',offer_id:'o',status:'awaiting_payment',amount_cents:700};
 assert.equal(checkoutQuoteValid(r,o,p),true);
 assert.equal(checkoutQuoteValid(r,o,{...p,amount_cents:701}),false);
 assert.equal(checkoutQuoteValid(r,{...o,withdrawn_at:'now'},p),false);
 assert.equal(checkoutQuoteValid(r,{...o,expires_at:'2020-01-01'},p),false);
 assert.equal(checkoutQuoteValid(r,o,{...p,request_id:'other'}),false);
 const change={request_id:'r',status:'approved_pending_payment',prior_offer_id:'o',old_total_cents:700,delta_cents:100,revised_offer_id:'new',new_total_cents:800},revised={...o,id:'new',domestic_usd_cents:100,total_usd_cents:800};
 assert.equal(checkoutQuoteValid({...r,work_state:'supplier_change'},revised,{...p,status:'paid'},Date.now(),change),true);
 assert.equal(checkoutQuoteValid({...r,work_state:'supplier_change'},revised,{...p,status:'paid'},Date.now(),{...change,status:'awaiting_approval'}),false);
 assert.equal(validExternal(emptyExternal),false);
 assert.equal(validExternal({name:'QA',phone:'000000',province:'QA',city:'QA',address:'UI fixture only',customer_code:''}),true);
 const checkout=read('sourcing/SourcingCheckout.tsx'),flow=read('sourcing/KonsolissSourcingFlow.tsx');
 assert.match(checkout,/CheckoutFlow/);assert.match(checkout,/CheckoutPaymentOptions/);assert.match(checkout,/SOURCING_THEMES/);
 assert.doesNotMatch(checkout,/supabase|\.rpc\(|payWallet|settle/);assert.doesNotMatch(read('sourcing/model.ts'),/payWallet/);
 assert.match(flow,/confirmSelection/);assert.match(flow,/returnToRequest/);assert.doesNotMatch(flow,/api\.payWallet|p_action:'settle'/);
 if(!admin){const api=read('sourcing/api.ts');assert.doesNotMatch(api,/konsoliss_sourcing_pay_wallet|stripe/);assert.match(api,/konsoliss_sourcing_submit_v2/);assert.match(api,/konsoliss-sourcing-media/);}
});

test('shopping assistant uses a compact search, real references, comparisons and a private conversation',()=>{
 const flow=read('sourcing/KonsolissSourcingFlow.tsx');
 assert.match(flow,/sourcing-search-input/);
 assert.match(flow,/sourcing-platform-compact/);
 assert.match(flow,/activeComparableOffers\(availableOffers\)/);
 assert.match(flow,/productCompare/);
 assert.match(flow,/setSheet\('fees'\)/);
 assert.match(flow,/<ShopGuide/);
 assert.match(flow,/setInterval\(/);
 assert.match(flow,/api\.message\(/);
 assert.match(flow,/smartKey/);
 if(!admin){
  const api=read('sourcing/api.ts');
  assert.match(api,/wantiss_general_discover/);
  assert.match(api,/getGeneralCoverBatch/);
  assert.match(api,/r\.skus\?\.some\(referenceAvailable\)/);assert.match(api,/publishedRecommendation\(p,url\)/);
 }
});

test('reference comparison aligns real listing attributes and never invents unavailable variants or tier discounts',()=>{
 const m=require(path.join(screen,'sourcing/model.ts'));
 const example={id:'p',title:'Fixture product',merchant_name:'Fixture seller',currency:'USD',price_minor:500,category:'Clothing',description:'Cotton specification',weight_grams:210,quantity_minimum_order:2,quantity_price_scope:'product',quantity_price_tiers:[{minimum_quantity:2,unit_price_minor:500},{minimum_quantity:8,unit_price_minor:450}],skus:[{name:'Red M',available:true,stock:3,price_minor:500,option_values:{Color:'Red',Size:'M'}},{name:'Blue L',available:true,price_minor:600,option_values:{Color:'Blue',Size:'L'}},{name:'Green XL',available:false,stock:0,price_minor:100,option_values:{Color:'Green',Size:'XL'}},{name:'Yellow S',available:true,stock:0,price_minor:200,option_values:{Color:'Yellow',Size:'S'}}]};
 const a=m.publishedRecommendation(example,'https://example.invalid/a.jpg'), b=m.publishedRecommendation({...example,id:'b',title:'Other',merchant_name:'Other seller',currency:'HTG',price_minor:1000,quantity_price_scope:'sku',quantity_minimum_order:4,quantity_price_tiers:[],description:'',weight_grams:null,skus:[{name:'Standard',available:true,price_minor:1000}]},'https://example.invalid/b.jpg');
 assert.deepEqual(a.variantPrice,[500,600]);
 assert.deepEqual(a.optionAxes,{Color:['Red','Blue'],Size:['M','L']});
 assert.equal(a.minimumOrder,2);assert.equal(b.minimumOrder,4);
 const rows=m.referenceComparisonRows([a,b],k=>k);
 const get=k=>rows.find(r=>r.key===k).values;
 assert.deepEqual(get('compareUnitPrice'),['USD 5.00 – USD 6.00','HTG 10.00']);
 assert.deepEqual(get('compareSeller'),['Fixture seller','Other seller']);
 assert.deepEqual(get('minimumOrder'),['2','4']);
 assert.deepEqual(get('compareQuantityScope'),['compareMixed','compareSameSku']);
 assert.deepEqual(get('compareWholesale'),['2–7 · USD 5.00\n8+ · USD 4.50','compareNoTiers']);
 assert.deepEqual(get('axis:Color'),['Red, Blue','compareNotListed']);
 assert.deepEqual(get('compareWeight'),['210 g','compareNotListed']);
 assert.deepEqual(get('compareDescription'),['Cotton specification','compareNotListed']);
 assert.equal(m.shouldShowReferenceTop(0),false);assert.equal(m.shouldShowReferenceTop(500),false);assert.equal(m.shouldShowReferenceTop(501),true);
 const flow=read('sourcing/KonsolissSourcingFlow.tsx');
 assert.match(flow,/sourcing-assistant-shortcuts/);assert.match(flow,/platforms\(true\)/);
 assert.match(flow,/sourcing-assistant-return-top/);assert.match(flow,/scrollTo\(\{y:0,animated:true\}\)/);
 assert.match(flow,/shouldShowReferenceTop\(event\.nativeEvent\.contentOffset\.y\)/);
 assert.match(flow,/sourcing-product-comparison-table/);assert.match(flow,/compareRows\.map/);
 assert.match(flow,/r\.values\.map/);
});

test('sourcing parses exact cents and rounds the rate once at merchandise subtotal',()=>{
 const {sourcingCents,commissionCents,money}=require(path.join(screen,'sourcing/model.ts'));
 const policy={commission_bps:500,minimum_cents:200};
 assert.equal(sourcingCents('40,10'),4010);
 assert.equal(sourcingCents(' 0.3 '),30);
 for(const raw of ['','-1','1.005','0x10','3e2','4 00','12..5']) assert.ok(Number.isNaN(sourcingCents(raw)));
 for(const [base,fee] of [[1,200],[4009,200],[4010,201],[10000,500]])assert.equal(commissionCents(base,policy),fee);
 assert.ok(Number.isNaN(commissionCents(5000,{...policy,commission_bps:null})));
 assert.equal(money(null),'—');
});

test('a supplier revision must reconcile the prior obligation, each item and the live delta before approval',()=>{
 const m=require(path.join(screen,'sourcing/model.ts')),now=Date.parse('2026-01-01T00:00:00Z');
 const r={id:'r',kind:'buy',items:[{quantity:2}],status:'quote_selected',work_state:'supplier_change',selected_offer_id:'b'};
 const o={id:'c',request_id:'r',lines:[{index:0,quantity:2,usd_cents:4000}],items_usd_cents:4000,service_usd_cents:200,domestic_usd_cents:100,total_usd_cents:4300,expires_at:new Date(now+1).toISOString()};
 const p={status:'awaiting_payment',request_id:'r',offer_id:'b',amount_cents:3900};
 const change={id:'revision',status:'awaiting_approval',request_id:'r',prior_offer_id:'b',revised_offer_id:'c',old_total_cents:3900,new_total_cents:4300,delta_cents:400};
 assert.ok(m.currentRevision(r,o,p,change,now));
 for(const invalid of [{delta_cents:null},{delta_cents:399},{prior_offer_id:'a'},{request_id:'other'},{new_total_cents:0},{status:'superseded'}])assert.equal(m.currentRevision(r,o,p,{...change,...invalid},now),false);
 for(const invalid of [{lines:[]},{service_usd_cents:null},{total_usd_cents:1},{lines:[{...o.lines[0],quantity:1}]},{lines:[{...o.lines[0],usd_cents:4001}]},{withdrawn_at:'2026-01-01'}])assert.equal(m.currentRevision(r,{...o,...invalid},p,change,now),false);
 assert.equal(m.currentRevision(r,o,p,change,now+1),false);
 assert.equal(m.currentRevision(r,o,{...p,effective_offer_id:'a'},change,now),false);
 const selected={...r,selected_offer_id:'c'},pay={...p,amount_cents:4300,offer_id:'c'};
 assert.equal(m.checkoutQuoteValid(selected,o,pay,now),false);
 assert.ok(m.checkoutQuoteValid({...selected,work_state:null},o,pay,now));
 assert.equal(m.canSelect({...r,status:'quoted'},o,now+1),false);
});

test('sourcing history reaches older requests and merges overlapping pages without duplicates',()=>{
 const {requestPage}=require(path.join(screen,'sourcing/model.ts'));
 const all=Array.from({length:102},(_,i)=>({id:String(i),items:[{quantity:1}]}));
 const a=requestPage(all.slice(0,51),0);assert.equal(a.next,50);assert.equal(a.rows.length,50);
 const b=requestPage(all.slice(49,100),a.next,a.rows);assert.equal(b.rows.length,99);assert.equal(b.next,100);
 const c=requestPage(all.slice(99),b.next,b.rows);assert.equal(c.next,null);assert.deepEqual(c.rows,all);
 assert.deepEqual(requestPage([],0),{rows:[],next:null});
 for(const broken of [null,[null],[{}]])assert.throws(()=>requestPage(broken,0));
});
