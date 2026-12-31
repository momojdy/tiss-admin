import {konsolissShortDate,bookingTerm} from '../bookingCopy';
import {requestFieldLayout,requestMessageLayout,chatMessageLayout} from '../formLayout';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,AppState,BackHandler,KeyboardAvoidingView,Linking,Platform,Pressable,RefreshControl,ScrollView,Share,TextInput,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg,{Path} from 'react-native-svg';
import {Tx} from '../KonsolissContent';
import KonsolissShipmentSamples from '../KonsolissShipmentSamples';
import type {KonsolissCopy} from '../cms/catalog';
import {usePaletteDocument} from '../warehouseFixtureAdapter';
import {originIndicator,originColors} from '../../../../featurePalette/featurePalette/contract';
import {useChatTools} from '../ChatTools';
import {displayAmount,pendingAmount,pendingLabels,pendingTime,chatReferences,supportReference,emptyHub,fixtureHub,hubKey,mergePaymentRows,paymentMonth,readNoticeInData,searchHub,type PaymentScope,type HubApi,type HubData,type HubMessage,type HubPage,type HubRecord,type HubTarget} from './model';
type Palette={bg:string;tx:string;mu:string;ac:string;tint:string;card:string;bd:string;inp:string};
const paths:Record<string,string>={back:'M15 6l-6 6 6 6',search:'M20 20l-6-6m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0',right:'m9 5 7 7-7 7',menu:'M4 12h.01M12 12h.01M20 12h.01',messages:'M3 4h18v13H9l-6 4zM7 9h10M7 13h7',notifications:'M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9M10 21h4',requests:'M8 4h8v3H8zM8 5H5v16h14V5h-3M8 11h8M8 15h8',payments:'M4 3h16v18l-4-2-4 2-4-2-4 2zM8 8h8M8 12h5M8 16h8',documents:'M5 3h9l5 5v13H5zM14 3v5h5M8 12h8M8 16h8',addresses:'M12 22s7-7 7-13a7 7 0 0 0-14 0c0 6 7 13 7 13zM12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6',claims:'M12 2l8 4v7c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-6',support:'M3 13V9a9 9 0 0 1 18 0v4M3 12h4v7H3zM17 12h4v7h-4zM17 19l-3 3h-4',activity:'M12 8v5l4 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',bookings:'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 5 9-5M12 12v9',send:'M3 3l18 9-18 9 4-9zM7 12h14',share:'M12 16V3m-5 5 5-5 5 5M5 13v8h14v-8'};
function Icon({name,color,size=23}:{name:string;color:string;size?:number}){return <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={paths[name]??paths.right} stroke={color} strokeWidth={name==='back'?2:1.5} strokeLinecap="round" strokeLinejoin="round" fill="none"/></Svg>;}
function HubButton({t,title,run,primary=false,disabled=false}:{t:Palette;title:string;run:()=>void;primary?:boolean;disabled?:boolean}){
 return <Pressable accessibilityRole="button" disabled={disabled} onPress={run}
  style={{padding:11,borderRadius:8,backgroundColor:primary?t.ac:t.tint,alignItems:'center',opacity:disabled?.5:1}}>
  <Tx style={{color:primary?'#FFFBD4':t.ac,fontSize:12,fontWeight:'500',lineHeight:17}}>{title}</Tx>
 </Pressable>;
}
const primary:HubPage[]=['messages','notifications','requests','payments'];
const secondary:HubPage[]=['documents','addresses','claims','support'];
type Props={noticeId?:string;onNoticeHandled?:()=>void;active?:boolean;stripeOverride?:string;t:Palette;dark:boolean;copy:KonsolissCopy;locale:string;owner:string|null;api:HubApi;preview?:boolean;initialPage?:HubPage;onOpen:(target:HubTarget)=>void;onMenu:()=>void;onDockBack?:()=>void};
export default function KonsolissHub(props:Props){return <Hub key={(props.owner??'anon')+':'+String(props.preview)} {...props}/>;}
function Hub({noticeId,onNoticeHandled,active=true,stripeOverride,t,dark,copy,locale,owner,api,preview=false,initialPage='home',onOpen,onMenu,onDockBack}:Props){
 const insets=useSafeAreaInsets(),palette=usePaletteDocument(),stripe=stripeOverride||originIndicator(palette,'konsoliss',dark?'dark':'light','notificationIndicator',originColors.konsoliss!);const [data,setData]=useState<HubData>(emptyHub),[loading,setLoading]=useState(true),[error,setError]=useState(false),[page,setPage]=useState<HubPage>(initialPage),[query,setQuery]=useState('');
 const [selected,setSelected]=useState<HubRecord|null>(null),[thread,setThread]=useState<HubMessage[]>([]),[threadLoading,setThreadLoading]=useState(false),[ticketForm,setTicketForm]=useState(false),[subject,setSubject]=useState(''),[body,setBody]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const chatScroll=useRef<React.ComponentRef<typeof ScrollView>>(null),followLatest=useRef(true);
 const seq=useRef(0),threadSeq=useRef(0),alive=useRef(true),lock=useRef(false),key=useRef(hubKey());
 const loadingLock=useRef(false),opening=useRef(false),moreLock=useRef(false),confirmedReads=useRef(new Set<string>()),currentPage=useRef<HubPage>(page);
 useEffect(()=>{currentPage.current=page;},[page]);
 const [paymentScope,setPaymentScope]=useState<PaymentScope>('wallet'),[paymentLoading,setPaymentLoading]=useState(false);
 const tx=(id:string)=>copy['hub.'+id]??id;
 const windows=useRef<Record<string,number>>({});
 const load=useCallback(async(quiet=false)=>{if(loadingLock.current||moreLock.current||opening.current)return;loadingLock.current=true;const n=++seq.current;if(!quiet){setLoading(true);setError(false);}try{let value=await api.load(owner,locale,windows.current);if(alive.current&&n===seq.current){for(const id of confirmedReads.current)value=readNoticeInData(value,id);setData(value);setError(false);}}catch(e){if(alive.current&&n===seq.current){if(e instanceof Error&&e.message==='Account changed')setData(emptyHub());setError(true);}}finally{if(n===seq.current){loadingLock.current=false;if(alive.current)setLoading(false);}}},[api,owner,locale]);
 const historyPages=useRef(1);
 const loadThread=useCallback(async(id:string,quiet=false)=>{const n=++threadSeq.current;if(!quiet)setThreadLoading(true);try{const rows=await api.thread(owner,id,historyPages.current,locale);if(alive.current&&n===threadSeq.current){setThread(rows);}}catch{if(alive.current&&n===threadSeq.current)setNotice(copy['hub.error']);}finally{if(alive.current&&n===threadSeq.current)setThreadLoading(false);}},[api,owner,copy,locale]);
 useEffect(()=>{alive.current=true;if(active)void load();const refreshInBackground=()=>{if(active&&currentPage.current!=='payments'&&AppState.currentState==='active')void load(true);};const app=AppState.addEventListener('change',state=>{if(state==='active')refreshInBackground();});const timer=setInterval(()=>{if(currentPage.current==='home'||!Object.keys(windows.current).length)refreshInBackground()},30000);return()=>{alive.current=false;seq.current++;threadSeq.current++;loadingLock.current=false;clearInterval(timer);app.remove();};},[load,active]);
 useEffect(()=>{if(!active||selected?.target.kind!=='ticket'||!selected.target.id)return;const id=selected.target.id;void loadThread(id);const refresh=()=>{if(AppState.currentState==='active')void loadThread(id,true)};
 const stop=api.watch?.(id,refresh),app=AppState.addEventListener('change',state=>{if(state==='active')refresh()});
 const timer=setInterval(refresh,60000);return()=>{stop?.();app.remove();threadSeq.current++;clearInterval(timer);};},[active,selected,loadThread,api]);
 const morePayments=async()=>{if(moreLock.current||loadingLock.current||preview)return;const scope=paymentScope,cursors=data.paymentNext[scope];if(!Object.keys(cursors).length)return;moreLock.current=true;setPaymentLoading(true);setNotice('');try{const next=await api.loadPayments(owner,scope,cursors);if(alive.current){setData(old=>({...old,...(scope==='wallet'?{payments:mergePaymentRows(old.payments,next.rows)}:{paymentRecords:mergePaymentRows(old.paymentRecords,next.rows)}),paymentNext:{...old.paymentNext,[scope]:next.next}}));if(next.partial)setNotice(tx('partial'));}}catch{if(alive.current)setNotice(tx('error'));}finally{moreLock.current=false;if(alive.current)setPaymentLoading(false);}};
 const go=useCallback((next:HubPage)=>{if(next==='home')windows.current={};setPage(next);setSelected(null);setTicketForm(false);setNotice('');setQuery('');},[]);
 const [picking,setPicking]=useState(false),[attached,setAttached]=useState<HubRecord|null>(null);
 const choices=chatReferences(data);
 const prefix=attached?supportReference(attached):'';
 const message=[prefix,body.trim()].filter(Boolean).join('\n');
 const attach=(r:HubRecord|null)=>{setAttached(r);setPicking(false);key.current=hubKey();};
 const back=useCallback(()=>{if(busy)return;if(picking){setPicking(false);return;}setAttached(null);if(selected||ticketForm){setSelected(null);setTicketForm(false);setThread([]);setBody('');setSubject('');setNotice('');return;}if(page!=='home')go('home');else onDockBack?.();},[picking,busy,selected,ticketForm,page,go,onDockBack]);
 useEffect(()=>{if(!active||Platform.OS!=='android')return;const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{back();return true;});return()=>subscription.remove();},[active,back]);
 const open=async(r:HubRecord)=>{if(busy||opening.current)return;opening.current=true;setNotice('');try{
  if(r.noticeId&&r.unread&&!preview&&!confirmedReads.current.has(r.noticeId)){await api.readNotice(owner,r.noticeId);if(!alive.current)return;confirmedReads.current.add(r.noticeId);setData(old=>readNoticeInData(old,r.noticeId!));}
  if(!alive.current)return;
  if(r.target.kind==='ticket'){historyPages.current=1;followLatest.current=true;setSelected(r);setThread([]);setAttached(null);setBody('');key.current=hubKey();return;}
  if(r.target.kind==='document'){if(preview){setSelected(r);return;}const url=await api.documentUrl?.(owner,r.target.id!);if(!alive.current)return;if(!url||!/^https:\/\//.test(url))throw Error();await Linking.openURL(url);return;}
  if(r.target.kind==='none'||(preview&&r.target.kind!=='bookings')){setSelected(r);return;}onOpen(r.target);
 }catch{if(alive.current)setNotice(tx('error'));}finally{opening.current=false;}};
 // Re-read the target by notification ID even when it has paged out of the Hub list.
 const handled=useRef<string|null>(null);
 const noticeActions=useRef({open,onNoticeHandled,tx});
 useEffect(()=>{noticeActions.current={open,onNoticeHandled,tx};});
 useEffect(()=>{
  if(!active||!noticeId||!owner||preview||!api.notice||handled.current===noticeId)return;
  let cancelled=false;
  void api.notice(owner,noticeId,locale).then(row=>{
   if(cancelled)return;
   handled.current=noticeId;noticeActions.current.onNoticeHandled?.();void noticeActions.current.open(row);
  }).catch(()=>{if(!cancelled){setNotice(noticeActions.current.tx('error'));noticeActions.current.onNoticeHandled?.();}});
  return ()=>{cancelled=true;};
 },[active,noticeId,owner,preview,api,locale]);
 const ticketId=selected?.target.kind==='ticket'?selected.target.id:undefined;
 const chat=useChatTools(ticketId,thread,locale,dark,{ink:t.tx,muted:t.mu,surface:t.card,accent:t.ac},preview||busy||!active,async(action,ids)=>{
  if(!ticketId||!api.chatAction)throw Error();
  await api.chatAction(owner,ticketId,action,ids);
  if(alive.current){await loadThread(ticketId,true);if(action==='read')void load(true)}
 },()=>{key.current=hubKey();});
 const write=async()=>{if(preview||lock.current||!message||message.length>4000||(!selected&&!subject.trim()))return;lock.current=true;setBusy(true);setNotice('');try{if(selected?.target.id){await api.reply(owner,selected.target.id,message,key.current,chat.reply);chat.clear();followLatest.current=true;if(alive.current)await loadThread(selected.target.id);}else{await api.createTicket(owner,subject,message,key.current);if(alive.current){setTicketForm(false);setSubject('');void load();}}if(alive.current){setAttached(null);setBody('');key.current=hubKey();}}catch{if(alive.current)setNotice(tx('error'));}finally{lock.current=false;if(alive.current)setBusy(false);}};
 const text=(s:React.ReactNode,size=12,color=t.tx,weight:'400'|'500'|'600'='400')=><Tx style={{color,fontSize:size,fontWeight:weight,lineHeight:size+5}}>{s}</Tx>;
 const label=(id:string,size=12,color=t.tx,weight:'400'|'500'|'600'='400')=><Tx contentKey={'hub.'+id} style={{fontSize:size,color,fontWeight:weight,lineHeight:size+5}}>{tx(id)}</Tx>;
 const date=(s?:string)=>s&&Number.isFinite(Date.parse(s))?new Date(s).toLocaleDateString(locale==='zh-Hans'?'zh-CN':locale):'';
 const direction=(v:string)=>['debit','out','outgoing'].includes(v.toLowerCase())?tx('debit'):['credit','in','incoming'].includes(v.toLowerCase())?tx('credit'):v;
 const status=(value:string)=>bookingTerm(locale,value);
 const shortDate=(value?:string)=>value&&Number.isFinite(Date.parse(value))?konsolissShortDate(value,locale,false,new Date(value).getFullYear()!==new Date().getFullYear()):'';
 const [clock,setClock]=useState(Date.now);

 const ticking=data.actions.some(r=>r.deadline);
 useEffect(()=>{
  if(!active||!ticking)return;
  const next=Math.min(...data.actions.map(r=>r.deadline??Infinity));
  const timer=setTimeout(()=>void load(true),Math.max(0,next-Date.now())+100);
  return()=>clearTimeout(timer);
 },[active,ticking,data.actions,load]);
 useEffect(()=>{if(!ticking||!active)return;const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer)},[ticking,active]);
 const badge=(s:HubPage)=>s==='messages'?data.unreadMessages??0:s==='notifications'?data.unread??0:0;
 const rowIcon=(r:HubRecord)=>r.target.kind==='bookings'?(r.target.bookingKind==='quote'?'requests':'bookings'):r.target.kind==='warehouse'?'bookings':r.target.kind==='sourcing'?'requests':r.target.kind==='ticket'||r.target.kind==='sourcingMessage'?'messages':r.target.kind==='document'?'documents':r.direction?'payments':'activity';
 const row=(r:HubRecord,icon?:string,compact=false)=>r.deadline&&clock>=r.deadline?null:<Pressable key={r.id} accessibilityRole="button" onPress={()=>void open(r)} style={{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:compact?10:12,borderBottomWidth:.5,borderColor:t.bd,minHeight:compact?55:48}}>
   <Icon name={icon&&icon!=='activity'?icon:rowIcon(r)} color={t.ac} size={19}/>
   <View style={{flex:1,minWidth:0,gap:3}}>
     <View style={{flexDirection:'row',alignItems:'center',gap:8}}><View style={{flex:1,minWidth:0}}>{text(r.deadline?pendingLabels(locale)[0]+' · '+pendingTime(r.deadline,clock):r.titleKey?tx(r.titleKey):r.title,12.5,t.tx)}</View>{compact&&r.date?text(shortDate(r.date),10.5,t.mu):null}</View>
     {compact?<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}><View style={{flex:1,minWidth:0}}>{r.detail?text(r.detail,11,t.mu):r.amount?text(pendingAmount(r,locale),11,t.ac):r.reference?text(r.reference,11,t.mu):null}</View>{r.status?text(status(r.status),10.5,t.mu):null}</View>:<>{r.detail?text(r.detail,11.5,t.mu):null}{r.status||r.date||r.direction?text([r.direction?direction(r.direction):'',r.status?status(r.status):'',date(r.date)].filter(Boolean).join(' · '),10.5,t.mu):null}{r.amount?text(pendingAmount(r,locale),11.5,t.ac):r.due?text(tx('due')+' '+date(r.due),11.5,t.ac):null}{r.originalAmount?text(tx('originalPaid')+' · '+displayAmount(r.originalAmount,locale),10.5,t.mu):null}{r.refundedAmount?text(tx('refundedAmount')+' · '+displayAmount(r.refundedAmount,locale),10.5,t.mu):null}</>}
     {r.deadline?text(pendingLabels(locale)[5],11,t.mu):null}{compact&&r.detail&&r.amount?text(pendingAmount(r,locale),11.5,t.ac):null}{compact&&r.due?text(tx('due')+' '+date(r.due),11,t.ac):null}{compact&&r.direction?text(direction(r.direction),10.5,t.mu):null}{compact&&r.originalAmount?text(tx('originalPaid')+' · '+displayAmount(r.originalAmount,locale),10.5,t.mu):null}{compact&&r.refundedAmount?text(tx('refundedAmount')+' · '+displayAmount(r.refundedAmount,locale),10.5,t.mu):null}
   </View>{r.unread?<View style={{width:6,height:6,borderRadius:3,backgroundColor:t.ac}}/>:null}<Icon name="right" color={t.mu} size={15}/>
 </Pressable>;
 const sectionHeader=(id:string,run?:()=>void)=><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:5,marginBottom:2,minHeight:27}}>{label(id,14,t.tx,'400')}{run?<Pressable accessibilityRole="button" onPress={run} style={{paddingVertical:5,paddingLeft:10}}>{label('viewAll',11,t.ac)}</Pressable>:null}</View>;
 const [month,setMonth]=useState('');const paymentRows=paymentScope==='wallet'?data.payments:data.paymentRecords,hasOlder=Object.keys(data.paymentNext[paymentScope]).length>0;const months=[...new Set(paymentRows.map(paymentMonth).filter(Boolean))].sort().reverse();const payments=month?paymentRows.filter(r=>paymentMonth(r)===month):paymentRows;const list=page==='search'?searchHub(data,query):page==='home'?[]:page==='payments'?payments:data[page];
 const share=async(value:string)=>{if(preview){setNotice(tx('preview'));return;}try{await Share.share({message:value});}catch{setNotice(tx('error'));}};
 return <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1,backgroundColor:t.bg}}>
  <KonsolissHeader hideStripe={!!ticketId} t={t} dark={dark} stripe={stripe} back={back} backLabel={copy['a11y.back']??copy['common.back']} menuLabel={copy['a11y.quickMenu']} onMenu={onMenu} title={selected?.target.kind==='ticket'?<Tx numberOfLines={1} style={{fontSize:16,color:t.tx}}>{selected.titleKey?tx(selected.titleKey):selected.title}</Tx>:label(selected?'record':ticketForm?'newTicket':page==='home'?'title':page,17,t.tx,'400')}>
   {!selected&&!ticketForm?<Pressable accessibilityRole="button" accessibilityLabel={tx('search')} onPress={()=>go('search')} hitSlop={8} style={{paddingBottom:9,paddingRight:4}}><Icon name="search" color={t.ac} size={22}/></Pressable>:null}
  </KonsolissHeader>
  {selected?.target.kind==='ticket'?<>
   <ScrollView ref={chatScroll} testID="hub-conversation" style={{flex:1}} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
    contentContainerStyle={{paddingHorizontal:16,paddingVertical:10}} scrollEventThrottle={80}
    onScroll={({nativeEvent:e})=>{followLatest.current=e.contentSize.height-e.contentOffset.y-e.layoutMeasurement.height<90;}}
    onContentSizeChange={()=>{if(followLatest.current)chatScroll.current?.scrollToEnd({animated:false});}}
    onLayout={()=>{if(followLatest.current)chatScroll.current?.scrollToEnd({animated:false});}}
    refreshControl={preview?undefined:<RefreshControl refreshing={false} onRefresh={()=>void loadThread(selected.target.id!)}/>}>
    {threadLoading&&!thread.length?<ActivityIndicator size="small" color={t.ac}/>:null}
    {thread[0]?.older?<HubButton t={t} title={tx('loadOlder')} run={()=>{followLatest.current=false;historyPages.current++;void loadThread(selected.target.id!)}} primary={false} disabled={threadLoading}/>:null}
    {thread.map((m,i)=>{
     const day=date(m.date),newDay=!i||day!==date(thread[i-1].date);
     const first=newDay||thread[i-1].mine!==m.mine;
     const last=i===thread.length-1||thread[i+1].mine!==m.mine||day!==date(thread[i+1].date);
     const time=day?new Date(m.date).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'}):'';
     const mine=m.mine;
     const [firstLine,...caption]=m.body.split('\n');
     const shared=mine&&!m.recalled_at?choices.find(r=>supportReference(r)===firstLine):undefined;
     return <React.Fragment key={m.id}>
      {newDay&&day?<View style={{alignSelf:'center',marginVertical:10,paddingHorizontal:12,paddingVertical:3,borderRadius:14}}>{text(day,11,t.mu)}</View>:null}
      <View style={{flexDirection:'row',justifyContent:mine?'flex-end':'flex-start',alignItems:'flex-end',gap:7,marginTop:first?10:4}}>
       {!mine?<View style={{width:30,height:30,borderRadius:15,backgroundColor:last?'#89182F':'transparent',alignItems:'center',justifyContent:'center'}}>{last?text('K',15,'#FFFBD4','600'):null}</View>:null}
       <View style={{maxWidth:'78%',alignItems:mine?'flex-end':'flex-start',gap:4}}>
        {!mine&&first?text('Konsoliss',11,t.mu,'500'):null}
        <Pressable {...chat.actions(m)} style={{backgroundColor:mine?(dark?'#592E35':'#F7DBBE'):dark?'#322421':'#FFFFFF',borderRadius:8,paddingHorizontal:13,paddingVertical:9,gap:3}}>
         {!m.recalled_at&&chat.quote(m.reply_to_id)}
         {shared?<Pressable accessibilityRole="button" onPress={()=>void open(shared)} style={{flexDirection:'row',alignItems:'center',gap:9,paddingVertical:4}}>
          <Icon name="bookings" color={t.ac} size={20}/>
          <View style={{flexShrink:1,gap:3}}>{text(shared.titleKey?tx(shared.titleKey):shared.title,14,t.tx)}{text([shared.detail?.slice(0,45),date(shared.date)].filter(Boolean).join(' · '),11,t.mu)}</View>
          <Icon name="right" color={t.mu} size={16}/>
         </Pressable>:null}
         {!shared||caption.length?<Tx style={{fontSize:14,lineHeight:21,color:t.tx}}>{shared?caption.join('\n'):chat.body(m)}</Tx>:null}
         <Tx style={{fontSize:10,lineHeight:13,alignSelf:'flex-end',color:t.mu}}>{time}{chat.receipt(m)}</Tx>
        </Pressable>
       </View>
      </View>
     </React.Fragment>;
    })}
   </ScrollView>
   {notice?<Pressable accessibilityRole="button" accessibilityLabel={tx('retry')} onPress={()=>{setNotice('');void loadThread(selected.target.id!);}} style={{paddingHorizontal:16,paddingVertical:8}}>{text(notice+' · '+tx('retry'),12,t.ac)}</Pressable>:null}
   {chat.tools}
   {picking?<ScrollView style={{maxHeight:215,flexGrow:0,backgroundColor:t.card}} keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingHorizontal:16}}>
    {choices.map(r=><Pressable key={r.target.kind+r.target.id} accessibilityRole="button" onPress={()=>attach(r)} style={{paddingVertical:10,gap:3}}>
     {text(r.titleKey?tx(r.titleKey):r.title,14,t.tx)}
     {text([r.detail?.slice(0,60),date(r.date),r.target.id?.slice(0,8)].filter(Boolean).join(' · '),11,t.mu)}
    </Pressable>)}
   </ScrollView>:null}
   {attached?<Pressable disabled={busy} accessibilityRole="button" onPress={()=>attach(null)} style={{paddingHorizontal:16,paddingVertical:9,flexDirection:'row',alignItems:'center',gap:8}}>
    <Icon name="bookings" color={t.ac}/><View style={{flex:1}}>{text(attached.titleKey?tx(attached.titleKey):attached.title,13,t.tx)}{text(attached.detail?.slice(0,55)||prefix.slice(0,18),11,t.mu)}</View>{text('×',21,t.mu)}
   </Pressable>:null}
   <View testID="hub-composer" style={{flexDirection:'row',alignItems:'center',paddingTop:5,paddingBottom:Math.max(10,insets.bottom),paddingHorizontal:7,gap:5}}>
    {choices.length?<Pressable accessibilityRole="button" accessibilityLabel={tx('share')+' · '+tx('bookings')} disabled={busy} onPress={()=>setPicking(v=>!v)} style={{width:38,height:42,alignItems:'center',justifyContent:'center'}}>{text(picking?'×':'+',26,t.ac)}</Pressable>:null}
    <TextInput accessibilityLabel={tx('message')} placeholder={tx('message')} placeholderTextColor={t.mu} multiline maxLength={4000-prefix.length-(prefix?1:0)} editable={!busy&&!preview} value={body}
     onChangeText={v=>{setBody(v);key.current=hubKey();}} style={[chatMessageLayout,{flex:1,borderRadius:7,backgroundColor:dark?t.inp:'#FFFFFF',color:t.tx,paddingHorizontal:16,paddingVertical:11,fontSize:14,lineHeight:21}]}/>
    <Pressable accessibilityRole="button" accessibilityLabel={tx('send')} disabled={busy||preview||!message||message.length>4000} onPress={()=>void write()}
     style={{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:'transparent'}}>
     {busy?<ActivityIndicator size="small" color={t.ac}/>:<Svg width={22} height={22} viewBox="0 0 24 24"><Path d="M3 10.5 21 3l-6.8 18-3.4-7.7L3 10.5Zm7.8 2.8L21 3" stroke={message&&!preview?t.ac:t.mu} strokeWidth={1.65} strokeLinejoin="round" strokeLinecap="round" fill="none"/></Svg>}
    </Pressable>
   </View>
  </>:<ScrollView keyboardShouldPersistTaps="handled"  showsVerticalScrollIndicator={false} contentContainerStyle={{paddingHorizontal:18,paddingTop:12,paddingBottom:Math.max(18,insets.bottom)+8,gap:7}} refreshControl={<RefreshControl refreshing={false} onRefresh={()=>void load()} tintColor={t.ac} colors={[t.ac]}/>}>
   {preview?label('preview',10,t.mu):null}{loading&&!preview?<ActivityIndicator size="small" color={t.ac}/>:null}
   {error?<View style={{gap:6,paddingVertical:12}}>{label(owner?'error':'signIn',12,t.mu)}{<HubButton t={t} title={tx('retry')} run={()=>void load()}/>}</View>:null}
   {data.errors.length&&!error?<View style={{gap:5,paddingVertical:5}}>{label('partial',11,t.mu)}{<HubButton t={t} title={tx('retry')} run={()=>void load()}/>}</View>:null}
   {notice?text(notice,11,t.ac):null}
   {selected?<>
    {text(selected.titleKey?tx(selected.titleKey):selected.title,16,t.tx,'500')}{selected.detail?text(selected.detail,12,t.mu):null}<>{selected.amount?text(selected.amount,17,t.ac,'500'):null}{selected.date||selected.status||selected.direction?text([selected.direction?direction(selected.direction):'',selected.status?.replace(/_/g,' '),date(selected.date)].filter(Boolean).join(' · '),11,t.mu):null}{selected.reference?text(selected.reference,10.5,t.mu):null}</>
    {<HubButton t={t} title={tx('share')} run={()=>void share([selected.titleKey?tx(selected.titleKey):selected.title,selected.detail,selected.amount,selected.direction?direction(selected.direction):'',selected.status,date(selected.date),selected.reference].filter(Boolean).join('\n'))}/>}
   </>:ticketForm?<><TextInput accessibilityLabel={tx('subject')} placeholder={tx('subject')} placeholderTextColor={t.mu} maxLength={160} editable={!busy&&!preview} value={subject} onChangeText={v=>{setSubject(v);key.current=hubKey();}} style={[requestFieldLayout,{backgroundColor:t.inp,color:t.tx,paddingHorizontal:12,paddingVertical:10,borderRadius:8,fontSize:13}]}/><TextInput accessibilityLabel={tx('message')} placeholder={tx('message')} placeholderTextColor={t.mu} maxLength={4000} multiline editable={!busy&&!preview} value={body} onChangeText={v=>{setBody(v);key.current=hubKey();}} style={[requestMessageLayout,{backgroundColor:t.inp,color:t.tx,padding:12,borderRadius:8,fontSize:13}]}/>{<HubButton t={t} title={tx('send')} run={()=>void write()} primary={true} disabled={busy||preview||!subject.trim()||!body.trim()}/>}</>:page==='home'?<>
    <Pressable testID="hub-booking-summary" accessibilityRole="button" onPress={()=>onOpen({kind:'bookings'})} style={{backgroundColor:'#A90E02',borderRadius:13,paddingHorizontal:17,paddingTop:14,paddingBottom:13,gap:11}}>
     <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>{label('bookings',16,'#FFFBD4','400')}<Icon name="bookings" color="#FFFBD4" size={23}/></View>
     <View style={{flexDirection:'row'}}>{(['active','pending','completed'] as const).map(k=><View key={k} style={{flex:1,gap:2}}>{text(data.counts?.[k]??'—',25,'#FFFBD4','400')}{label(k,11,'#FFFBD4')}</View>)}</View>
     <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>{label('viewBookings',12,'#FFFBD4')}<Icon name="right" color="#FFFBD4" size={16}/></View>
    </Pressable>
    <View testID="hub-primary-actions" style={{flexDirection:'row',alignItems:'flex-start',paddingTop:13,paddingBottom:11}}>{primary.map(s=><Pressable key={s} accessibilityRole="button" accessibilityLabel={tx(s)} onPress={()=>go(s)} style={{width:'25%',alignItems:'center',gap:5,minHeight:50,paddingHorizontal:2}}>
      <View style={{position:'relative',height:25,justifyContent:'center'}}><Icon name={s} color={t.ac} size={23}/>{badge(s)>0?<View style={{position:'absolute',right:-7,top:-3,backgroundColor:t.ac,borderRadius:9,minWidth:15,paddingHorizontal:3,alignItems:'center'}}><Tx style={{fontSize:9,lineHeight:14,color:'#FFFBD4'}}>{badge(s)>99?'99+':badge(s)}</Tx></View>:null}</View><Tx contentKey={'hub.'+s} style={{textAlign:'center',fontSize:11,lineHeight:15,color:t.tx,fontWeight:'400'}}>{tx(s)}</Tx>
    </Pressable>)}</View>
    <View testID="hub-secondary-actions" style={{borderTopWidth:.5,borderBottomWidth:.5,borderColor:t.bd,paddingVertical:2,marginTop:-4}}>
     {[secondary.slice(0,2),secondary.slice(2)].map((group,i)=><View key={i} style={{flexDirection:'row',borderTopWidth:i?.5:0,borderColor:t.bd}}>{group.map((s,j)=><Pressable key={s} accessibilityRole="button" accessibilityLabel={tx(s)} onPress={()=>go(s)} style={{flex:1,flexDirection:'row',alignItems:'center',gap:8,minHeight:38,paddingHorizontal:j?10:1}}><Icon name={s} size={17} color={t.mu}/><View style={{flex:1,minWidth:0}}>{label(s,12,t.tx)}</View><Icon name="right" size={13} color={t.mu}/></Pressable>)}</View>)}
    </View>
    {data.actions.length?<View style={{paddingTop:4}}>{sectionHeader('actions')}{data.actions.map(r=>row(r,'requests',true))}</View>:!loading&&!error&&!data.errors.length&&!data.olderSections?.includes('home')?<View style={{flexDirection:'row',alignItems:'center',gap:6,paddingTop:5,paddingBottom:2}}><Icon name="claims" color={t.mu} size={15}/>{label('noActions',11,t.mu)}</View>:null}
    {data.olderSections?.includes(page)?<HubButton t={t} title={tx('loadOlder')} run={()=>{if(loadingLock.current||moreLock.current||opening.current)return;windows.current[page]=(windows.current[page]||0)+1;void load()}} primary={false} disabled={loading||preview}/>:null}
    <View testID="hub-activity-section" style={{paddingTop:4}}>
      {sectionHeader('activity',()=>go('activity'))}{data.activity.slice(0,5).map(r=>row(r,undefined,true))}
      {!loading&&!error&&!data.errors.length&&!data.activity.length?label('empty',12,t.mu):null}
    </View>
   </>:<>
    {page==='search'?<TextInput accessibilityLabel={tx('search')} placeholder={tx('searchHint')} placeholderTextColor={t.mu} value={query} onChangeText={setQuery} style={{fontSize:13,padding:12,color:t.tx,backgroundColor:t.inp,borderRadius:8}}/>:null}
    {page==='payments'?<>
     <View style={{flexDirection:'row',gap:6,paddingVertical:4}}>{(['wallet','records'] as const).map(scope=><Pressable key={scope} accessibilityRole="button" accessibilityState={{selected:paymentScope===scope}} onPress={()=>{setPaymentScope(scope);setMonth('');setNotice('');}} style={{flex:1,paddingVertical:8,alignItems:'center',borderBottomWidth:paymentScope===scope?1.5:.5,borderColor:paymentScope===scope?t.ac:t.bd}}>{label(scope==='wallet'?'walletActivity':'verifiedPayments',12,paymentScope===scope?t.ac:t.mu,'500')}</Pressable>)}</View>
     {label(paymentScope==='wallet'?'walletPaymentInfo':'verifiedPaymentInfo',11,t.mu)}
     {months.length?<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:5,paddingVertical:5}}>{['',...months].map(m=><Pressable key={m||'all'} onPress={()=>setMonth(m)} style={{padding:8,borderRadius:8,backgroundColor:m===month?t.tint:t.inp}}>{text(m||tx('allLoadedDates'),11,t.ac)}</Pressable>)}</ScrollView>:null}
    </>:null}{page==='search'?label('recentLimit',10,t.mu):null}
    {page==='support'||page==='messages'?<HubButton t={t} title={tx('newTicket')} run={()=>{setSelected(null);setBody('');setSubject('');key.current=hubKey();setTicketForm(true);}} primary={true}/>:null}
    {page==='payments'&&paymentScope==='wallet'&&payments.length?<HubButton t={t} title={tx('shareLoadedStatement')} run={()=>void share([tx('walletActivity'),month||tx('allLoadedDates'),tx('loadedRecordsOnly'),...payments.map(r=>[date(r.date),r.title,r.direction?direction(r.direction):'',r.amount,r.status,r.reference].filter(Boolean).join(' | '))].join('\n'))}/>:null}
    {page==='documents'?<HubButton t={t} title={tx('requestDocument')} run={()=>{setSubject(tx('requestDocument'));setAttached(null);setBody('');key.current=hubKey();setTicketForm(true);}}/>:null}
    {page==='claims'?<HubButton t={t} title={tx('bookingClaims')} run={()=>onOpen({kind:'bookings'})}/>:null}
    {page==='addresses'?label('addressInfo',11,t.mu):null}
    {page==='search'&&!query.trim()?label('searchHint',12,t.mu):(loading||error||data.errors.length>0)&&!list.length?null:list.length?list.map(r=>row(r,page,page==='activity')):label('empty',12,t.mu)}
    {page==='payments'&&hasOlder?<HubButton t={t} title={tx('loadOlder')} run={()=>void morePayments()} primary={false} disabled={loading||paymentLoading||preview}/>:null}{page==='payments'&&paymentLoading?<ActivityIndicator size="small" color={t.ac}/>:null}{data.olderSections?.includes(page)?<HubButton t={t} title={tx('loadOlder')} run={()=>{if(loadingLock.current||moreLock.current||opening.current)return;windows.current[page]=(windows.current[page]||0)+1;void load()}} primary={false} disabled={loading||preview}/>:null}
   </>}
  </ScrollView>}
 </KeyboardAvoidingView>;
}

