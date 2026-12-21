const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const source=fs.readFileSync('src/features/admin/screens/operations/MessageReports.tsx','utf8');
test('Message reports are session-scoped, paginated and use confirmed operations updates',async()=>{
 let states=[],refs=[],effects=[],si=0,ri=0,ei=0,pending=[],denied=false,reject=false,mode='read',status='open',calls=[];
 const session={userId:'staff'};
 const createElement=(type,props,...children)=>({type,props:{...props,children}});
 const react={createElement,useState(init){const i=si++;if(!(i in states))states[i]=init;return [states[i],next=>states[i]=typeof next==='function'?next(states[i]):next];},useRef(init){return refs[ri++]??(refs[ri-1]={current:init});},useEffect(fn,deps){const i=ei++;const prev=effects[i];if(!prev||deps.some((v,j)=>v!==prev.deps[j]))pending.push(()=>{prev?.cleanup?.();effects[i]={deps,cleanup:fn()};});}};
 function query(){const filters=[];let update;const chain={select(columns){calls.push(['select',columns]);return this;},eq(k,v){filters.push([k,v]);calls.push(['eq',k,v]);return this;},order(...args){calls.push(['order',...args]);return this;},range(...args){calls.push(['range',...args]);return this;},update(value){mode='write';update=value;calls.push(['update',value]);return this;},maybeSingle(){if(reject)return Promise.resolve({data:null,error:{}});status=update.status;return Promise.resolve({data:{id:'id',status},error:null});},then(resolve){return Promise.resolve({data:[{id:'id',ticket_code:'SUP-TEST',message:'Reported message',status,created_at:'2026-12-21T00:00:00Z'}],error:null}).then(resolve);}};return chain;}
 const supabase={from(table){assert.equal(table,'settings_support_requests');return query();}};
 const controls={OutlineBtn:'OutlineBtn',Row:'Row',StatusPill:'StatusPill'};
 const deps={react,'react/jsx-runtime':{jsx:createElement,jsxs:createElement},'react-native':{View:'View'},'../../lib/supabase':{supabase},'../../state/access':{session,hasServerPermission:(_,level)=>!denied&&(level==='view'||session.userId==='staff')},'../../state/db':{dataMode:'live',useDb(){}},'../../ui/Card':{Card:'Card'},'../../ui/Controls':controls,'../../ui/Txt':{Txt:'Txt'}};
 const module={exports:{}};new Function('module','exports','require',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText)(module,module.exports,name=>{assert.ok(name in deps,name);return deps[name]});
 const render=()=>{si=ri=ei=0;pending=[];const tree=module.exports.MessageReports({translate:v=>v});pending.forEach(f=>f());return tree;};
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const find=(tree,type,label)=>{if(!tree||typeof tree!=='object')return; if(Array.isArray(tree)){for(const value of tree){const hit=find(value,type,label);if(hit)return hit;}return;}if(tree.type===type&&tree.props?.children===label)return tree;return find(tree.props?.children,type,label);};
 // JSX runtime delivers children in props, unlike React.createElement.
 deps['react/jsx-runtime'].jsx=deps['react/jsx-runtime'].jsxs=(type,props)=>({type,props});
 render();await tick();let tree=render();
 assert.ok(calls.some(x=>x[0]==='eq'&&x[1]==='subject'&&x[2]==='Wantiss chat message report'));assert.ok(calls.some(x=>x[0]==='range'&&x[1]===0&&x[2]===50));
 const action=find(tree,'OutlineBtn','Mark in progress');assert.ok(action);
 reject=true;action.props.onPress();await tick();tree=render();assert.ok(find(tree,'Txt','Could not confirm report status. Refresh and try again.'));assert.equal(status,'open');
 reject=false;find(tree,'OutlineBtn','Mark in progress').props.onPress();await tick();render();await tick();tree=render();
 assert.equal(status,'in_progress');assert.ok(calls.some(x=>x[0]==='eq'&&x[1]==='status'&&x[2]==='open'));assert.ok(find(tree,'OutlineBtn','Resolve'));
 denied=true;assert.equal(render(),null);session.userId='other-staff';denied=false;const next=render();assert.ok(!find(next,'OutlineBtn','Resolve'),'Previous session report not shown');
});
