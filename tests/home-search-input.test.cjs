const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const file=path.join(root,fs.existsSync(path.join(root,'src/lib/HomeSearchInput.tsx'))?'src/lib/HomeSearchInput.tsx':'src/features/admin/lib/HomeSearchInput.tsx');
const source=fs.readFileSync(file,'utf8');
function mount(props={}){
  const slots=[];let cursor=0,focus=0,blur=0;
  const React={createElement:(type,props,...children)=>({type,props:props||{},children}),
    useState:(initial)=>{const i=cursor++;if(!(i in slots))slots[i]=initial;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v}]},
    useRef:(initial)=>{const i=cursor++;if(!(i in slots))slots[i]={current:initial};return slots[i]}};
  const rn={View:'View',Text:'Text',TextInput:'TextInput',Pressable:'Pressable',StyleSheet:{create:x=>x,absoluteFill:{}}};
  const mod={exports:{}};
  const code=ts.transpileModule(source,{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('require','module','exports',code)(id=>id==='react'?React:id==='react-native'?rn:assert.fail(id),mod,mod.exports);
  const copy={search_button:'Search',search_input_label:'Search Wantiss',search_unavailable:'Search is not available yet.'};
  const find=(node,pred)=>{if(!node||typeof node!=='object')return undefined;if(pred(node))return node;for(const child of node.children||[]){const found=find(child,pred);if(found)return found}};
  const render=()=>{cursor=0;const tree=mod.exports.HomeSearchInput({copy,slogan:'brand',scan:'scan',camera:'camera',...props});const get=id=>find(tree,n=>n.props?.testID===id);const field=get('home-search-input');if(field.props.ref)field.props.ref.current={focus:()=>{focus++;field.props.onFocus()},blur:()=>{blur++;field.props.onBlur()}};return {tree,field,find:pred=>find(tree,pred),button:get('home-search-submit'),status:get('home-search-unavailable'),slogan:find(tree,n=>n.props?.pointerEvents==='none')}};
  return {render,counts:()=>({focus,blur})};
}
test('search input exposes native search keyboard, focus and accessible submit; slogans only show when idle and empty',()=>{
 const m=mount();let r=m.render();assert.equal(r.field.props.returnKeyType,'search');assert.equal(r.field.props.submitBehavior,'submit');assert.equal(r.field.props.blurOnSubmit,false);assert.equal(r.field.props.multiline,false);assert.equal(r.field.props.accessibilityLabel,'Search Wantiss');assert.ok(r.slogan);r.field.props.onFocus();assert.equal(m.render().slogan,undefined);r.field.props.onBlur();assert.ok(m.render().slogan);assert.equal(r.button.props.accessibilityRole,'button');
});
test('blank and whitespace submissions focus input without displaying false search results',()=>{
 const m=mount();let r=m.render();r.button.props.onPress();assert.deepEqual(m.counts(),{focus:1,blur:0});r=m.render();r.field.props.onChangeText('   ');r.field.props.onSubmitEditing({nativeEvent:{text:'   '}});assert.deepEqual(m.counts(),{focus:2,blur:0});assert.equal(m.render().status,undefined);
});
test('button and keyboard submit retain draft, blur and report unavailable; edits clear feedback',()=>{
 for(const method of ['button','keyboard']){const m=mount();let r=m.render();r.field.props.onChangeText('  café 餐  ');r=m.render();assert.equal(r.slogan,undefined);if(method==='button')r.button.props.onPress();else r.field.props.onSubmitEditing({nativeEvent:{text:'  café 餐  '}});r=m.render();assert.equal(r.field.props.value,'  café 餐  ');assert.ok(r.status);assert.equal(r.status.props.accessibilityLiveRegion,'polite');assert.deepEqual(m.counts(),{focus:0,blur:1});r.field.props.onChangeText('new');assert.equal(m.render().status,undefined);}
});
test('submit button reads the latest edit before React re-render; state is instance-local',()=>{
 const m=mount();const r=m.render();r.field.props.onChangeText('latest');r.button.props.onPress();assert.ok(m.render().status);assert.equal(mount().render().field.props.value,'');
});
test('input can shrink at narrow widths while existing button dimensions remain stable; no search transport',()=>{
 assert.match(source,/inputSlot:\{width:211\.6,flexShrink:1,minWidth:0/);assert.match(source,/button:\{height:30,width:56,flexShrink:0/);assert.doesNotMatch(source,/supabase|AsyncStorage|fetch\(|console\.log|analytics\(/);
});

test('search gold border uses the approved 1-point outline',()=>{assert.match(source,/bar:\{[^\n]*borderWidth:1,borderColor:'#DAAE67'/);});

test('search input forwards autocomplete focus, query updates and scanner actions',()=>{
 const events=[];
 const m=mount({onQueryChange:q=>events.push(q),onFocusChange:f=>events.push(f),onScan:()=>events.push('scan'),onCamera:()=>events.push('photo'),onSearch:q=>events.push(q)});
 const r=m.render();
 r.field.props.onFocus();
 r.field.props.onChangeText('  pizza  ');
 r.find(n=>n.props?.accessibilityLabel==='Scan a code').props.onPress();
 r.find(n=>n.props?.accessibilityLabel==='Search with a photo').props.onPress();
 r.button.props.onPress();
 assert.deepEqual(events,[true,'  pizza  ','scan','photo',false,'pizza']);
 assert.equal(m.render().status,undefined);
});

test('slogans start with Wantiss in both Home preview paths without changing stored keys',()=>{
 const admin=fs.existsSync(path.join(root,'src/features/admin/screens/content/HomePagePreview.tsx'));
 const component=fs.readFileSync(path.join(root,admin?'src/features/admin/screens/content/HomePagePreview.tsx':'src/screens/Main/home/SearchBar.tsx'),'utf8');
 if(!admin){assert.ok(component.includes('[h.slogan_2,h.slogan_3,h.slogan_1]'));return;}
 const editor=fs.readFileSync(path.join(root,'src/features/admin/screens/content/HomePageEditor.tsx'),'utf8');
 assert.ok(component.includes("[h('slogan_2'), h('slogan_3'), h('slogan_1')]"));
 assert.ok(editor.includes("f('slogan_2', 'Slogan 1'), f('slogan_3', 'Slogan 2'), f('slogan_1', 'Slogan 3')"));
});

test('production home search field and search action open the full-screen entry without activating the inline keyboard',()=>{
 const events=[];const m=mount({onOpen:()=>events.push('entry'),onSearch:q=>events.push(q)});const r=m.render();
 assert.equal(r.field.type,'Pressable');r.field.props.onPress();r.button.props.onPress();assert.deepEqual(events,['entry','entry']);assert.deepEqual(m.counts(),{focus:0,blur:0});
});
