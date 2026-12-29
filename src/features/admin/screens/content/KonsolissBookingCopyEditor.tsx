import React,{useEffect,useRef,useState} from 'react';
import {TextInput,View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {Section} from '../../ui/Card';
import {OutlineBtn,Pill} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {BOOKING_COPY} from './konsolissPreview/bookingFields';
import {bookingCopy,validBookingText} from './konsolissPreview/bookingCopy';
export {BOOKING_COPY};
const field={backgroundColor:'#FFF9DF',borderColor:'#D5C8A5',borderWidth:1,borderRadius:8,padding:10,fontSize:12,minHeight:55,color:'#2B1210'} as const;
const languages=['en','fr','ht','es','zh-Hans'];
type Row={locale:string;copy_key:string;draft_text:string|null;published_text:string|null;version:number};
export default function KonsolissBookingCopyEditor({canEdit,canPublish}:{canEdit:boolean;canPublish:boolean}){
 const [locale,setLocale]=useState('en'),[records,setRecords]=useState<Row[]>([]),[selected,setSelected]=useState('bookspace.heading');
 const [value,setValue]=useState(BOOKING_COPY['bookspace.heading']),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [ready,setReady]=useState(false);
 const generation=useRef(0),saving=useRef(false);
 const current=records.find(r=>r.copy_key===selected);
 const defaults=(lang:string,key:string)=>bookingCopy(lang,BOOKING_COPY[key]);
 const fetchData=async(lang:string,key:string)=>{
  const n=++generation.current;
  setReady(false);setNotice('');setError('');
  try{
   const {data,error:e}=await supabase.from('konsoliss_booking_copy').select('locale,copy_key,draft_text,published_text,version').eq('locale',lang);
   if(n!==generation.current)return;
   if(e||!Array.isArray(data))throw Error();
   setRecords(data);
   const row=data.find((r:Row)=>r.copy_key===key);
   setValue(row?.draft_text??row?.published_text??defaults(lang,key));
   setReady(true);
  }catch{if(n===generation.current)setError('Could not load the current wording. Reload to try again.')}
 };
 useEffect(()=>{
  if(canEdit)void fetchData(locale,'bookspace.heading');
  return ()=>{generation.current++;};
 },[locale,canEdit]);
 const choose=(key:string)=>{
  if(!ready||saving.current)return;
  const item=records.find(x=>x.copy_key===key);
  setSelected(key);setValue(item?.draft_text??item?.published_text??defaults(locale,key));setNotice('');setError('');
 };
 const changeLanguage=(key:string)=>{
  if(key===locale||saving.current)return;
  generation.current++;setReady(false);setLocale(key);setRecords([]);setSelected('bookspace.heading');
  setValue(defaults(key,'bookspace.heading'));setNotice('');setError('');
 };
 const save=async(publish:boolean)=>{
  if(!canEdit||!ready||saving.current||busy)return;
  if(publish&&!canPublish){setError('You cannot publish content.');return}
  const wording=value.trim();
  if(!validBookingText(BOOKING_COPY[selected],wording)){setError('Enter up to 2,000 characters and keep the original fields in braces.');return}
  const n=++generation.current;
  saving.current=true;setBusy(true);setNotice('');setError('');
  try{
   const {data:saved,error:e}=await supabase.rpc('konsoliss_save_booking_wording',{p_locale:locale,p_key:selected,p_text:wording,p_publish:publish,p_expected_version:current?.version??0});
   if(n!==generation.current)return;
   if(e||saved?.key!==selected||saved.locale!==locale||saved.published!==publish||saved.version!==(current?.version??0)+1){
    setError(e?.code==='40001'?'This wording changed elsewhere. Copy your edit before reloading.':'Save could not be confirmed. Copy your edit and reload.');
    setReady(false);return;
   }
   const result=await supabase.from('konsoliss_booking_copy').select('locale,copy_key,draft_text,published_text,version').eq('locale',locale).eq('copy_key',selected).single();
   if(n!==generation.current)return;
   const row=result.data as Row|null;
   if(result.error||!row||row.version!==saved.version||row.draft_text!==wording||row.published_text!==(publish?wording:current?.published_text??null))throw Error();
   setRecords(list=>[...list.filter(item=>item.copy_key!==selected),row]);setValue(wording);
   if(publish){
    const get=await supabase.rpc('konsoliss_public_booking_copy',{p_locale:locale});
    if(n!==generation.current)return;
    if(get.error||get.data?.[selected]!==wording){setError('Saved. Customer publication could not be verified. Reload before publishing again.');setReady(false);return}
   }
   setNotice(publish?'Published and verified in the customer wording.':'Draft saved. Published wording is unchanged.');
  }catch{if(n===generation.current){setReady(false);setError('Could not verify the saved wording. Copy your edit before reloading.')}}
  finally{saving.current=false;setBusy(false)}
 };
 return <Section title="Konsoliss · Book Space and checkout wording">
  <Txt size={11} mut>This content is customer-facing copy only. Tariff formulas, service coverage, customer information, capacity and payment policies are never editable here. The selected language uses its built-in wording until a translation is published.</Txt>
  <View style={{flexDirection:'row',flexWrap:'wrap',marginVertical:9,gap:5}}>
   {languages.map(l=><Pill key={l} on={locale===l} onPress={()=>changeLanguage(l)}>{l}</Pill>)}
  </View>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:5,marginBottom:10}}>
   {Object.keys(BOOKING_COPY).map(k=><OutlineBtn key={k} primary={selected===k} onPress={()=>choose(k)}>{k.slice(10)}</OutlineBtn>)}
  </View>
  <Txt size={12} weight={600}>{selected}</Txt>
  <Txt size={10} mut>English default: {BOOKING_COPY[selected]}</Txt>
  <TextInput multiline style={[field,{marginVertical:10}]} value={value} onChangeText={setValue} editable={canEdit&&ready&&!busy} placeholder={locale==='en'?'English wording':'Translate the English wording'}/>
  {records.find(r=>r.copy_key===selected)?<Txt size={10} mut>{'Version '+records.find(r=>r.copy_key===selected)?.version+' · '+(records.find(r=>r.copy_key===selected)?.published_text?'Published':'Draft only')}</Txt>:null}
  {error?<Txt size={11} color="#A90E02">{error}</Txt>:null}
  {notice?<Txt size={11} color="#14773F">{notice}</Txt>:null}
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:8,marginTop:8}}>
   <OutlineBtn disabled={busy||!ready||!canEdit} onPress={()=>{void save(false)}}>Save draft</OutlineBtn>
   <OutlineBtn disabled={busy||!ready||!canEdit||!canPublish} primary onPress={()=>{void save(true)}}>Publish this wording</OutlineBtn>
   <OutlineBtn disabled={busy} onPress={()=>{void fetchData(locale,selected)}}>Reload</OutlineBtn>
  </View>
  <Txt size={10} mut>Commercial and legal text requires an authorized review before publication. This editor does not alter the homepage or container renderer.</Txt>
 </Section>;
}
