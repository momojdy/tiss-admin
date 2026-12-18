import {useEffect,useRef,useState} from 'react';
import {TextInput,View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {saveCmsVersion,publishCmsVersion} from '../../lib/adminBackend';
import {fetchPublishedWantissContent} from '../../lib/wantissCms';
import {GUIDE_DEFAULTS,GUIDE_FIELDS,GUIDE_LOCALES,SHOPPING_GUIDE_KEY,guideCmsLocale,mergeGuideCopy,type GuideCopy,type GuideLocale} from '../../lib/shoppingGuideContent';
import {useTheme} from '../../theme/ThemeContext';
import {Section} from '../../ui/Card';
import {OutlineBtn} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {homeEditorRequest} from '../../lib/homeEditorRequest';

const languages:Record<GuideLocale,string>={en:'English',fr:'Français',ht:'Kreyòl Ayisyen',es:'Español','zh-Hans':'简体中文'};
const groups=[
 ['Guide',['title','intro','findTitle','findBody','chooseTitle','chooseBody','orderTitle','orderBody','tipTitle','tipBody','examples','more','collapse','expand','close']],
 ['Bags',['bagFindTitle','bagFindBody','bagChooseTitle','bagChooseBody']],
 ['Clothing',['clothesFindTitle','clothesFindBody','clothesChooseTitle','clothesChooseBody']],
 ['Footwear',['shoeFindTitle','shoeFindBody','shoeChooseTitle','shoeChooseBody']],
 ['Sharing',['share','copy','copied','friends','selectFriends','searchFriends','send','sent','noFriends','failed']],
 ['Feedback',['feedback','helpful','notHelpful','surveyTitle','surveyIntro','question','low','high','comment','supportComment','submit','thanks','guideHelpful']],
 ['Search results',['all','products','merchants','recent','related','retry','noResults','loading','offline','market','unavailable','expired','invalid','photo','back','edit','viewProduct']],
] as const;
type Row={id:string;version:number;status:string;payload:Record<string,unknown>};
export function ShoppingGuideEditor({canEdit,canPublish}:{canEdit:boolean;canPublish:boolean}){
 const {c}=useTheme();
 const [open,setOpen]=useState(false),[locale,setLocale]=useState<GuideLocale>('en'),[copy,setCopy]=useState<GuideCopy>(GUIDE_DEFAULTS.en),[row,setRow]=useState<Row>(),[baseline,setBaseline]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false),[notice,setNotice]=useState(''),[reload,setReload]=useState(0),[section,setSection]=useState<string>('Guide');
 const controller=useRef<AbortController|null>(null),locked=useRef(false);
 useEffect(()=>{if(!open)return;const task=new AbortController();controller.current=task;setReady(false);setBusy(true);setNotice('');setRow(undefined);
  homeEditorRequest(task.signal,async signal=>{
   const {data,error}=await supabase.from('wantiss_cms_content').select('id,version,status,payload').eq('content_key',SHOPPING_GUIDE_KEY).eq('locale',guideCmsLocale(locale)).in('status',['draft','published']).order('version',{ascending:false}).limit(1).abortSignal(signal).maybeSingle();
   if(error)throw error;return data as Row|null;
  }).then(data=>{if(task.signal.aborted)return;const next=mergeGuideCopy(locale,data?.payload);setRow(data??undefined);setCopy(next);setBaseline(JSON.stringify(next));setReady(true);}).catch(()=>{if(!task.signal.aborted)setNotice('Could not load this language. Reload before editing.');}).finally(()=>{if(!task.signal.aborted)setBusy(false);});
  return()=>task.abort();
 },[open,locale,reload]);
 const dirty=JSON.stringify(copy)!==baseline,valid=GUIDE_FIELDS.every(key=>copy[key].trim()&&copy[key].length<=1600);
 const mutate=async(publish:boolean)=>{
  if(locked.current||!ready||busy||!valid||(publish?(!canPublish||dirty||row?.status!=='draft'):!canEdit))return;
  locked.current=true;setBusy(true);setNotice('');
  const task=new AbortController();controller.current=task;
  try{await homeEditorRequest(task.signal,async signal=>{
   if(publish&&row){
    await publishCmsVersion(row.id,signal);
    const remote=await fetchPublishedWantissContent(guideCmsLocale(locale),signal);
    const actual=remote.content.find(item=>item.content_key===SHOPPING_GUIDE_KEY&&item.locale===guideCmsLocale(locale)&&item.version===row.version);
    if(!actual||GUIDE_FIELDS.some(key=>actual.payload[key]!==copy[key]))throw Error('Publication could not be verified. Reload to check.');
    if(!signal.aborted){setRow({...row,status:'published'});setNotice('Published and confirmed for '+languages[locale]+'.');}
   }else{
    const id=await saveCmsVersion({key:SHOPPING_GUIDE_KEY,locale:guideCmsLocale(locale),payload:copy,status:'draft'},signal);
    const {data,error}=await supabase.from('wantiss_cms_content').select('id,version,status,payload').eq('id',id).eq('content_key',SHOPPING_GUIDE_KEY).eq('locale',guideCmsLocale(locale)).abortSignal(signal).maybeSingle();
    if(error||data?.status!=='draft'||GUIDE_FIELDS.some(key=>data?.payload?.[key]!==copy[key]))throw Error('Draft could not be verified. Reload.');
    if(!signal.aborted){setRow(data as Row);setBaseline(JSON.stringify(copy));setNotice('Draft saved for '+languages[locale]+'.');}
   }
  });}catch(e){if(!task.signal.aborted){setNotice(e instanceof Error?e.message:'Action could not be confirmed. Reload.');setReady(false);}}
  finally{locked.current=false;if(!task.signal.aborted)setBusy(false);}
 };
 useEffect(()=>()=>controller.current?.abort(),[]);
 return <Section title="Shopping guide" right={<OutlineBtn disabled={busy} onPress={()=>{if(!dirty||!open||!ready)setOpen(value=>!value);}}>{open?'Close':'Edit guide'}</OutlineBtn>}>
 {open?<View style={{gap:9}}>
  <Txt size={11} mut>Curated customer guidance and search feedback. Edit and publish each language independently. Product photos and prices remain live catalogue data.</Txt>
  <View style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>{GUIDE_LOCALES.map(code=><OutlineBtn key={code} primary={code===locale} disabled={busy||(dirty&&ready)} onPress={()=>setLocale(code)}>{languages[code]}</OutlineBtn>)}</View>
  <Txt size={11} mut>{busy?'Working…':!ready?'Reload required':row?row.status+' · version '+row.version:'Built-in translations · not yet published'}</Txt>
  {notice?<Txt size={11}>{notice}</Txt>:null}
  <View style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>{groups.map(([name])=><OutlineBtn key={name} primary={section===name} onPress={()=>setSection(name)}>{name}</OutlineBtn>)}</View>
  {ready?groups.find(([name])=>name===section)?.[1].map(key=><View key={key} style={{gap:4}}><Txt size={11} weight={500}>{key.replace(/([A-Z])/g,' $1').replace(/^./,value=>value.toUpperCase())}</Txt><TextInput value={copy[key]} editable={canEdit&&!busy} multiline={key.endsWith('Body')||key==='intro'||key==='surveyIntro'} maxLength={1600} onChangeText={value=>setCopy(previous=>({...previous,[key]:value}))} style={{color:c.ink,backgroundColor:c.card,borderWidth:1,borderColor:c.bd,borderRadius:8,padding:9,fontSize:12,minHeight:key.endsWith('Body')?80:38,textAlignVertical:'top'}}/></View>):null}
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
   <OutlineBtn disabled={busy||!ready||!canEdit||!valid} onPress={()=>void mutate(false)}>Save draft</OutlineBtn>
   <OutlineBtn primary disabled={busy||!ready||!canPublish||dirty||row?.status!=='draft'} onPress={()=>void mutate(true)}>Publish language</OutlineBtn>
   <OutlineBtn disabled={busy} onPress={()=>{setReady(false);setReload(value=>value+1);}}>Reload / discard changes</OutlineBtn>
  </View>
 </View>:null}
 </Section>;
}
