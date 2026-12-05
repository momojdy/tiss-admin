const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
test('market entry preview mirrors the consumer without adding live market policy',()=>{
  const consumerRoot = process.env.HOME_CONSUMER_ROOT;
  assert.ok(consumerRoot,'Set HOME_CONSUMER_ROOT to the consumer checkout');
  const notice = read('src/features/admin/screens/content/MarketEntryNotice.tsx');
  assert.equal(notice,fs.readFileSync(path.join(consumerRoot,'src/screens/Main/home/MarketEntryNotice.tsx'),'utf8'));
  assert.equal(read('src/features/admin/lib/wantissHomeContent.ts'),fs.readFileSync(path.join(consumerRoot,'src/lib/wantissHomeContent.ts'),'utf8'));
  const preview = read('src/features/admin/screens/content/HomePagePreview.tsx');
  assert.ok(preview.includes('editMode ? onSelect?.("market_selector") : setMarketEntryOpen(true)'));
  assert.ok(preview.includes('visible={!editMode && marketEntryOpen} onClose={() => setMarketEntryOpen(false)}'));
  assert.ok(preview.includes('if (editMode) setMarketEntryOpen(false)'));
  assert.ok(preview.includes('paddingLeft: 12, paddingBottom: 15, paddingRight: 8'));
  assert.ok(preview.includes('name="pin" size={26} color={MAGENTA}'));
  assert.ok(notice.includes('onRequestClose={dismiss}'));
  assert.doesNotMatch(notice,/supabase|AsyncStorage|expo-location|user_settings|requestPermissions|onSelect/i);
});

test('catalogue adapter, paired wrapper and migration are synchronized',()=>{
  const consumerRoot=process.env.HOME_CONSUMER_ROOT;
  assert.ok(consumerRoot);
  const consumer=file=>fs.readFileSync(path.join(consumerRoot,file),'utf8');
  assert.equal(read('src/features/admin/screens/content/MarketCatalogue.ts'),consumer('src/screens/Main/home/MarketCatalogue.ts'));
  assert.equal(read('src/features/admin/screens/content/MarketSelection.ts'),consumer('src/screens/Main/home/MarketSelection.ts'));
  assert.equal(read('src/features/admin/screens/content/MarketWheel.ts'),consumer('src/screens/Main/home/MarketWheel.ts'));
  assert.equal(read('src/features/admin/screens/content/ConnectedMarketEntry.tsx').replace('../../lib/supabase','../../../lib/supabase'),consumer('src/screens/Main/home/ConnectedMarketEntry.tsx'));
  assert.equal(read('supabase/migrations/20261204182451_wantiss_shopping_market_catalogue.sql'),consumer('supabase/migrations/20261204182451_wantiss_shopping_market_catalogue.sql'));
  assert.equal(read('supabase/migrations/20261204190104_wantiss_admin_add_shopping_market.sql'),consumer('supabase/migrations/20261204190104_wantiss_admin_add_shopping_market.sql'));
  assert.equal(read('src/features/admin/screens/content/MarketCountryReference.ts'),consumer('src/data/countries.ts'));
  assert.equal(read('supabase/migrations/20261204192250_wantiss_customer_shopping_preference.sql'),consumer('supabase/migrations/20261204192250_wantiss_customer_shopping_preference.sql'));
  assert.equal(read('supabase/migrations/20261204202458_wantiss_home_market_publication_validation.sql'),consumer('supabase/migrations/20261204202458_wantiss_home_market_publication_validation.sql'));
  const preview=read('src/features/admin/screens/content/HomePagePreview.tsx');
  assert.ok(preview.includes("import { ConnectedMarketEntry as MarketEntryNotice } from './ConnectedMarketEntry'"));
  assert.ok(preview.includes('visible={!editMode && marketEntryOpen}'));
});

 test('market targeting uses same consumer contract, live catalogue and isolated preview',()=>{
 const editor=read('src/features/admin/screens/content/HomePageEditor.tsx');
 const preview=read('src/features/admin/screens/content/HomePagePreview.tsx');
 assert.ok(editor.includes('readMarketCountries(supabase, signal)'));
 assert.ok(editor.includes('!scopesValid'));
 assert.ok(editor.includes('previewMarketId={effectivePreview}'));
 assert.ok(editor.includes('parseHomeMarketIds(draft[group+\'_market_ids\'])'));
 assert.ok(preview.includes('homeMarketEligibility(copy, previewMarketId)'));
 for(const group of ['teaser','banner','popup'])assert.ok(preview.includes('eligible.'+group));
 assert.doesNotMatch(editor,/savePreferredMarket|wantiss_shopping_preferences/);
 });

