const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const base=fs.existsSync('src/lib/homeCarouselContract.ts')?'src/lib':'src/features/admin/lib';
const read=file=>fs.readFileSync(path.join(base,file),'utf8');
function load(file,req=()=>{throw Error('unexpected import')}){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(read(file),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText)(req,m,m.exports);return m.exports;}
const contract=load('homeCarouselContract.ts');
const react={createElement:(type,props,...children)=>({type,props,children})};
const {HomeCarouselStage}=load('HomeCarouselStage.tsx',name=>name==='react'?react:name==='react-native'?{View:'View'}:name==='./homeCarouselContract'?contract:undefined);
test('actual stage fixes footprint at 244dp and anchors both animated children outside normal layout flow',()=>{
 const a={id:'category'},b={id:'teaser'},stage=HomeCarouselStage({carousel:a,teaser:b});
 assert.equal(stage.type,'View');assert.equal(stage.props.testID,'home-carousel-stage');
 assert.deepEqual(stage.props.style,{height:244,flexShrink:0,marginTop:6,overflow:'hidden',position:'relative'});
 assert.equal(stage.children.length,2);const [top,bottom]=stage.children;
 assert.deepEqual(top.props.style,{position:'absolute',top:0,left:0,right:0});
 assert.deepEqual(bottom.props.style,{position:'absolute',bottom:0,left:0,right:0});
 assert.equal(top.props.pointerEvents,'box-none');assert.equal(bottom.props.pointerEvents,'box-none');
 assert.equal(top.children[0],a);assert.equal(bottom.children[0],b);
 for(let i=0;i<=1000;i++){const p=i/1000,h=contract.carouselIndicator(p).height,t=156*(1-p);assert.ok(Math.abs(h+t-stage.props.style.height)<1e-9);assert.equal(stage.props.style.height,244);}
});
test('real screen contains both teaser paths inside fixed stage, banner and feed outside',()=>{
 const consumer=base==='src/lib';
 const screen=fs.readFileSync(consumer?'src/screens/Main/mainHomeScreen.tsx':'src/features/admin/screens/content/HomePagePreview.tsx','utf8');
 const start=screen.indexOf('<HomeCarouselStage'),close=screen.indexOf('\n    />',screen.indexOf('teaser={',start));assert.ok(start>0&&close>start);
 const stage=screen.slice(start,close);
 assert.match(stage,/carousel=\{<(MainDragCarousel|CategoryCarousel)/);assert.match(stage,/teaser=\{[\s\S]*<HomeNeutralTeaser/);
 assert.ok(consumer?stage.includes('<TeaserRow'):stage.includes('<Animated.View'));
 const after=screen.slice(close);assert.ok(after.includes('<HomeNeutralBanner'));assert.ok(after.includes(consumer?'<MainPromoBanner':'testID="home-promo-banner"'));
 if(consumer){
  const feed=screen.indexOf('const renderHomeFeed=');
  assert.ok(feed>0&&feed<start);
  assert.match(screen.slice(feed,start),/<HomeFeed\b/);
  assert.doesNotMatch(stage,/renderHomeFeed|<HomeFeed\b/);
  assert.match(after,/renderFeed=\{renderHomeFeed\}/);
  assert.match(after,/:renderHomeFeed\(/);
 }else assert.ok(after.includes('<HomeStateSurface'));
});
