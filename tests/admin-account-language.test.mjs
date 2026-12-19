import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import * as locales from '../src/features/admin/lib/locales.ts';
import * as copy from '../src/features/admin/lib/adminLanguageCopy.ts';
const source=stripTypeScriptTypes(readFileSync(new URL('../src/features/admin/lib/wantissLanguage.ts',import.meta.url),'utf8'));
const executable=source.replace(/import\s+(\{[^}]+\}|[A-Za-z]+)\s+from\s+'([^']+)';/g,(_,bindings,module)=>'const '+bindings+'=require('+JSON.stringify(module)+');').replace(/\bexport\s+(?=(?:const|async function|function)\b)/g,'')+'\nreturn {useWantissLanguageBootstrap,useWantissLanguage,saveWantissLanguage,wantissLanguageStore};';
function setup(readRemote,writeRemote=async()=>({error:null})){
 let owner=null,auth,foreground,dispose;
 const storage=new Map(),writes=[];
 const dependencies={react:{useEffect(effect){dispose=effect();},useSyncExternalStore(_,get){return get();}},'react-native':{AppState:{addEventListener(_,fn){foreground=fn;return{remove(){}};}}},'@react-native-async-storage/async-storage':{getItem:async k=>storage.get(k)??null,setItem:async(k,v)=>storage.set(k,v)},'./locales':locales,'./adminLanguageCopy':copy,'./supabase':{supabase:{auth:{onAuthStateChange(fn){auth=fn;return{data:{subscription:{unsubscribe(){}}}};},async getUser(){return{data:{user:owner?{id:owner}:null},error:null};}},from(table){assert.equal(table,'user_settings');return {select(col){assert.equal(col,'language');return {eq(key,id){assert.equal(key,'user_id');return{maybeSingle:()=>readRemote(id)};}};},upsert(row,options){writes.push({row,options});return writeRemote(row);}};}}}};
 const api=new Function('require',executable)(name=>{assert.ok(Object.hasOwn(dependencies,name),name);return dependencies[name];});
 api.useWantissLanguageBootstrap();
 return {api,storage,writes,dispose,foreground:()=>foreground('active'),snapshot:api.wantissLanguageStore.getSnapshot,switchAccount(id){owner=id;auth('AUTH_CHANGE',id?{user:{id}}:null);}};
}
const row=language=>({data:{language},error:null});
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail('language state did not settle');}
test('account language reads and writes the real shared settings contract without touching unrelated fields',async t=>{
 const h=setup(async()=>row('Français'));t.after(h.dispose);h.switchAccount('staff-a');await until(()=>h.snapshot().ready);
 assert.equal(h.snapshot().locale,'fr');assert.equal(h.api.useWantissLanguage().t('nav.people'),'Utilisateurs');
 for(const {code,label} of locales.WANTISS_LANGUAGES){await h.api.saveWantissLanguage(code,'staff-a');const {row,options}=h.writes.at(-1);assert.deepEqual(Object.keys(row).sort(),['language','updated_at','user_id']);assert.equal(row.language,label);assert.equal(row.user_id,'staff-a');assert.equal(options.onConflict,'user_id');assert.equal(h.snapshot().locale,code);}
 h.switchAccount(null);assert.equal(h.snapshot().locale,'en');assert.equal(h.snapshot().owner,null);
});
test('failed save rolls back and stale account read cannot leak language',async t=>{
 let resolveA;const h=setup(id=>id==='a'?new Promise(r=>{resolveA=r;}):Promise.resolve(row('Kreyòl Ayisyen')),async()=>({error:new Error('rejected')}));t.after(h.dispose);
 h.switchAccount('a');await until(()=>resolveA);h.switchAccount('b');await until(()=>h.snapshot().ready);assert.equal(h.snapshot().locale,'ht');
 resolveA(row('简体中文'));await new Promise(r=>setTimeout(r,10));assert.equal(h.snapshot().locale,'ht');
 await assert.rejects(h.api.saveWantissLanguage('es','b'),/rejected/);assert.equal(h.snapshot().locale,'ht');
 await assert.rejects(h.api.saveWantissLanguage('fr','a'),/sign in/);assert.equal(h.writes.length,1);
});