test('Phase 1.9 migration mirrored byte-for-byte',()=>{const p='supabase/migrations/20261204202608_wantiss_admin_market_controls.sql';assert.equal(read(p),fs.readFileSync(path.join(process.env.HOME_CONSUMER_ROOT,p),'utf8'));});

test('Phase 2.1 channel identity and pending content state mirror consumer; edit mode remains non-navigating',()=>{
 const ts=require('typescript'),consumer=process.env.HOME_CONSUMER_ROOT;
 const source=read('src/features/admin/lib/homeChannelSelection.ts'),m={exports:{}};
 assert.equal(source,fs.readFileSync(path.join(consumer,'src/lib/homeChannelSelection.ts'),'utf8'));
 new Function('module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports);
 const {HOME_CHANNELS,selectHomeChannel,homeChannelLabelKey}=m.exports;
 let state={channel:'forYou'};
 for(const item of HOME_CHANNELS){state=selectHomeChannel(state,undefined,item.id);assert.equal(state.channel,item.id);assert.equal(homeChannelLabelKey(state.channel),item.labelKey);}
 const preview=read('src/features/admin/screens/content/HomePagePreview.tsx'),editor=read('src/features/admin/screens/content/HomePageEditor.tsx');
 assert.ok(preview.includes('editMode ? onSelect?.(item.labelKey) : setTab(item.id)'));
 assert.ok(preview.includes("onPress={()=>setTab('categories')}"));
 assert.ok(preview.includes('h(homeChannelLabelKey(channelResource.channel))'));
 assert.ok(preview.includes('<HomeStateSurface state={visualState}'));
 assert.ok(editor.includes('HOME_STATE_FIELDS.map'));
 assert.doesNotMatch(preview,/MASONRY/);
});

require('./home-channel-contract.test.cjs');
test('Phase 2.2 shared versioned channel contract and fixture suite match consumer',()=>{
 const consumer=process.env.HOME_CONSUMER_ROOT;
 assert.equal(read('src/features/admin/lib/homeChannelContract.ts'),fs.readFileSync(path.join(consumer,'src/lib/homeChannelContract.ts'),'utf8'));
 assert.equal(read('tests/home-channel-contract.test.cjs').replace("'../src/features/admin/lib'","'../src/lib'"),fs.readFileSync(path.join(consumer,'tests/home-channel-contract.test.cjs'),'utf8'));
 assert.ok(read('src/features/admin/screens/content/HomePagePreview.tsx').includes('useChannelContent(tab,'));
});

require('./home-channel-content.test.cjs');
test('Phase 2.3 channel lifecycle and fixtures mirror consumer; preview has no authenticated source',()=>{
 const consumer=process.env.HOME_CONSUMER_ROOT;
 for(const file of ['homeChannelContent.ts','useChannelContent.ts'])assert.equal(read('src/features/admin/lib/'+file),fs.readFileSync(path.join(consumer,'src/lib',file),'utf8'));
 assert.equal(read('tests/home-channel-content.test.cjs').replace("'../src/features/admin/lib'","'../src/lib'"),fs.readFileSync(path.join(consumer,'tests/home-channel-content.test.cjs'),'utf8'));
 assert.ok(read('src/features/admin/screens/content/HomePagePreview.tsx').includes("useChannelContent(tab,{scope:editMode?'editor-edit':'editor-preview',marketId:previewMarketId,navigationRevision:order})"));
});

require('./home-state-presentation.test.cjs');

test('Home restored state surfaces and state fixtures exactly mirror consumer',()=>{
 const consumer=process.env.HOME_CONSUMER_ROOT;
 for(const file of ['HomeStateSurface.tsx','homeStatePresentation.ts'])assert.equal(read('src/features/admin/lib/'+file),fs.readFileSync(path.join(consumer,'src/lib',file),'utf8'));
 assert.equal(read('tests/home-state-presentation.test.cjs').replace("'../src/features/admin/lib'","'../src/lib'"),fs.readFileSync(path.join(consumer,'tests/home-state-presentation.test.cjs'),'utf8'));
 const editor=read('src/features/admin/screens/content/HomePageEditor.tsx'),preview=read('src/features/admin/screens/content/HomePagePreview.tsx');
 assert.ok(editor.includes('HOME_VISUAL_STATES.map'));assert.ok(editor.includes('HOME_STATE_FIELDS.map'));assert.ok(preview.includes('previewState??selectHomeVisualState'));
 assert.ok(preview.includes('HomeNeutralBanner'));assert.ok(preview.includes('HomeNeutralTeaser'));
});

require('./home-channel-scroll.test.cjs');
test('Phase 2.4 shared scroll memory and vertical body mirror Consumer',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;for(const file of ['homeScrollMemory.ts','HomeChannelScrollView.tsx','homeStatePresentation.ts'])assert.equal(read('src/features/admin/lib/'+file),fs.readFileSync(path.join(consumer,'src/lib',file),'utf8'));assert.equal(read('tests/home-channel-scroll.test.cjs').replace("'../src/features/admin/lib'","'../src/lib'"),fs.readFileSync(path.join(consumer,'tests/home-channel-scroll.test.cjs'),'utf8'));assert.ok(read('src/features/admin/screens/content/HomePagePreview.tsx').includes('<HomeChannelScrollView scope={homeScrollScope('));});

