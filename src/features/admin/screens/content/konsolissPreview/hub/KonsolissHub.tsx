import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,AppState,KeyboardAvoidingView,Linking,Platform,Pressable,RefreshControl,ScrollView,Share,TextInput,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg,{Path} from 'react-native-svg';
import {Tx} from '../KonsolissContent';
import type {KonsolissCopy} from '../cms/catalog';
import {emptyHub,fixtureHub,hubKey,searchHub,type HubApi,type HubData,type HubMessage,type HubPage,type HubRecord,type HubTarget} from './model';
type Palette={bg:string;tx:string;mu:string;ac:string;tint:string;card:string;bd:string;inp:string};
const paths:Record<string,string>={back:'M20 12H4m7-7-7 7 7 7',search:'M20 20l-6-6m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0',right:'m9 5 7 7-7 7',menu:'M4 12h.01M12 12h.01M20 12h.01',messages:'M3 4h18v13H9l-6 4zM7 9h10M7 13h7',notifications:'M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9M10 21h4',requests:'M8 4h8v3H8zM8 5H5v16h14V5h-3M8 11h8M8 15h8',payments:'M4 3h16v18l-4-2-4 2-4-2-4 2zM8 8h8M8 12h5M8 16h8',documents:'M5 3h9l5 5v13H5zM14 3v5h5M8 12h8M8 16h8',addresses:'M12 22s7-7 7-13a7 7 0 0 0-14 0c0 6 7 13 7 13zM12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6',claims:'M12 2l8 4v7c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-6',support:'M3 13V9a9 9 0 0 1 18 0v4M3 12h4v7H3zM17 12h4v7h-4zM17 19l-3 3h-4',activity:'M12 8v5l4 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',bookings:'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 5 9-5M12 12v9',send:'M3 3l18 9-18 9 4-9zM7 12h14',share:'M12 16V3m-5 5 5-5 5 5M5 13v8h14v-8'};
function Icon({name,color,size=23}:{name:string;color:string;size?:number}){return <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={paths[name]??paths.right} stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" fill="none"/></Svg>;}
const sections:HubPage[]=['messages','notifications','requests','payments','documents','addresses','claims','support'];
type Props={t:Palette;dark:boolean;copy:KonsolissCopy;locale:string;owner:string|null;api:HubApi;preview?:boolean;initialPage?:HubPage;onOpen:(target:HubTarget)=>void;onMenu:()=>void;onDockBack?:()=>void};
export default function KonsolissHub(props:Props){return <Hub key={(props.owner??'anon')+':'+String(props.preview)} {...props}/>;}
function Hub({t,dark,copy,locale,owner,api,preview=false,initialPage='home',onOpen,onMenu,onDockBack}:Props){
 const insets=useSafeAreaInsets();const [data,setData]=useState<HubData>(emptyHub),[loading,setLoading]=useState(true),[error,setError]=useState(false),[page,setPage]=useState<HubPage>(initialPage),[query,setQuery]=useState('');
 const [selected,setSelected]=useState<HubRecord|null>(null),[thread,setThread]=useState<HubMessage[]>([]),[threadLoading,setThreadLoading]=useState(false),[ticketForm,setTicketForm]=useState(false),[subject,setSubject]=useState(''),[body,setBody]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const seq=useRef(0),threadSeq=useRef(0),alive=useRef(true),lock=useRef(false),key=useRef(hubKey());
 const tx=(id:string)=>copy['hub.'+id]??id;
 const load=useCallback(async()=>{const n=++seq.current;setLoading(true);setError(false);try{const value=await api.load(owner);if(alive.current&&n===seq.current)setData(value);}catch{if(alive.current&&n===seq.current){setData(emptyHub());setError(true);}}finally{if(alive.current&&n===seq.current)setLoading(false);}},[api,owner]);
 const loadThread=useCallback(async(id:string)=>{const n=++threadSeq.current;setThreadLoading(true);try{const rows=await api.thread(owner,id);if(alive.current&&n===threadSeq.current)setThread(rows);}catch{if(alive.current&&n===threadSeq.current)setNotice(copy['hub.error']);}finally{if(alive.current&&n===threadSeq.current)setThreadLoading(false);}},[api,owner,copy]);
 useEffect(()=>{alive.current=true;void load();const app=AppState.addEventListener('change',s=>{if(s==='active')void load();});const timer=setInterval(()=>{if(AppState.currentState==='active')void load();},30000);return()=>{alive.current=false;seq.current++;threadSeq.current++;clearInterval(timer);app.remove();};},[load]);
 useEffect(()=>{if(selected?.target.kind!=='ticket'||!selected.target.id)return;const id=selected.target.id;void loadThread(id);const timer=setInterval(()=>{if(AppState.currentState==='active')void loadThread(id);},12000);return()=>{threadSeq.current++;clearInterval(timer);};},[selected,loadThread]);
 const go=(next:HubPage)=>{setPage(next);setSelected(null);setTicketForm(false);setNotice('');setQuery('');};
 const back=()=>{if(busy)return;if(selected||ticketForm){setSelected(null);setTicketForm(false);setThread([]);setBody('');setSubject('');setNotice('');return;}if(page!=='home')go('home');else onDockBack?.();};
 const open=async(r:HubRecord)=>{if(busy)return;setNotice('');if(r.noticeId&&r.unread&&!preview){try{await api.readNotice(owner,r.noticeId);setData(old=>({...old,unread:old.unread===null?null:Math.max(0,old.unread-1),notifications:old.notifications.map(v=>v.id===r.id?{...v,unread:false}:v),activity:old.activity.map(v=>v.id===r.id?{...v,unread:false}:v)}));}catch{setNotice(tx('error'));return;}}
  if(r.target.kind==='ticket'){setSelected(r);setThread([]);setBody('');key.current=hubKey();return;}
  if(r.target.kind==='document'){if(preview){setSelected(r);return;}try{const url=await api.documentUrl?.(owner,r.target.id!);if(!url||!/^https:\/\//.test(url))throw Error();await Linking.openURL(url);}catch{setNotice(tx('error'));}return;}
  if(r.target.kind==='none'||(preview&&r.target.kind!=='bookings')){setSelected(r);return;}onOpen(r.target);
 };
 const write=async()=>{if(preview||lock.current||!body.trim()||(!selected&&!subject.trim()))return;lock.current=true;setBusy(true);setNotice('');try{if(selected?.target.id){await api.reply(owner,selected.target.id,body,key.current);if(alive.current)await loadThread(selected.target.id);}else{await api.createTicket(owner,subject,body,key.current);if(alive.current){setTicketForm(false);setSubject('');void load();}}if(alive.current){setBody('');key.current=hubKey();}}catch{if(alive.current)setNotice(tx('error'));}finally{lock.current=false;if(alive.current)setBusy(false);}};
 const text=(s:React.ReactNode,size=12,color=t.tx,weight:'400'|'500'|'600'='400')=><Tx style={{color,fontSize:size,fontWeight:weight,lineHeight:size+5}}>{s}</Tx>;
 const label=(id:string,size=12,color=t.tx,weight:'400'|'500'|'600'='400')=><Tx contentKey={'hub.'+id} style={{fontSize:size,color,fontWeight:weight,lineHeight:size+5}}>{tx(id)}</Tx>;
 const date=(s?:string)=>s&&Number.isFinite(Date.parse(s))?new Date(s).toLocaleDateString(locale==='zh-Hans'?'zh-CN':locale):'';
 const btn=(title:string,run:()=>void,primary=false,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={run} style={{padding:11,borderRadius:8,backgroundColor:primary?t.ac:t.tint,alignItems:'center',opacity:disabled?.5:1}}>{text(title,12,primary?'#FFFBD4':t.ac,'500')}</Pressable>;
 const row=(r:HubRecord,icon:string='activity')=><Pressable key={r.id} accessibilityRole="button" onPress={()=>void open(r)} style={{flexDirection:'row',alignItems:'center',gap:11,paddingVertical:12,borderBottomWidth:.5,borderColor:t.bd}}>
   <Icon name={icon} color={t.ac} size={23}/><View style={{flex:1,gap:3}}>{text(r.titleKey?tx(r.titleKey):r.title,13,t.tx,'500')}{r.detail?text(r.detail,11.5,t.mu):null}{r.status||r.date?text([r.status?.replace(/_/g,' '),date(r.date)].filter(Boolean).join(' · '),10.5,t.mu):null}{r.amount?text(r.amount,11.5,t.ac,'500'):r.due?text(tx('due')+' '+date(r.due),11.5,t.ac,'500'):null}</View>{r.unread?<View style={{width:7,height:7,borderRadius:4,backgroundColor:t.ac}}/>:null}<Icon name="right" color={t.mu} size={15}/>
 </Pressable>;
 const sectionHeader=(id:string,run?:()=>void)=><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:15,marginBottom:3}}>{label(id,15,t.tx,'500')}{run?<Pressable accessibilityRole="button" onPress={run} style={{paddingVertical:8,paddingLeft:10}}>{label('viewAll',11,t.ac)}</Pressable>:null}</View>;
 const [month,setMonth]=useState('');const months=[...new Set(data.payments.map(r=>r.date?.slice(0,7)).filter((v):v is string=>!!v))].sort().reverse();const payments=month?data.payments.filter(r=>r.date?.startsWith(month)):data.payments;const list=page==='search'?searchHub(data,query):page==='home'?[]:page==='payments'?payments:data[page];
 const share=async(value:string)=>{if(preview){setNotice(tx('preview'));return;}try{await Share.share({message:value});}catch{setNotice(tx('error'));}};
 return <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1,backgroundColor:t.bg,paddingTop:Math.max(12,insets.top)}}>
  <View style={{paddingHorizontal:18,flexDirection:'row',alignItems:'center',gap:12,paddingBottom:10}}>
   {page!=='home'||selected||ticketForm?<Pressable accessibilityRole="button" accessibilityLabel={copy['common.back']} onPress={back} hitSlop={8}><Icon name="back" color={t.ac}/></Pressable>:null}
   <View style={{flex:1}}>{label(selected?(selected.target.kind==='ticket'?'conversation':'record'):ticketForm?'newTicket':page==='home'?'title':page,23,t.tx,'500')}</View>
   {!selected&&!ticketForm?<Pressable accessibilityRole="button" accessibilityLabel={tx('search')} onPress={()=>go('search')} hitSlop={8}><Icon name="search" color={t.ac}/></Pressable>:null}
   <Pressable accessibilityRole="button" accessibilityLabel={copy['a11y.quickMenu']} onPress={onMenu} hitSlop={8}><Icon name="menu" color={t.ac}/></Pressable>
  </View>
  <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{paddingHorizontal:19,paddingBottom:108+insets.bottom,gap:6}} refreshControl={<RefreshControl refreshing={loading&&!preview} onRefresh={()=>{void load();if(selected?.target.kind==='ticket'&&selected.target.id)void loadThread(selected.target.id);}} tintColor={t.ac} colors={[t.ac]}/>}>
   {preview?label('preview',10,t.mu):null}
   {error?<View style={{gap:6,paddingVertical:12}}>{label(owner?'error':'signIn',12,t.mu)}{btn(tx('retry'),()=>void load())}</View>:null}
   {data.errors.length&&!error?<View style={{gap:5,paddingVertical:5}}>{label('partial',11,t.mu)}{btn(tx('retry'),()=>void load())}</View>:null}
   {notice?text(notice,11,t.ac):null}
   {selected?<>
    {text(selected.title,16,t.tx,'500')}{selected.detail?text(selected.detail,12,t.mu):null}
    {selected.target.kind==='ticket'?<>{threadLoading&&!thread.length?<ActivityIndicator color={t.ac}/>:null}{thread.map(m=><View key={m.id} style={{maxWidth:'88%',alignSelf:m.mine?'flex-end':'flex-start',backgroundColor:m.mine?t.tint:t.card,borderRadius:12,padding:11,marginTop:7}}>{text(m.body,13)}{text(date(m.date),10,t.mu)}</View>)}
      <TextInput accessibilityLabel={tx('message')} placeholder={tx('message')} placeholderTextColor={t.mu} multiline maxLength={4000} editable={!busy&&!preview} value={body} onChangeText={v=>{setBody(v);key.current=hubKey();}} style={{minHeight:56,borderRadius:9,backgroundColor:t.inp,color:t.tx,padding:12,marginTop:10,fontSize:13}}/>{btn(tx('send'),()=>void write(),true,busy||preview||!body.trim())}</>:btn(tx('share'),()=>void share([selected.title,selected.detail,selected.amount,selected.reference].filter(Boolean).join('\n')))}
   </>:ticketForm?<><TextInput accessibilityLabel={tx('subject')} placeholder={tx('subject')} placeholderTextColor={t.mu} maxLength={160} editable={!busy&&!preview} value={subject} onChangeText={v=>{setSubject(v);key.current=hubKey();}} style={{backgroundColor:t.inp,color:t.tx,padding:12,borderRadius:8,fontSize:13}}/><TextInput accessibilityLabel={tx('message')} placeholder={tx('message')} placeholderTextColor={t.mu} maxLength={4000} multiline editable={!busy&&!preview} value={body} onChangeText={v=>{setBody(v);key.current=hubKey();}} style={{backgroundColor:t.inp,color:t.tx,padding:12,borderRadius:8,minHeight:110,fontSize:13}}/>{btn(tx('send'),()=>void write(),true,busy||preview||!subject.trim()||!body.trim())}</>:page==='home'?<>
    <Pressable accessibilityRole="button" onPress={()=>onOpen({kind:'bookings'})} style={{backgroundColor:'#A90E02',borderRadius:13,padding:17,gap:14}}>
     <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>{label('bookings',17,'#FFFBD4','500')}<Icon name="bookings" color="#FFFBD4"/></View>
     <View style={{flexDirection:'row'}}>{(['active','pending','completed'] as const).map(k=><View key={k} style={{flex:1,gap:3}}>{text(data.counts?.[k]??'—',25,'#FFFBD4','500')}{label(k,11,'#FFFBD4')}</View>)}</View>
     <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>{label('viewBookings',12,'#FFFBD4')}<Icon name="right" color="#FFFBD4" size={16}/></View>
    </Pressable>
    <View style={{flexDirection:'row',flexWrap:'wrap',paddingVertical:11,rowGap:17}}>{sections.map(s=><Pressable key={s} accessibilityRole="button" accessibilityLabel={tx(s)} onPress={()=>go(s)} style={{width:'25%',alignItems:'center',gap:6,minHeight:62,paddingHorizontal:3}}>
       <View style={{position:'relative',height:30,justifyContent:'center'}}><Icon name={s} color={t.ac} size={26}/>{s==='notifications'&&!!data.unread?<View style={{position:'absolute',right:-9,top:-3,backgroundColor:t.ac,borderRadius:9,minWidth:17,paddingHorizontal:3,alignItems:'center'}}>{text(data.unread>99?'99+':data.unread,10,'#FFFBD4','500')}</View>:null}</View><Tx contentKey={'hub.'+s} style={{textAlign:'center',fontSize:10.5,lineHeight:14,color:t.tx}}>{tx(s)}</Tx>
     </Pressable>)}</View>
    {sectionHeader('actions')}{data.actions.length?data.actions.map(r=>row(r,'requests')):!loading&&!error&&!data.errors.includes('actions')?label('noActions',12,t.mu):null}
    {sectionHeader('activity',()=>go('activity'))}{data.activity.slice(0,5).map(r=>row(r))}
    {!loading&&!data.activity.length?label('empty',12,t.mu):null}
   </>:<>
    {page==='search'?<TextInput accessibilityLabel={tx('search')} placeholder={tx('searchHint')} placeholderTextColor={t.mu} value={query} onChangeText={setQuery} style={{fontSize:13,padding:12,color:t.tx,backgroundColor:t.inp,borderRadius:8}}/>:null}
    {page==='payments'&&months.length?<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:5,paddingVertical:5}}>{['',...months].map(m=><Pressable key={m||'all'} onPress={()=>setMonth(m)} style={{padding:8,borderRadius:8,backgroundColor:m===month?t.tint:t.inp}}>{text(m||tx('allMonths'),11,t.ac)}</Pressable>)}</ScrollView>:null}{page==='search'||page==='payments'?label('recentLimit',10,t.mu):null}
    {page==='support'||page==='messages'?btn(tx('newTicket'),()=>{setSelected(null);setBody('');setSubject('');key.current=hubKey();setTicketForm(true);},true):null}
    {page==='payments'&&payments.length?btn(tx('shareStatement'),()=>void share([tx('payments'),month||tx('allMonths'),...payments.map(r=>[date(r.date),r.title,r.amount,r.status].filter(Boolean).join(' | '))].join('\n'))):null}
    {page==='documents'?btn(tx('requestDocument'),()=>{setSubject(tx('requestDocument'));setBody('');key.current=hubKey();setTicketForm(true);}):null}
    {page==='claims'?btn(tx('bookingClaims'),()=>onOpen({kind:'bookings'})):null}
    {page==='addresses'?label('addressInfo',11,t.mu):null}
    {page==='search'&&!query.trim()?label('searchHint',12,t.mu):loading&&!list.length?<ActivityIndicator color={t.ac}/>:list.length?list.map(r=>row(r,page)):label('empty',12,t.mu)}
    {page!=='search'&&list.length>=100?label('latest',10,t.mu):null}
   </>}
  </ScrollView>
 </KeyboardAvoidingView>;
}

// Content Editor booking history: fixture-only, with no consumer booking or payment adapter.
export function HubBookingPreview({t,copy,onClose}:{t:Palette;copy:KonsolissCopy;onClose:()=>void}){
 const [selected,setSelected]=useState<HubRecord|null>(null);
 return <View style={{gap:12,padding:12}}><Pressable onPress={selected?()=>setSelected(null):onClose}><Tx style={{color:t.ac,fontSize:13}}>{copy['common.back']??'Back'}</Tx></Pressable><Tx contentKey="hub.bookings" style={{fontSize:20,color:t.tx,fontWeight:'500'}}>{copy['hub.bookings']}</Tx><Tx contentKey="hub.preview" style={{fontSize:11,color:t.mu}}>{copy['hub.preview']}</Tx>{(selected?[selected]:fixtureHub.bookings).map(r=><Pressable key={r.id} onPress={()=>setSelected(r)} style={{padding:12,backgroundColor:t.card,borderRadius:9,gap:4}}><Tx style={{color:t.tx,fontSize:13}}>{r.title}</Tx><Tx style={{color:t.mu,fontSize:11}}>{r.reference} · {r.status}</Tx></Pressable>)}</View>;
}
