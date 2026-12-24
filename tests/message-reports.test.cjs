const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');

const source=fs.readFileSync('src/features/admin/screens/operations/MessageReports.tsx','utf8');
const operationalCopy=fs.readFileSync('src/features/admin/lib/operationalCopy.ts','utf8');
const operationalModule={exports:{}};
new Function('module','exports',ts.transpileModule(operationalCopy,{
 compilerOptions:{module:ts.ModuleKind.CommonJS},
}).outputText)(operationalModule,operationalModule.exports);

const reportLabels={
 fr:['ouvert','en cours','résolu','clôturé'],
 ht:['ouvè','an pwogrè','rezoud','fèmen'],
 es:['abierto','en curso','resuelto','cerrado'],
 'zh-Hans':['待处理','处理中','已解决','已关闭'],
};
const element=(type,props,key)=>({type,props,key});
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function find(tree,type,label){
 if(!tree||typeof tree!=='object')return;
 if(Array.isArray(tree)){
  for(const child of tree){
   const match=find(child,type,label);
   if(match)return match;
  }
  return;
 }
 if(tree.type===type&&(tree.props?.children===label||tree.props?.label===label))return tree;
 return find(tree.props?.children,type,label);
}

test('Message reports scope paging, retries and receipts to the current staff mount',async()=>{
 const calls=[];
 const session={userId:'staff'};
 let locale='en';
 let canView=true,canEdit=true,failRead=false,failWrite=false,holdWrite,finishWrite;
 const rows=Array.from({length:51},(_,index)=>({
  id:'row-'+index,ticket_code:'SUP-FIXTURE-'+index,message:'Synthetic report '+index,
  status:index===50?'open':['open','in_progress','resolved'][index]??'closed',created_at:'2026-12-21T00:00:00Z',
 }));
 const newHooks=()=>({states:[],refs:[],effects:[]});
 let hooks=newHooks(),activeKey,si,ri,ei,pending;
 const react={
  useState(init){
   const i=si++,{states}=hooks;
   if(!(i in states))states[i]=init;
   return [states[i],next=>states[i]=typeof next==='function'?next(states[i]):next];
  },
  useRef(init){return hooks.refs[ri++]??(hooks.refs[ri-1]={current:init});},
  useEffect(fn,deps){
   const i=ei++,{effects}=hooks,prev=effects[i];
   if(!prev||deps.some((value,index)=>value!==prev.deps[index])){
    pending.push(()=>{prev?.cleanup?.();effects[i]={deps,cleanup:fn()};});
   }
  },
 };
 const supabase={
  from(table){
   assert.equal(table,'settings_support_requests');
   const filters=new Map();
   let first,last,update;
   return {
    select(columns){calls.push(['select',columns]);return this;},
    eq(key,value){filters.set(key,value);calls.push(['eq',key,value]);return this;},
    order(...args){calls.push(['order',...args]);return this;},
    range(from,to){first=from;last=to;calls.push(['range',from,to]);return this;},
    update(value){update=value;calls.push(['update',value]);return this;},
    async maybeSingle(){
     if(holdWrite)return new Promise(resolve=>{finishWrite=resolve;});
     if(failWrite)return {data:null,error:{}};
     const row=rows.find(item=>item.id===filters.get('id')&&item.status===filters.get('status'));
     if(!row)return {data:null,error:null};
     row.status=update.status;
     return {data:{id:row.id,status:row.status},error:null};
    },
    then(resolve){
     const result=failRead?{data:null,error:{}}:{data:rows.slice(first,last+1).map(row=>({...row})),error:null};
     return Promise.resolve(result).then(resolve);
    },
   };
  },
 };
 const deps={
  react,'react/jsx-runtime':{jsx:element,jsxs:element},'react-native':{View:'View'},
  '../../lib/supabase':{supabase},
  '../../state/access':{session,hasServerPermission:(area,level)=>{
   assert.equal(area,'operations');
   return level==='view'?canView:canEdit&&session.userId==='staff';
  }},
  '../../state/db':{dataMode:'live',useDb(){}},
  '../../ui/Card':{Card:'Card'},'../../ui/Controls':{OutlineBtn:'OutlineBtn',Row:'Row',StatusPill:'StatusPill'},
  '../../ui/Txt':{Txt:'Txt'},
 };
 const module={exports:{}};
 const options={module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020};
 new Function('module','exports','require',ts.transpileModule(source,{compilerOptions:options}).outputText)(
  module,module.exports,name=>{assert.ok(name in deps,name);return deps[name];},
 );
 function render(){
  si=ri=ei=0;
  pending=[];
  const root=module.exports.MessageReports({locale,translate:label=>operationalModule.exports.operationalText(locale,label)});
  // The original and keyed queue both execute against the same synthetic API.
  // Match React's unmount and fresh state when the staff boundary changes.
  const nextKey=typeof root?.type==='function'?root.key:undefined;
  if(nextKey!==activeKey){
   hooks.effects.forEach(value=>value.cleanup?.());
   hooks=newHooks();
   activeKey=nextKey;
  }
  const tree=nextKey?root.type(root.props):root;
  pending.forEach(run=>run());
  return tree;
 }
 const show=async()=>{render();await flush();return render();};
 const press=(tree,label)=>{const control=find(tree,'OutlineBtn',label);assert.ok(control,label);assert.ok(!control.props.disabled,label);control.props.onPress();};
 const readError='Message reports could not be loaded.';
 const writeError='Could not confirm report status. Refresh and try again.';

 failRead=true;
 let tree=await show();
 assert.ok(find(tree,'Txt',readError));
 assert.ok(calls.some(value=>value[0]==='eq'&&value[1]==='subject'&&value[2]==='Wantiss chat message report'));
 assert.ok(calls.some(value=>value[0]==='select'&&value[1]==='id,ticket_code,message,status,created_at'));
 failRead=false;
 press(tree,'Try again');
 tree=await show();
 const readCalls=calls.length;
 const states=['open','in progress','resolved','closed'];
 for(const [language,labels] of Object.entries(reportLabels)){
  locale=language;
  tree=render();
  states.forEach((state,index)=>assert.equal(find(tree,'StatusPill',state)?.props.displayLabel,labels[index],state));
  assert.ok(find(tree,'Txt',new Date(rows[0].created_at).toLocaleString(language)),language);
 }
 assert.equal(calls.length,readCalls,'Switching language does not reload or rewrite reports');
 locale='en';
 tree=render();
 assert.ok(find(tree,'Txt','SUP-FIXTURE-49'));
 assert.ok(!find(tree,'Txt','SUP-FIXTURE-50'),'Sentinel is skipped on page one');
 press(tree,'Next');
 tree=await show();
 assert.ok(find(tree,'Txt','SUP-FIXTURE-50'));
 assert.ok(!find(tree,'Txt','SUP-FIXTURE-0'));
 assert.ok(find(tree,'OutlineBtn','Next').props.disabled);
 assert.ok(calls.some(value=>value[0]==='range'&&value[1]===50&&value[2]===100));

 session.userId='other-staff';
 tree=await show();
 assert.ok(find(tree,'Txt','SUP-FIXTURE-0'),'New staff starts at the first page');
 assert.ok(!find(tree,'OutlineBtn','Mark in progress'),'View permission does not grant edit');
 session.userId='staff';
 tree=await show();
 failWrite=true;
 press(tree,'Mark in progress');
 await flush();
 tree=render();
 assert.ok(find(tree,'Txt',writeError));
 assert.equal(rows[0].status,'open');

 failWrite=false;
 press(tree,'Mark in progress');
 await flush();
 tree=await show();
 assert.equal(rows[0].status,'in_progress');
 assert.ok(calls.some(value=>value[0]==='eq'&&value[1]==='status'&&value[2]==='open'));

 holdWrite=true;
 press(tree,'Resolve');
 holdWrite=false;
 canView=false;
 assert.equal(render(),null);
 canView=true;
 tree=await show();
 assert.ok(!find(tree,'OutlineBtn','Refresh').props.disabled,'Restored access has a fresh mutation lock');
 finishWrite({data:null,error:{}});
 await flush();
 tree=render();
 assert.ok(!find(tree,'Txt',writeError),'Revoked mount cannot surface a stale write receipt');
 canEdit=false;
 const oldAction=find(tree,'OutlineBtn','Resolve');
 assert.ok(oldAction);
 const writes=calls.filter(value=>value[0]==='update').length;
 oldAction.props.onPress();
 assert.equal(calls.filter(value=>value[0]==='update').length,writes,'Edit revocation is checked at action time');
 assert.ok(!find(render(),'OutlineBtn','Resolve'));
});