test('Phase 2.4 remounted category carousel synchronizes progress, settles interrupted motion and unlocks scrolling on cleanup',()=>{const source=read('src/features/admin/screens/content/HomeCategoryCarousel.tsx');const callback=source.match(/p\.stopAnimation\((value=>\{sync\(value\);[^\n]+?\})\);/);assert.ok(callback);for(const value of [0,.2,.5,.8,1]){const synced=[],targets=[];const run=new Function('sync','Animated','p','EASE_OUT_CUBIC','CAROUSEL_SETTLE_MS','return ('+callback[1]+')')(v=>synced.push(v),{timing:(_p,opts)=>({start:()=>{assert.equal(opts.duration,450);targets.push(opts.toValue)}})},{},null,450);run(value);assert.deepEqual(synced,[value]);assert.deepEqual(targets,value>0&&value<1?[value>=.5?1:0]:[]);}assert.match(source,/p\.removeListener\(id\);\s*dragCb\.current\(false\)/);});

require('./home-channel-cache.test.cjs');
test('Phase 2.5 channel cache and fixtures mirror consumer, preview cache stays outside remounting body',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;assert.equal(read('src/features/admin/lib/homeChannelCache.ts'),fs.readFileSync(path.join(consumer,'src/lib/homeChannelCache.ts'),'utf8'));assert.equal(read('tests/home-channel-cache.test.cjs').replace("'../src/features/admin/lib'","'../src/lib'"),fs.readFileSync(path.join(consumer,'tests/home-channel-cache.test.cjs'),'utf8'));const preview=read('src/features/admin/screens/content/HomePagePreview.tsx');assert.ok(preview.indexOf('const channelController=useChannelContent')<preview.indexOf('<HomeChannelScrollView'));});

require('./home-channel-admin.test.cjs');
test('Phase 2.7 published channel configuration and schema match consumer',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;for(const file of ['wantissHomeContent.ts','homeChannelSelection.ts','homeChannelContent.ts','useChannelContent.ts'])assert.equal(read('src/features/admin/lib/'+file),fs.readFileSync(path.join(consumer,'src/lib',file),'utf8'));assert.equal(read('supabase/migrations/20261204221459_wantiss_home_channel_publication_validation.sql'),fs.readFileSync(path.join(consumer,'supabase/migrations/20261204221459_wantiss_home_channel_publication_validation.sql'),'utf8'));const editor=read('src/features/admin/screens/content/HomePageEditor.tsx'),preview=read('src/features/admin/screens/content/HomePagePreview.tsx');assert.ok(editor.includes('changeChannel(id,\'toggle\')'));assert.ok(preview.includes('visibleHomeChannels(order).map'));});

require('./home-gestures.test.cjs');
test('Phase 2.8 shared gesture policy, responder and body exactly mirror consumer',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;for(const file of ['homeGesturePolicy.ts','useHomeCarouselGesture.ts','HomeChannelScrollView.tsx'])assert.equal(read('src/features/admin/lib/'+file),fs.readFileSync(path.join(consumer,'src/lib',file),'utf8'));assert.equal(read('tests/home-gestures.test.cjs').replace("'../src/features/admin/lib'","'../src/lib'"),fs.readFileSync(path.join(consumer,'tests/home-gestures.test.cjs'),'utf8'));assert.match(read('src/features/admin/screens/content/HomeCategoryCarousel.tsx'),/useHomeCarouselGesture\(p,WIDTH/);});

