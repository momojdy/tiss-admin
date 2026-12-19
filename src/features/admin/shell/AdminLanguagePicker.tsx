import {useState} from 'react';
import {Pressable,View} from 'react-native';
import {Card,CardTitle} from '../ui/Card';
import {Txt} from '../ui/Txt';
import {useTheme} from '../theme/ThemeContext';
import {WANTISS_LANGUAGES} from '../lib/locales';
import {useWantissLanguage,saveWantissLanguage} from '../lib/wantissLanguage';
export function AdminLanguagePicker(){
 const {c}=useTheme(),{locale,owner,ready,saving,t}=useWantissLanguage();
 const [failure,setFailure]=useState(false);
 return <Card>
  <CardTitle title={t('language.title')}/>
  <Txt mut size={10.5}>{t('language.note')}</Txt>
  <View accessibilityRole="radiogroup" style={{flexDirection:'row',flexWrap:'wrap',gap:6,marginTop:8}}>
   {WANTISS_LANGUAGES.map(({code,label})=><Pressable key={code} accessibilityRole="radio" accessibilityState={{checked:locale===code,disabled:!ready||saving||!owner}} disabled={!ready||saving||!owner} onPress={()=>{setFailure(false);void saveWantissLanguage(code,owner??undefined).catch(()=>setFailure(true));}} style={{paddingHorizontal:10,paddingVertical:8,borderRadius:9,borderWidth:1,borderColor:c.bd,backgroundColor:locale===code?c.ink:c.card}}><Txt size={11} color={locale===code?c.on:c.ink}>{label}</Txt></Pressable>)}
  </View>
  {!ready||saving?<Txt mut size={10.5}>{t(saving?'language.saving':'language.loading')}</Txt>:null}
  {failure?<Txt size={10.5}>{t('language.error')}</Txt>:null}
 </Card>;
}
