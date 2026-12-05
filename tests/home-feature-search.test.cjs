const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),consumer=fs.existsSync(path.join(root,'src/lib/homeFeatureSearch.ts')),base=path.join(root,consumer?'src/lib':'src/features/admin/lib');
function load(file,req){const m={exports:{}};const output=ts.transpileModule(fs.readFileSync(path.join(base,file),'utf8'),{fileName:file,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});assert.equal(output.diagnostics.length,0);new Function('require','module','exports',output.outputText)(req,m,m.exports);return m.exports;}
const selection=load('homeChannelSelection.ts',()=>assert.fail('unexpected dependency'));
const channel=load('homeChannelContract.ts',id=>{assert.equal(id,'./homeChannelSelection');return selection;});
const {matchHomeFeatureNames:match}=load('homeFeatureSearch.ts',id=>{assert.equal(id,'./homeChannelContract');return channel;});
const allowed=[...channel.CHANNEL_FEATURES],baseUrl='https://raw.githubusercontent.com/momojdy/tiss_icons_assets/refs/heads/main/';
test('Goodie resolves Goodies with the official brand asset and typed feature destination',()=>{
 for(const q of ['goodie','Goodies','  GOODIE  ','Ｇｏｏｄｉｅ'])assert.deepEqual(match(q,['goodies']),[{type:'feature',feature:'goodies',title:'Goodies',logoUrl:baseUrl+'Goodies.PNG',target:{type:'feature',feature:'goodies'}}]);
});
test('feature matches fail closed for absent, unknown, malformed or nonmatching release input',()=>{
 for(const grants of [undefined,null,{},[],['stayz'],['goodies','unknown'],['goodies','goodies'],new Array(1)])assert.deepEqual(match('goodie',grants),[]);
 for(const q of [null,1,'',' ','&','goodies\n','goodies food','https://example.invalid','x'.repeat(257),'wallet','more','sourcing','potssy'])assert.deepEqual(match(q,allowed),[]);
 assert.deepEqual(match('g',['glowz']).map(x=>x.feature),['glowz']);
});
test('known names/aliases share existing brand identities; no fictitious logo for unavailable feature',()=>{
 for(const [q,id,file] of [['stayz','stayz','stays.PNG'],['stays','stayz','stays.PNG'],['dealz','dealz','Deals.PNG'],['deals','dealz','Deals.PNG'],['arts & lits','artsLits','Arts_lits.PNG'],['top up','topup','Topup.PNG'],['rideza','rideza','Rideza%20.PNG'],['prezo','prezo','Prezo%20.PNG']]){
   const [result]=match(q,allowed);assert.equal(result.feature,id);assert.equal(result.logoUrl,baseUrl+file);assert.equal(result.target.feature,id);
 }
 assert.deepEqual(match('sourcingPlus',['sourcingPlus']),[]);
});
test('all 19 searchable brand assets match the actual local homepage carousel registry',()=>{
 const file=consumer?'src/screens/Main/home/MainDragCarousel.tsx':'src/features/admin/screens/content/HomeCategoryCarousel.tsx';
 const source=fs.readFileSync(path.join(root,file),'utf8');
 const carousel=load('homeCarouselContract.ts',()=>assert.fail('unexpected dependency'));
 assert.match(source,/carouselEntries\(/);
 assert.equal(carousel.CAROUSEL_BASE,baseUrl);
 const rows=carousel.CATEGORY_BRANDS.map(item=>[item.label,item.file]);
 assert.equal(rows.length,20);let seen=new Set();
 for(const [label,file] of rows){if(label==='More')continue;const result=match(label,allowed).find(x=>x.title===label);assert.ok(result,label);assert.equal(result.logoUrl,baseUrl+file);assert.ok(!seen.has(result.feature));seen.add(result.feature);}
 assert.equal(seen.size,19);
});