require('./home-search-input.test.cjs');
test('Phase 3.1 interactive preview shares actual search controls and copy; edit mode retains editor selection',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;assert.equal(read('src/features/admin/lib/HomeSearchInput.tsx'),fs.readFileSync(path.join(consumer,'src/lib/HomeSearchInput.tsx'),'utf8'));assert.equal(read('tests/home-search-input.test.cjs'),fs.readFileSync(path.join(consumer,'tests/home-search-input.test.cjs'),'utf8'));const p=read('src/features/admin/screens/content/HomePagePreview.tsx'),e=read('src/features/admin/screens/content/HomePageEditor.tsx');assert.match(p,/editMode \? \(/);assert.match(p,/HomeSearchInput key=\{JSON\.stringify/);assert.ok(e.includes("f('search_unavailable'"));assert.ok(e.includes("f('search_input_label'"));});

require('./home-listing-contract.test.cjs');
test('Phase 5.1 discovery listing projection and executable fixture suite mirror consumer exactly',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;assert.equal(read('src/features/admin/lib/homeListingContract.ts'),fs.readFileSync(path.join(consumer,'src/lib/homeListingContract.ts'),'utf8'));assert.equal(read('tests/home-listing-contract.test.cjs'),fs.readFileSync(path.join(consumer,'tests/home-listing-contract.test.cjs'),'utf8'));});

require('./home-feature-search.test.cjs');
test('Founder feature name search matcher and tests mirror consumer exactly',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;assert.equal(read('src/features/admin/lib/homeFeatureSearch.ts'),fs.readFileSync(path.join(consumer,'src/lib/homeFeatureSearch.ts'),'utf8'));assert.equal(read('tests/home-feature-search.test.cjs'),fs.readFileSync(path.join(consumer,'tests/home-feature-search.test.cjs'),'utf8'));});

require('./home-goodies-discovery.test.cjs');

require('./home-goodies-editor-preview.test.cjs');
require('./home-goodies-operations-view.test.cjs');

test('4.1 shared Goodies shortcut notice, decoder and fixtures mirror Consumer',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;for(const file of ['goodiesShortcutPolicy.ts','GoodiesShortcutNotice.tsx'])assert.equal(read('src/features/admin/lib/'+file),fs.readFileSync(path.join(consumer,'src/lib',file),'utf8'));assert.equal(read('tests/home-goodies-shortcut.test.cjs'),fs.readFileSync(path.join(consumer,'tests/home-goodies-shortcut.test.cjs'),'utf8'));const preview=read('src/features/admin/screens/content/HomePagePreview.tsx'),editor=read('src/features/admin/screens/content/HomePageEditor.tsx');assert.ok(preview.includes("target==='cat:goodies'"));assert.ok(preview.includes('if(allowPress())setShortcutOpen(true)'));assert.ok(preview.includes('<GoodiesShortcutNotice preview'));assert.ok(editor.includes('goodiesShortcutPreview={goodiesShortcutPreview}'));assert.ok(!preview.includes('get_my_goodies_access_status'));});

test('4.2–4.19 shared shortcut policy, notice and fixture parity; Admin simulation is not buyer navigation',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;for(const file of ['homeFeatureShortcuts.ts','HomeFeatureShortcutNotice.tsx'])assert.equal(read('src/features/admin/lib/'+file),fs.readFileSync(path.join(consumer,'src/lib',file),'utf8'));assert.equal(read('tests/home-feature-shortcuts.test.cjs'),fs.readFileSync(path.join(consumer,'tests/home-feature-shortcuts.test.cjs'),'utf8'));const preview=read('src/features/admin/screens/content/HomePagePreview.tsx'),editor=read('src/features/admin/screens/content/HomePageEditor.tsx');assert.ok(preview.includes('shortcutBySlug(target.slice(4))'));assert.ok(preview.includes('if(allowPress())setFeaturePreview(feature)'));assert.ok(preview.includes('<HomeFeatureShortcutNotice preview'));assert.ok(!preview.includes('dispatchHomeFeatureShortcut('));assert.ok(editor.includes("f('feature_shortcut_unavailable'"));assert.ok(editor.includes("'feature_shortcut_notice'"));});

