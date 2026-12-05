import React,{useCallback,useEffect,useRef,useState}from 'react';
import {Alert,TextInput,View}from 'react-native';
import {supabase}from '../../lib/supabase';
import {publishCmsVersion,saveCmsVersion}from '../../lib/adminBackend';
import {STAYZ_CONTENT_KEY,STAYZ_LABEL_CATALOG,parseStayzLabels,serializeStayzLabels,type StayzLabels}from '../../lib/stayzContentSchema';
import pages from '../../lib/stayzPages.json';
import {useTheme}from '../../theme/ThemeContext';
import {Card,Section}from '../../ui/Card';
import {OutlineBtn,SelectMenu}from '../../ui/Controls';
import {Txt}from '../../ui/Txt';
type Version={id:string;version:number;status:string;payload:unknown};
export function StayzEditor({canEdit,canPublish}:{canEdit:boolean;canPublish:boolean}){
 const {c}=useTheme();const [page,setPage]=useState('Home'),[query,setQuery]=useState(''),[labels,setLabels]=useState<StayzLabels>({}),[baseline,setBaseline]=useState('{}'),[versions,setVersions]=useState<Version[]>([]),[row,setRow]=useState<Version|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[history,setHistory]=useState(false);
 const request=useRef(0),mutation=useRef(false);
 const dirty=serializeStayzLabels(labels)!==baseline;
 const load=useCallback(async()=>{const version=++request.current;setLoading(true);setError('');setNotice('');try{
  const{data,error:failure}=await supabase.from('wantiss_cms_content').select('id,version,status,payload').eq('content_key',STAYZ_CONTENT_KEY).eq('locale','en').order('version',{ascending:false}).limit(50);if(failure)throw failure;
  if(version!==request.current)return;const rows=(data??[])as Version[];setVersions(rows);const selected=rows.find(r=>r.status==='draft')??rows.find(r=>r.status==='published')??null;const parsed=parseStayzLabels(selected?.payload);setRow(selected);setLabels(parsed);setBaseline(serializeStayzLabels(parsed));
 }catch{if(version===request.current)setError('Stayz content could not load. Please try again.')}finally{if(version===request.current)setLoading(false)}},[]);
 useEffect(()=>{void load();return()=>{request.current++;}},[load]);
 const chooseVersion=(version:Version)=>{const select=()=>{const parsed=parseStayzLabels(version.payload);setRow(version);setLabels(parsed);setBaseline(serializeStayzLabels(parsed));setHistory(false);setNotice('');setError('')};if(dirty)Alert.alert('Discard unsaved edits?','Use the selected saved version.',[{text:'Keep editing',style:'cancel'},{text:'Use version',onPress:select}]);else select()};
 const save=async()=>{if(!canEdit||mutation.current)return;
  const invalid=STAYZ_LABEL_CATALOG.find(label=>Object.prototype.hasOwnProperty.call(labels,label.key)&&!labels[label.key].trim()&&!['text','sub','body'].includes(label.kind));
  if(invalid){setError('Enter a value for “'+invalid.defaultText+'”, or use its default.');return;}
  mutation.current=true;setBusy('save');setError('');setNotice('');try{
  const payload={schemaVersion:1,labels:parseStayzLabels({labels})};
  const id=await saveCmsVersion({key:STAYZ_CONTENT_KEY,locale:'en',payload,status:'draft'});
  const{data,error:failure}=await supabase.from('wantiss_cms_content').select('id,version,status,payload').eq('id',id).single();if(failure||!data)throw new Error();
  const saved=data as Version;const parsed=parseStayzLabels(saved.payload);if(serializeStayzLabels(parsed)!==serializeStayzLabels(payload.labels))throw new Error();
  setRow(saved);setVersions(previous=>[saved,...previous.filter(version=>version.id!==saved.id)]);setLabels(parsed);setBaseline(serializeStayzLabels(parsed));setNotice('Draft saved.');
 }catch{setError('The draft could not be confirmed. Reload before saving again.')}finally{mutation.current=false;setBusy('')}};
 const publish=async()=>{if(!row||row.status!=='draft'||dirty||!canPublish||mutation.current)return;mutation.current=true;setBusy('publish');setError('');try{
  await publishCmsVersion(row.id);
  const{data,error:failure}=await supabase.rpc('wantiss_cms_published_content',{p_locale:'en'});if(failure)throw failure;
  const published=(data??[]).find((record:{content_key:string})=>record.content_key===STAYZ_CONTENT_KEY);
  const expected=serializeStayzLabels(parseStayzLabels(row.payload));if(!published||serializeStayzLabels(parseStayzLabels(published.payload))!==expected)throw new Error();
  await load();setNotice('Published and verified. Stayz refreshes published copy within a minute.');
 }catch{setError('Publication could not be confirmed. Reload and check the published version.')}finally{mutation.current=false;setBusy('')}};
 const visible=STAYZ_LABEL_CATALOG.filter(label=>(page==='Shared components'?!pages.includes(label.page):label.page===page)&&(!query||[label.defaultText,label.kind].join(' ').toLowerCase().includes(query.toLowerCase())));
 const inputStyle={borderWidth:1,borderColor:c.bd,borderRadius:10,padding:10,color:c.ink,backgroundColor:c.card,minHeight:46,marginTop:5}as const;
 return <Section title="Stayz content">
  <Txt mut>{pages.length} customer screens · {STAYZ_LABEL_CATALOG.length} static labels</Txt>
  <Txt mut>{row?'Version '+row.version+' · '+row.status:'Bundled defaults'}</Txt>
  <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}><SelectMenu label="Stayz page" options={[...pages,'Shared components']} value={page} onChange={setPage}/><OutlineBtn disabled={!!busy} onPress={()=>{if(dirty)Alert.alert('Discard unsaved edits?','Reload the saved copy.',[{text:'Keep editing',style:'cancel'},{text:'Reload',onPress:()=>void load()}]);else void load()}}>Reload</OutlineBtn><OutlineBtn onPress={()=>setHistory(!history)}>Versions</OutlineBtn></View>
  {history?versions.map(version=><Card key={version.id}><Txt>Version {version.version} · {version.status}</Txt><OutlineBtn disabled={!!busy||loading} onPress={()=>chooseVersion(version)}>Use this version</OutlineBtn></Card>):null}
  <TextInput accessibilityLabel="Search Stayz labels" placeholder="Find a label" value={query} onChangeText={setQuery} style={inputStyle}/>
  {loading?<View accessibilityLabel="Loading Stayz content" style={{height:100,borderRadius:12,backgroundColor:c.inset}}/>:null}
  {error?<Txt color={c.or}>{error}</Txt>:null}{notice?<Txt>{notice}</Txt>:null}
  {!loading&&!visible.length?<Txt mut>This page uses shared or dynamic content.</Txt>:null}
  {!loading?visible.map(label=><Card key={label.key}><Txt size={10} mut>{label.kind} · {label.defaultText}</Txt><TextInput accessibilityLabel={'Edit '+label.defaultText} multiline maxLength={2000} editable={canEdit&&!busy} value={labels[label.key]??label.defaultText} onChangeText={value=>setLabels(previous=>({...previous,[label.key]:value}))} style={inputStyle}/><Txt style={{marginTop:8}}>{labels[label.key]??label.defaultText}</Txt><OutlineBtn disabled={!canEdit||!!busy} onPress={()=>setLabels(previous=>{const next={...previous};delete next[label.key];return next})}>Use default</OutlineBtn></Card>):null}
  <View style={{flexDirection:'row',gap:8}}><OutlineBtn primary disabled={!canEdit||!!busy||loading} onPress={()=>void save()}>{busy==='save'?'Saving…':'Save draft'}</OutlineBtn><OutlineBtn disabled={!canPublish||!!busy||dirty||row?.status!=='draft'} onPress={()=>Alert.alert('Publish Stayz copy?','Publish the saved version to the customer app.',[{text:'Cancel',style:'cancel'},{text:'Publish',onPress:()=>void publish()}])}>{busy==='publish'?'Publishing…':'Publish'}</OutlineBtn></View>
 </Section>;
}
