import {useEffect,useState} from 'react';
import {Platform,useWindowDimensions} from 'react-native';

type VisibleViewport={height:number;offsetTop:number};
export function keyboardViewport(layoutHeight:number,focused:boolean,viewport:VisibleViewport|null){
 // Ignore ordinary browser chrome and pinch zoom unless an editable field is focused.
 if(!focused||!viewport||!Number.isFinite(viewport.height)||viewport.height<=0||layoutHeight-viewport.height<80)return null;
 return {height:Math.min(layoutHeight,viewport.height),top:Math.max(0,viewport.offsetTop||0)};
}
export function useAdminKeyboardViewport(){
 const {width,height}=useWindowDimensions();
 const [web,setWeb]=useState<ReturnType<typeof keyboardViewport>>(null);
 useEffect(()=>{
  if(Platform.OS!=='web'||typeof window==='undefined'||!window.visualViewport)return;
  const viewport=window.visualViewport;
  const sync=()=>{
   const element=document.activeElement;
   const editable=element instanceof HTMLElement&&(element.isContentEditable||element.tagName==='TEXTAREA'||element.tagName==='INPUT'&&!['button','checkbox','radio','file','range','submit'].includes((element as HTMLInputElement).type));
   setWeb(keyboardViewport(height,editable,viewport));
  };
  sync();viewport.addEventListener('resize',sync);viewport.addEventListener('scroll',sync);document.addEventListener('focusin',sync);document.addEventListener('focusout',sync);
  return()=>{viewport.removeEventListener('resize',sync);viewport.removeEventListener('scroll',sync);document.removeEventListener('focusin',sync);document.removeEventListener('focusout',sync);};
 },[height]);
 return {width,height:web?.height??height,top:web?.top??0,keyboard:!!web};
}