// Content Editor booking history: the original sample component, with fixture-only history.
export function HubBookingPreview({t,copy,dark,showSamples=true,onClose}:{t:Palette;copy:KonsolissCopy;dark:boolean;showSamples?:boolean;onClose:()=>void}){
 const [samples,setSamples]=useState(showSamples),[selected,setSelected]=useState<HubRecord|null>(null);
 const line=dark?'rgba(255,251,212,.18)':'rgba(169,14,2,.16)';
 const back=selected?()=>setSelected(null):onClose;
 return <View style={{flex:1,minHeight:0,backgroundColor:t.bg}}>
  <View style={{width:40,height:4,borderRadius:3,backgroundColor:dark?'#6D6050':'#C3B38F',alignSelf:'center',marginBottom:12}}/>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderBottomWidth:.5,borderBottomColor:line,paddingVertical:4,marginBottom:10}}>
   <Pressable accessibilityRole="button" accessibilityLabel={copy['common.back']??'Back'} onPress={back} hitSlop={10} style={{paddingRight:9,paddingVertical:8}}><Svg width={20} height={20} viewBox="0 0 24 24" fill="none"><Path d="m15 6-6 6 6 6" stroke={t.tx} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round"/></Svg></Pressable>
   <View style={{flex:1}}><Tx contentKey={selected?'bookspace.bookingDetails':'hub.bookings'} style={{fontSize:21,color:t.tx,fontWeight:'500',lineHeight:30.66}}>{selected?(copy['bookspace.bookingDetails']??'Booking details'):copy['hub.bookings']}</Tx></View>
   <Pressable accessibilityRole="button" accessibilityLabel={copy['common.close']??'Close'} onPress={onClose}><Svg width={24} height={24} viewBox="0 0 24 24" fill="none"><Path d="M6 6l12 12M18 6 6 18" stroke={t.tx} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round"/></Svg></Pressable>
  </View>
  {samples?<KonsolissShipmentSamples dark={dark} onShowLive={()=>setSamples(false)}/>:<ScrollView style={{flexShrink:1}} contentContainerStyle={{gap:12,padding:12}}><Tx contentKey="hub.preview" style={{fontSize:11,color:t.mu}}>{copy['hub.preview']}</Tx>{(selected?[selected]:fixtureHub.bookings).map(r=><Pressable key={r.id} onPress={()=>setSelected(r)} style={{padding:12,backgroundColor:t.card,borderRadius:9,gap:4}}><Tx style={{color:t.tx,fontSize:13}}>{r.title}</Tx><Tx style={{color:t.mu,fontSize:11}}>{r.reference} · {r.status}</Tx></Pressable>)}</ScrollView>}
 </View>;
}

