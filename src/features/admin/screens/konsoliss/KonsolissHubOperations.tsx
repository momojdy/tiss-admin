import {recordWindow,chatHistory,watchChat} from './chatHistory';
import * as Clipboard from 'expo-clipboard';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Linking,Platform,TextInput,View} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import {File as ExpoFile} from 'expo-file-system';
import {supabase} from '../../lib/supabase';
import {Card,Section} from '../../ui/Card';
import {OutlineBtn} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';

type Ticket={id:string;user_id:string;subject:string;message:string;status:string;ticket_code:string;created_at:string};
type Reply={read_at:string|null;recalled_at:string|null;reply_to_id:string|null;id:string;sender_id:string;body:string;created_at:string};
type Document={id:string;customer_id:string;title:string;description:string;storage_path:string;published:boolean;created_at:string};
const BUCKET='konsoliss-hub-documents',MAX_BYTES=10*1024*1024;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fresh=()=> 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==='x'?n:(n&3)|8).toString(16)});
const input={borderWidth:1,borderColor:'#E5DCD0',backgroundColor:'#FFFDF8',borderRadius:8,padding:10,fontSize:12,color:'#2B1210',marginVertical:5} as const;
export function KonsolissHubOperations({initialTab='support',onModule}:{initialTab?:'support'|'documents';onModule?:(name:string)=>void}){
 const [tab,setTab]=useState(initialTab),[filter,setFilter]=useState(''),[tickets,setTickets]=useState<Ticket[]>([]),[documents,setDocuments]=useState<Document[]>([]),[selected,setSelected]=useState<Ticket|null>(null),[replies,setReplies]=useState<Reply[]>([]),[body,setBody]=useState(''),[customer,setCustomer]=useState(''),[title,setTitle]=useState(''),[description,setDescription]=useState(''),[confirm,setConfirm]=useState<Document|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false);
 const [viewer,setViewer]=useState(''),[quoted,setQuoted]=useState('');
 const lock=useRef(false),sequence=useRef(0),replySeq=useRef(0),mounted=useRef(true),replyKey=useRef(fresh());
 const pages=useRef({support:1,documents:1});
 const [more,setMore]=useState({support:false,documents:false});
 const refresh=useCallback(async()=>{const n=++sequence.current;setLoading(true);setError('');try{
  const current=await supabase.auth.getUser();if(current.error||!current.data.user)throw Error('Sign in first.');const owner=current.data.user.id;
  const uid=filter.trim();
  if(uid&&!UUID.test(uid))throw Error('Enter a complete customer UUID.');
  const [a,b]=await Promise.all([
   recordWindow(()=>{
    const q=supabase.from('settings_support_requests').select('id,user_id,subject,message,status,ticket_code,created_at').like('subject','[Konsoliss] %');
    return uid?q.eq('user_id',uid):q;
   },pages.current.support),
   recordWindow(()=>{
    const q=supabase.from('konsoliss_hub_documents').select('id,customer_id,title,description,storage_path,published,created_at');
    return uid?q.eq('customer_id',uid):q;
   },pages.current.documents)
  ]);
  const latest=await supabase.auth.getUser();
  if(!mounted.current||n!==sequence.current)return;
  if(latest.error||latest.data.user?.id!==owner)throw Error('Sign in again to view records.');
  if(a.error||b.error)throw Error('Unable to load Konsoliss records. Verify Super Admin access.');
  setMore({support:a.more,documents:b.more});
  setTickets((a.data||[]) as Ticket[]);setDocuments((b.data||[]) as Document[]);
 }catch(e){if(mounted.current&&n===sequence.current){setTickets([]);setDocuments([]);setMore({support:false,documents:false});setReplies([]);setSelected(null);setConfirm(null);setError(e instanceof Error?e.message:'Could not load records.');}}finally{if(mounted.current&&n===sequence.current)setLoading(false);}},[filter]);
 const windowRef=useRef({id:'',pages:1});
 const [older,setOlder]=useState(false);
 const windowSize=(value:string)=>windowRef.current.id===value?windowRef.current.pages:1;
 const loadReplies=useCallback(async(id:string)=>{const n=++replySeq.current;try{const current=await supabase.auth.getUser();if(current.error||!current.data.user)throw Error();const r=await chatHistory(supabase,'support',id,'id,sender_id,body,created_at,read_at,recalled_at,reply_to_id',windowSize(id));const latest=await supabase.auth.getUser();if(!mounted.current||n!==replySeq.current||latest.data.user?.id!==current.data.user.id)return;if(r.error)throw r.error;setOlder(r.more);setViewer(current.data.user.id);setReplies(((r.data||[]) as Reply[]).reverse());}catch{if(mounted.current&&n===replySeq.current)setError('Unable to load conversation.');}},[]);
 useEffect(()=>{mounted.current=true;void refresh();return()=>{mounted.current=false;sequence.current++;replySeq.current++;}},[refresh]);
 useEffect(()=>{setQuoted('');setBody('');replyKey.current=fresh();if(!selected)return;const id=selected.id;void loadReplies(id);const refresh=()=>void loadReplies(id);const stop=watchChat(supabase,'support',id,refresh);const timer=setInterval(refresh,60000);return()=>{stop();replySeq.current++;clearInterval(timer);};},[selected,loadReplies]);
 const run=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');try{await fn();}catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Action rejected. Retry.');}finally{lock.current=false;if(mounted.current)setBusy(false);}};
 const act=(action:'read'|'recall',ids:string[])=>void run(async()=>{
  if(!selected||!ids.length)return;
  const result=await supabase.rpc('konsoliss_chat_action',{p_kind:'support',p_thread:selected.id,p_action:action,p_ids:ids});
  if(result.error)throw Error('Unable to update this conversation.');
  await loadReplies(selected.id);
 });
 const unread=replies.filter(m=>m.sender_id===selected?.user_id&&!m.read_at&&!m.recalled_at).map(m=>m.id);
 const send=()=>void run(async()=>{if(!selected||!body.trim())return;const {data,error}=await supabase.auth.getUser();if(error||!data.user)throw Error('Sign in first.');const id=replyKey.current;
  const result=await supabase.from('konsoliss_hub_support_messages').insert({id,ticket_id:selected.id,sender_id:data.user.id,body:body.trim(),reply_to_id:quoted||null});if(result.error){const read=await supabase.from('konsoliss_hub_support_messages').select('id').eq('id',id).eq('ticket_id',selected.id).eq('sender_id',data.user.id).maybeSingle();if(read.error||!read.data)throw Error('Reply not confirmed. Your text is retained.');}
  if(!mounted.current)return;setQuoted('');setBody('');replyKey.current=fresh();setNotice('Reply saved. The customer receives a Konsoliss notification.');await loadReplies(selected.id);
 });
 const selectPdf=async()=>{const picked=await DocumentPicker.getDocumentAsync({type:'application/pdf',multiple:false,copyToCacheDirectory:true});if(picked.canceled)return null;const asset=picked.assets?.[0];if(!asset)throw Error('No document selected.');if(asset.size!==undefined&&asset.size>MAX_BYTES)throw Error('PDF must be 10 MB or smaller.');
  const buffer=Platform.OS==='web'?(asset.file?await asset.file.arrayBuffer():await (await fetch(asset.uri)).arrayBuffer()):await new ExpoFile(asset.uri).arrayBuffer();
  const magic=new Uint8Array(buffer,0,Math.min(5,buffer.byteLength));if(buffer.byteLength>MAX_BYTES||String.fromCharCode(...magic)!=='%PDF-')throw Error('Select a valid PDF of at most 10 MB.');return buffer;
 };
 const attach=async(doc:Document,buffer:ArrayBuffer)=>{const r=await supabase.storage.from(BUCKET).upload(doc.storage_path,buffer,{contentType:'application/pdf',upsert:false});if(r.error)throw Error('Upload not confirmed. The private draft was retained; check whether its PDF can be opened or retry.');setNotice('PDF uploaded privately. Review the customer and document, then publish.');};
 const create=()=>void run(async()=>{const uid=customer.trim();if(!UUID.test(uid)||!title.trim())throw Error('Enter the exact customer UUID and document title.');const buffer=await selectPdf();if(!buffer)return;const r=await supabase.from('konsoliss_hub_documents').insert({customer_id:uid,title:title.trim(),description:description.trim()}).select('id,customer_id,title,description,storage_path,published,created_at').single();if(r.error||!r.data)throw Error('Private document draft could not be created.');setCustomer('');setTitle('');setDescription('');try{await attach(r.data as Document,buffer);}finally{await refresh();}});
 const upload= (doc:Document)=>void run(async()=>{const buffer=await selectPdf();if(buffer)await attach(doc,buffer);await refresh();});
 const open=(doc:Document)=>void run(async()=>{const r=await supabase.storage.from(BUCKET).createSignedUrl(doc.storage_path,60);if(r.error||!r.data?.signedUrl)throw Error('No verified PDF is attached to this draft.');await Linking.openURL(r.data.signedUrl);});
 const publish=()=>void run(async()=>{if(!confirm)return;const r=await supabase.from('konsoliss_hub_documents').update({published:!confirm.published}).eq('id',confirm.id).eq('published',confirm.published).select('id,published').single();if(r.error||!r.data)throw Error('Publication state was not confirmed. Ensure the correct PDF has been uploaded.');setConfirm(null);setNotice(r.data.published?'Published to this customer only.':'Unpublished. Existing signed links expire within one minute.');await refresh();});
 return <View>
  <Section title="Konsoliss Hub operations">
   <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}><OutlineBtn primary={tab==='support'} disabled={busy} onPress={()=>{setTab('support');setConfirm(null);}}>Messages & support</OutlineBtn><OutlineBtn primary={tab==='documents'} disabled={busy} onPress={()=>{setTab('documents');setSelected(null);}}>Documents</OutlineBtn><OutlineBtn onPress={()=>onModule?.('Quotes and bookings')}>Bookings & claims</OutlineBtn><OutlineBtn onPress={()=>onModule?.('Sourcing+')}>Sourcing conversations</OutlineBtn><OutlineBtn onPress={()=>onModule?.('Warehouse')}>Warehouse requests</OutlineBtn></View>
   <TextInput style={input} placeholder="Filter by customer UUID" value={filter} editable={!busy} onChangeText={v=>{pages.current={support:1,documents:1};setMore({support:false,documents:false});setTickets([]);setDocuments([]);sequence.current++;replySeq.current++;setReplies([]);setBody('');setFilter(v);setSelected(null);setConfirm(null);}} autoCapitalize="none"/>
   <OutlineBtn disabled={loading||busy} onPress={()=>void refresh()}>{loading?'Loading…':'Refresh'}</OutlineBtn>
   {more[tab]?<OutlineBtn disabled={loading||busy} onPress={()=>{pages.current[tab]++;void refresh()}}>Load older records</OutlineBtn>:null}
   {error?<Txt size={11} color="#A90E02">{error}</Txt>:null}{notice?<Txt size={11} color="#14773F">{notice}</Txt>:null}
  </Section>
  {tab==='support'?<Section title="Konsoliss conversations">
    {selected?<><OutlineBtn disabled={busy} onPress={()=>{setSelected(null);setReplies([]);setBody('');}}>All conversations</OutlineBtn><Card><Txt size={13} weight={600}>{selected.subject}</Txt><Txt size={11} mut>{selected.ticket_code} · {selected.status} · {selected.user_id}</Txt><Txt size={11}>{selected.message}</Txt></Card>
     {unread.length?<OutlineBtn disabled={busy} onPress={()=>act('read',unread.slice(0,300))}>Mark as read ({unread.length})</OutlineBtn>:null}
     {older?<OutlineBtn disabled={busy} onPress={()=>{windowRef.current.pages++;void loadReplies(selected.id)}}>Earlier messages</OutlineBtn>:null}
     {replies.map(m=>{
      const [line]=m.body.split('\n');
      const [kind,id]=line.split(' · ');
      const reference=m.sender_id===selected.user_id&&['Booking','Quotation','Package','Sourcing'].includes(kind)&&UUID.test(id)&&line===kind+' · '+id;
      return <Card key={m.id}><Txt size={10} mut>{m.sender_id===selected.user_id?'Customer':'Konsoliss staff'} · {new Date(m.created_at).toLocaleString()}{m.read_at&&!m.recalled_at?' · Read':''}</Txt>
      {m.reply_to_id&&!m.recalled_at?<Txt size={10} mut>{replies.find(x=>x.id===m.reply_to_id)?.body??'Original message unavailable'}</Txt>:null}
      <Txt size={12}>{m.body}</Txt>
      {!m.recalled_at?<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
       <OutlineBtn disabled={busy} onPress={()=>{setQuoted(m.id);replyKey.current=fresh();}}>Reply</OutlineBtn>
       <OutlineBtn disabled={busy} onPress={()=>void Clipboard.setStringAsync(m.body).then(ok=>setNotice(ok?'Copied':'Copy unavailable')).catch(()=>setError('Copy unavailable'))}>Copy</OutlineBtn>
       {m.sender_id===viewer?<OutlineBtn disabled={busy} onPress={()=>act('recall',[m.id])}>Recall</OutlineBtn>:null}
      </View>:null}
      {reference?<OutlineBtn onPress={()=>void Clipboard.setStringAsync(id).then(ok=>setNotice(ok?'Reference copied':'Copy unavailable')).catch(()=>setError('Copy unavailable'))}>Copy {kind.toLowerCase()} ID</OutlineBtn>:null}
     </Card>})}
     {quoted?<View><Txt size={11} mut>{replies.find(m=>m.id===quoted)?.body??'Original message unavailable'}</Txt><OutlineBtn disabled={busy} onPress={()=>{setQuoted('');replyKey.current=fresh();}}>Cancel reply</OutlineBtn></View>:null}
     <TextInput value={body} onChangeText={v=>{setBody(v);replyKey.current=fresh();}} editable={!busy} maxLength={4000} multiline placeholder="Reply to this customer" style={[input,{minHeight:90}]}/><OutlineBtn primary disabled={busy||!body.trim()} onPress={send}>Send reply</OutlineBtn>
    </>:<>{tickets.filter(t=>!filter.trim()||UUID.test(filter.trim())||t.ticket_code?.toLowerCase().includes(filter.toLowerCase())||t.subject.toLowerCase().includes(filter.toLowerCase())).map(t=><Card key={t.id}><Txt size={12} weight={600}>{t.subject}</Txt><Txt size={10} mut>{t.ticket_code} · {t.status} · {t.user_id}</Txt><OutlineBtn disabled={busy} onPress={()=>{windowRef.current={id:t.id,pages:1};setOlder(false);setSelected(t);setReplies([]);setBody('');replyKey.current=fresh();}}>Open conversation</OutlineBtn></Card>)}{!loading&&!tickets.length?<Txt size={11} mut>No Konsoliss support tickets yet.</Txt>:null}</>}
   </Section>:<Section title="Private customer documents">
    <Txt size={11} mut>Upload a PDF as a private draft first. Verify the recipient and file before publication.</Txt>
    <TextInput style={input} value={customer} onChangeText={setCustomer} placeholder="Recipient customer UUID" autoCapitalize="none" editable={!busy}/>
    <TextInput style={input} value={title} onChangeText={setTitle} placeholder="Document title" maxLength={160} editable={!busy}/>
    <TextInput style={input} value={description} onChangeText={setDescription} placeholder="Description / booking reference" maxLength={1000} editable={!busy}/>
    <OutlineBtn primary disabled={busy||!UUID.test(customer.trim())||!title.trim()} onPress={create}>Select PDF & create private draft</OutlineBtn>
    {documents.map(d=><Card key={d.id}><Txt size={12} weight={600}>{d.title}</Txt><Txt size={11}>{d.customer_id} · {d.published?'Published':'Private draft'}</Txt><Txt size={10} mut>{d.description}</Txt><View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}><OutlineBtn disabled={busy} onPress={()=>open(d)}>Open PDF</OutlineBtn>{!d.published?<OutlineBtn disabled={busy} onPress={()=>upload(d)}>Attach PDF</OutlineBtn>:null}<OutlineBtn primary disabled={busy} onPress={()=>setConfirm(d)}>{d.published?'Unpublish':'Publish…'}</OutlineBtn></View>
    {confirm?.id===d.id?<View style={{gap:6}}><Txt size={11}>Confirm {d.published?'unpublishing':'publication to customer '+d.customer_id} of “{d.title}”.</Txt><OutlineBtn primary disabled={busy} onPress={publish}>Confirm</OutlineBtn><OutlineBtn disabled={busy} onPress={()=>setConfirm(null)}>Cancel</OutlineBtn></View>:null}</Card>)}
    {!loading&&!documents.length?<Txt size={11} mut>No customer documents yet.</Txt>:null}
   </Section>}
 </View>;
}
