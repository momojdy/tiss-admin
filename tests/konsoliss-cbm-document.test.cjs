const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{registerHooks}=require('node:module');
registerHooks({resolve(specifier,context,nextResolve){try{return nextResolve(specifier,context)}catch(error){if(specifier.startsWith('.')&&!specifier.endsWith('.ts'))return nextResolve(specifier+'.ts',context);throw error;}}});
const source=require('node:fs').existsSync(path.resolve(__dirname,'../src/screens/Konsoliss/cbm/document.ts'))?'../src/screens/Konsoliss':'../src/features/admin/screens/content/konsolissPreview';
const imported=Promise.all(['cbm/document.ts','cms/catalog.ts'].map(file=>import(pathToFileURL(path.resolve(__dirname,source,file)).href)));
const theme={bg:'#FFFBD4',tx:'#2B1210',mu:'#7a5a52',ac:'#A90E02',tint:'rgba(169,14,2,.1)',card:'#fff',bd:'rgba(169,14,2,.12)',gr:'#1E8E3E',inp:'#fff9c2'};
test('document CMS edits are escaped, literal and never cascaded; cache keys change with copy',async()=>{
 const [{calculatorDocument,calculatorCacheKey},{konsolissLocaleDefaults}]=await imported;
 const defaults=konsolissLocaleDefaults('en'),copy={...defaults,'calc.apply':'Done','calc.done':'$& <script>','calc.heading':'Custom calculator'};
 const doc=calculatorDocument(theme,copy,'en');
 const staticMarkup=doc.split('<script>window.__KONSOLISS_EMBEDDED__')[0];
 assert.match(staticMarkup,/<b>Custom calculator<\/b>/);
 assert.match(staticMarkup,/id="apply"[^>]*>Done<\/button>/);
 assert.match(staticMarkup,/id="done"[^>]*>\$&amp; &lt;script&gt;<\/button>/);
 assert.notEqual(calculatorCacheKey(theme,defaults,'en'),calculatorCacheKey(theme,copy,'en'));
 assert.equal(calculatorCacheKey(theme,copy,'en'),calculatorCacheKey(theme,{...copy,'home.brand':'Unrelated'},'en'));
});
test('every CMS calculator translation preserves the exact default placeholders; local document works for five locales',async()=>{
 const [{calculatorDocument},{konsolissLocaleDefaults,CALCULATOR_COPY_DEFAULTS}]=await imported;
 const tokens=s=>Array.from(s.matchAll(/\{(\w+)\}/g),m=>m[1]).sort();
 for(const locale of ['en','fr','ht','es','zh-Hans']){
  const copy=konsolissLocaleDefaults(locale);
  for(const [key,value] of Object.entries(CALCULATOR_COPY_DEFAULTS)){assert.ok(copy[key],locale+' '+key);assert.deepEqual(tokens(copy[key]),tokens(value),locale+' '+key);}
  const doc=calculatorDocument(theme,copy,locale);
  assert.ok(doc.startsWith('<!DOCTYPE html>')||doc.startsWith('<!doctype html>'));
  assert.ok(doc.includes('<html lang="'+locale+'">'));
  assert.ok(doc.includes('window.__KONSOLISS_CBM_COPY__='));
  assert.ok(doc.includes(copy['calc.humanReference']));
 }
});
