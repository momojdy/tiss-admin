import {useEffect,useSyncExternalStore} from 'react';
import {AppState} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {supabase} from './supabase';
import {WANTISS_LANGUAGES,wantissLocale,type WantissLocale} from './locales';
import {translateAdmin,type AdminCopyKey} from './adminLanguageCopy';

type Snapshot={owner:string|null;locale:WantissLocale;ready:boolean;saving:boolean};
let state:Snapshot={owner:null,locale:'en',ready:false,saving:false};
let revision=0;
const listeners=new Set<()=>void>();
const publish=(next:Snapshot)=>{state=next;listeners.forEach(fn=>fn());};
const subscribe=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};};
const getSnapshot=()=>state;
export const wantissLanguageStore={subscribe,getSnapshot};
const cacheKey=(owner:string)=>'wantiss.admin.language.v1:'+owner;
const cache=(owner:string,locale:WantissLocale)=>AsyncStorage.setItem(cacheKey(owner),locale).catch(()=>undefined);

async function hydrate(owner:string|null){
 if(state.owner!==owner)publish({owner,locale:'en',ready:false,saving:false});
 if(!owner){revision++;publish({owner:null,locale:'en',ready:true,saving:false});return;}
 if(state.saving)return;
 const request=++revision;
 const current=()=>request===revision&&state.owner===owner;
 try{
  if(!state.ready){
   const cached=await AsyncStorage.getItem(cacheKey(owner));
   if(current()&&cached)publish({...state,locale:wantissLocale(cached)});
  }
  const {data,error}=await supabase.from('user_settings').select('language').eq('user_id',owner).maybeSingle();
  if(error)throw error;
  if(current()){
   const locale=wantissLocale(data?.language);
   publish({owner,locale,ready:true,saving:false});
   void cache(owner,locale);
  }
 }catch{if(current())publish({...state,ready:true});}
}

/** Mounted once at the app root; never performs a network call inside the auth callback. */
export function useWantissLanguageBootstrap(){
 useEffect(()=>{
  let active=true, timer:ReturnType<typeof setTimeout>|undefined;
  const schedule=(owner:string|null)=>{
   if(!active)return;
   if(state.owner!==owner){revision++;publish({owner,locale:'en',ready:!owner,saving:false});}
   clearTimeout(timer);timer=setTimeout(()=>{if(active)void hydrate(owner);},0);
  };
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>schedule(session?.user.id??null));
  const foreground=AppState.addEventListener('change',next=>{if(next==='active')schedule(state.owner);});
  return()=>{active=false;revision++;clearTimeout(timer);subscription.unsubscribe();foreground.remove();};
 },[]);
}

/** One account-scoped preference; write only the language, never unrelated settings. */
export async function saveWantissLanguage(value:unknown,expectedOwner?:string):Promise<void>{
 const locale=wantissLocale(value);
 const {data:{user},error}=await supabase.auth.getUser();
 if(error)throw error;
 if(!user|| (expectedOwner&&expectedOwner!==user.id))throw Error('Please sign in again.');
 const owner=user.id;
 if(state.owner!==owner)throw Error('Please sign in again.');
 if(state.saving)throw Error('Please try again.');
 const previous=state.locale, request=++revision;
 publish({owner,locale,ready:true,saving:true});
 try{
  const language=WANTISS_LANGUAGES.find(item=>item.code===locale)!.label;
  const {error:saveError}=await supabase.from('user_settings').upsert({user_id:owner,language,updated_at:new Date().toISOString()},{onConflict:'user_id'});
  if(saveError)throw saveError;
  if(request===revision&&state.owner===owner){publish({owner,locale,ready:true,saving:false});void cache(owner,locale);}
 }catch(error){
  if(request===revision&&state.owner===owner)publish({owner,locale:previous,ready:true,saving:false});
  throw error;
 }
}
export function useWantissLanguage(){
 const snapshot=useSyncExternalStore(subscribe,getSnapshot,getSnapshot);
 return {...snapshot,t:(key:AdminCopyKey)=>translateAdmin(key,snapshot.locale)};
}