test('4.21–4.25 paired carousel contract, artwork and fixtures exactly mirror consumer',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;for(const file of ['homeCarouselContract.ts','HomeCategoryIcon.tsx'])assert.equal(read('src/features/admin/lib/'+file),fs.readFileSync(path.join(consumer,'src/lib',file),'utf8'));assert.equal(read('tests/home-carousel-contract.test.cjs'),fs.readFileSync(path.join(consumer,'tests/home-carousel-contract.test.cjs'),'utf8'));const carousel=read('src/features/admin/screens/content/HomeCategoryCarousel.tsx'),preview=read('src/features/admin/screens/content/HomePagePreview.tsx'),editor=read('src/features/admin/screens/content/HomePageEditor.tsx');assert.ok(carousel.includes('carouselEntries(WIDTH)'));assert.ok(carousel.includes('testID="home-category-indicator"'));assert.ok(preview.includes('<HomeCategoryIcon item={item}'));assert.ok(editor.includes("HOME_CATEGORIES.map((label) => 'cat:' + homeCategorySlug(label))"));assert.ok(editor.includes("'cat_' + slug + '_asset_key'"));});

test('4.24 server registry, migration and portable tests mirror consumer; editor only inspects policies',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;for(const file of ['featureEntryRegistry.ts','homeFeatureShortcuts.ts','HomeFeatureShortcutNotice.tsx','GoodiesShortcutNotice.tsx','wantissHomeContent.ts'])assert.equal(read('src/features/admin/lib/'+file),fs.readFileSync(path.join(consumer,'src/lib',file),'utf8'));for(const file of ['tests/feature-entry-registry.test.cjs','supabase/migrations/20261205145954_wantiss_feature_entry_registry_v1.sql','supabase/migrations/20261205162053_wantiss_feature_entry_registry_v2.sql','supabase/migrations/20261205164939_wantiss_feature_entry_registry_v3.sql'])assert.equal(read(file),fs.readFileSync(path.join(consumer,file),'utf8'));const panel=read('src/features/admin/screens/content/FeatureEntryRegistryPanel.tsx'),editor=read('src/features/admin/screens/content/HomePageEditor.tsx');assert.ok(panel.includes('supabase.rpc(FEATURE_ENTRY_RPC)'));assert.ok(panel.includes('read-only'));assert.ok(editor.includes('<FeatureEntryRegistryPanel />'));assert.ok(!/\.insert\(|\.update\(|\.delete\(|\.upsert\(|publishCms/.test(panel));assert.ok(editor.includes("f('feature_shortcut_loading'"));});

test('fixed carousel stage, neutral promo source and regression suite exactly mirror consumer',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;for(const file of ['HomeCarouselStage.tsx','HomeStateSurface.tsx'])assert.equal(read('src/features/admin/lib/'+file),fs.readFileSync(path.join(consumer,'src/lib',file),'utf8'));assert.equal(read('tests/home-carousel-stage.test.cjs'),fs.readFileSync(path.join(consumer,'tests/home-carousel-stage.test.cjs'),'utf8'));});

test('V3 normal feature entry and source readiness are separate in Admin; no duplicate shell contract',()=>{const panel=read('src/features/admin/screens/content/FeatureEntryRegistryPanel.tsx');assert.ok(panel.includes("policy==='legacy_source'?'Connected'"));assert.ok(panel.includes('canonical feature policies · v3'));assert.ok(panel.includes('SOURCE_NOT_CONNECTED'));assert.ok(panel.includes('Source operations are not connected yet'));assert.ok(!fs.existsSync('src/features/admin/lib/restrictedFeatureContract.ts'));assert.ok(!read('src/features/admin/screens/content/HomePageEditor.tsx').includes("f('feature_shortcut_preview_restricted'"));assert.ok(!read('src/features/admin/lib/HomeFeatureShortcutNotice.tsx').includes("entry.boundary==='restricted'"));});

test('Home slogan typography uses the same bundled font hook in both preview modes',()=>{const consumer=process.env.HOME_CONSUMER_ROOT;assert.equal(read('src/features/admin/lib/useHomeSloganStyle.ts'),fs.readFileSync(path.join(consumer,'src/lib/useHomeSloganStyle.ts'),'utf8'));const p=read('src/features/admin/screens/content/HomePagePreview.tsx');assert.ok(p.includes('style={sloganStyle}'));assert.ok(p.includes('<HomeSloganCarousel slogans={slogans} sloganStyle={sloganStyle}/>'));assert.equal(read('src/features/admin/lib/HomeSloganCarousel.tsx'),fs.readFileSync(path.join(consumer,'src/lib/HomeSloganCarousel.tsx'),'utf8'));assert.ok(p.includes('const sloganStyle=useHomeSloganStyle()'));});
