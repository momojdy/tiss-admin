import AsyncStorage from '@react-native-async-storage/async-storage';
import {useEffect,useRef,useState} from 'react';
export const continuityKey=(owner:string,market:string,screen:string)=>'wantiss.shopper.continuity.v1:'+JSON.stringify([owner,market,screen]);
const writes=new Map<string,Promise<unknown>>();
export function storeContinuity(key:string,value:unknown):Promise<void>{
 const next=(writes.get(key)??Promise.resolve()).catch(()=>{}).then(()=>AsyncStorage.setItem(key,JSON.stringify(value)));
 writes.set(key,next);void next.finally(()=>{if(writes.get(key)===next)writes.delete(key);}).catch(()=>{});return next;
}
export async function loadContinuity<T>(key:string):Promise<T|null>{try{await writes.get(key);const raw=await AsyncStorage.getItem(key);return raw?JSON.parse(raw) as T:null;}catch{return null;}}
export function useContinuityValue<T>(key:string|undefined,initial:T,validate:(value:unknown)=>value is T){
 const [state,setState]=useState<{key:string|undefined;value:T;ready:boolean}>({key:undefined,value:initial,ready:false});
 const latest=useRef(initial);const current=useRef(key);current.current=key;
 const valid=useRef(validate);valid.current=validate;
 useEffect(()=>{let active=true;latest.current=initial;setState({key,value:initial,ready:!key});
 if(key)void loadContinuity<T>(key).then(value=>{if(active){const next=valid.current(value)?value:initial;latest.current=next;setState({key,value:next,ready:true});}});
 return()=>{active=false;};},[key]);
 const set=(value:T)=>{if(current.current!==key)return;latest.current=value;setState({key,value,ready:true});if(key)void storeContinuity(key,value).catch(()=>{});};
 return {value:state.key===key?state.value:initial,ready:state.key===key&&state.ready,set};
}
export const finiteOffset=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1000000;
