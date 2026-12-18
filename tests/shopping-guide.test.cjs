const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const read=p=>fs.readFileSync(p,'utf8'),m={exports:{}};
new Function('module','exports',ts.transpileModule(read('src/features/admin/lib/shoppingGuideContent.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(m,m.exports);
test('all language defaults are complete',()=>{assert.equal(m.exports.guideCmsLocale('zh-Hans'),'zh-CN');for(const locale of m.exports.GUIDE_LOCALES)for(const key of m.exports.GUIDE_FIELDS)assert.ok(m.exports.GUIDE_DEFAULTS[locale][key].trim());});
test('Home guide editor uses the existing permission gates, locale-scoped draft and public read-back',()=>{
 const editor=read('src/features/admin/screens/content/ShoppingGuideEditor.tsx'),home=read('src/features/admin/screens/content/HomePageEditor.tsx');
 assert.match(editor,/saveCmsVersion\(\{key:SHOPPING_GUIDE_KEY,locale:guideCmsLocale\(locale\),payload:copy,status:'draft'\}/);
 assert.match(editor,/publishCmsVersion\(row.id,signal\)/);assert.match(editor,/fetchPublishedWantissContent\(guideCmsLocale\(locale\),signal\)/);
 assert.match(home,/ShoppingGuideEditor canEdit=\{canEdit\} canPublish=\{canPublish\}/);
 assert.match(editor,/!canPublish/);assert.match(editor,/!canEdit/);
});
