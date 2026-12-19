import {useWantissLanguage} from '../lib/wantissLanguage';
import {wantissLocale} from '../lib/locales';
import {staffText} from './staffText';

function deviceLanguage(){
 try{
  const code=Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().split(/[-_]/)[0];
  return wantissLocale(code==='zh'?'zh-Hans':code);
 }catch{return 'en' as const;}
}

export function useStaffText(){
 const {owner,locale}=useWantissLanguage();
 const language=owner?locale:deviceLanguage();
 return (source:string)=>staffText(language,source);
}