export function KonsolissHeader({hideStripe=false,t,dark,stripe,back,backLabel,menuLabel,onMenu,title,children}:{
 hideStripe?:boolean;t:{ac:string};dark:boolean;stripe:string;back:()=>void;backLabel:string;menuLabel:string;onMenu:()=>void;title:React.ReactNode;children?:React.ReactNode
}){
 const {top}=useSafeAreaInsets();
 return <>
  <View testID="hub-standard-header" style={{height:100+Math.max(0,top-46),paddingBottom:12,paddingHorizontal:16,flexDirection:'row',alignItems:'flex-end',gap:10}}>
   <Pressable testID="hub-back" accessibilityRole="button" accessibilityLabel={backLabel} onPress={back} hitSlop={10} style={{paddingBottom:9}}><Icon name="back" color={t.ac} size={22}/></Pressable>
   <View style={{flex:1,minWidth:0,paddingBottom:9}}>{title}</View>
   {children}
   <Pressable accessibilityRole="button" accessibilityLabel={menuLabel} onPress={onMenu} style={{width:49,height:42,borderRadius:22,backgroundColor:dark?'#6B1D16':'#A90E02',flexDirection:'row',alignItems:'center',justifyContent:'center',gap:3,elevation:8,shadowColor:'#000',shadowOpacity:.15,shadowRadius:5,shadowOffset:{width:0,height:2}}}>{[5,7,10].map(n=><View key={n} style={{width:n,height:n,borderRadius:n/2,backgroundColor:'#FFFBD4'}}/>)}</Pressable>
  </View>
  {!hideStripe?<View testID="hub-standard-header-stripe" style={{height:20,backgroundColor:stripe}}/>:null}
 </>;
}
