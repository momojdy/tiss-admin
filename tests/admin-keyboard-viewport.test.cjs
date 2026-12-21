const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const file=fs.readFileSync('src/features/admin/ui/useAdminKeyboardViewport.ts','utf8');
const m={exports:{}};new Function('require','module','exports',ts.transpileModule(file,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(()=>({}),m,m.exports);
test('mobile browser keyboard bounds constrain forms, not normal admin layout',()=>{
 const measure=m.exports.keyboardViewport;
 assert.equal(measure(844,false,{height:450,offsetTop:30}),null);
 assert.equal(measure(844,true,{height:790,offsetTop:4}),null);
 assert.deepEqual(measure(844,true,{height:420,offsetTop:25}),{height:420,top:25});
 assert.equal(measure(844,true,null),null);
 assert.equal(measure(844,true,{height:0,offsetTop:0}),null);
});
test('admin frame and drawers consume the same visible viewport and keep form taps',()=>{
 for(const p of ['src/features/admin/AdminApp.tsx','src/features/admin/ui/Overlay.tsx']){
 const s=fs.readFileSync(p,'utf8');assert.match(s,/useAdminKeyboardViewport\(\)/);assert.match(s,/keyboardShouldPersistTaps="handled"/);
 }
 assert.match(fs.readFileSync('app.json','utf8'),/"softwareKeyboardLayoutMode": "resize"/);
});

test('independent date-range dialogs scroll their inputs and editor assets preserve first taps',()=>{
 const modal=fs.readFileSync('src/features/admin/screens/shared/DateRangeModals.tsx','utf8');
 assert.match(modal,/<Modal[^>]*customOpen[^>]*>\s*<KeyboardAvoidingView/);
 assert.match(modal,/<ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"/);
 assert.match(modal,/maxHeight:'100%', flexShrink:1/);
 const editor=fs.readFileSync('src/features/admin/screens/content/GoodiesEditor.tsx','utf8');
 assert.match(editor,/<ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled"/);
 for(const file of ['src/features/admin/goodiesConsumer/GoodiesApp.tsx','src/features/admin/goodiesConsumer/components/Overlays.tsx']){
  const s=fs.readFileSync(file,'utf8');assert.doesNotMatch(s,/behavior=\{Platform.OS === 'ios' \? 'padding' : 'height'\}/);
 }
 const sheets=fs.readFileSync('src/features/admin/goodiesConsumer/components/Sheets.tsx','utf8');
 assert.match(sheets,/keyboardAware=\{isRatingSheet \|\| k === 'contacts' \|\| k === 'ctform'\}/);
 assert.doesNotMatch(sheets,/minHeight: isCenteredSheet \? 360 : k==='ctform'/);
});

test('authentication and separate web modal share the focused-field visual viewport',()=>{
 for(const p of ['src/features/admin/auth/AuthFlow.tsx','src/features/admin/screens/shared/DateRangeModals.tsx']){
  const s=fs.readFileSync(p,'utf8');assert.match(s,/useAdminKeyboardViewport\(\)/);
  assert.match(s,/style=\{keyboard\?\{position:'absolute',top/);
  assert.match(s,/keyboardShouldPersistTaps="handled"/);
 }
});
