import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Modal,Pressable,ScrollView,View,Text} from 'react-native';
import {walletBalanceCents} from './konsolissNumbers';
import {disabledWarehouseApi as warehouseApi} from './warehouseFixtureAdapter';
const CheckoutPaymentAccount=(_props:any)=>null;
import {CheckoutFlow,CheckoutWalletRecovery,walletShortfallCents} from './CheckoutFlow';
export type WarehouseCharge={kind:'return'|'service'|'storage';title:string;pieceId:string;reference:string;cents:number;rpc:string;args:Record<string,unknown>};
type Palette={bg:string;tx:string;mu:string;ac:string;inp:string;bd:string;tint:string};
type Props={locale?:string;charge:WarehouseCharge;owner:string|null;illustrative:boolean;t:Palette;onBack:()=>void;onPaid:()=>void;settle:()=>Promise<string|null>;tx:(key:string,fallback:string)=>string};
export default function WarehouseChargeCheckout({locale='en',charge,owner,illustrative,t,onBack,onPaid,settle,tx}:Props){
 const [stage,setStage]=useState(0),[balance,setBalance]=useState<number|null>(illustrative?10000:null),[loading,setLoading]=useState(!illustrative),[walletAccess,setWalletAccess]=useState(illustrative?'active':'unknown'),[error,setError]=useState(''),[paying,setPaying]=useState(false),[account,setAccount]=useState(false),[receipt,setReceipt]=useState<string|null>(null);
 const guard=useRef(0),lock=useRef(false),alive=useRef(true);
 const l=(k:string,f:string)=>tx('warehouse.checkout.'+k,f),cash=(c:number)=>'USD '+(c/100).toLocaleString(locale,{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:false});
 const refresh=useCallback(async()=>{const seq=++guard.current;const current=()=>alive.current&&guard.current===seq;setLoading(true);setError('');setWalletAccess('unknown');
  if(illustrative){setBalance(10000);setWalletAccess('active');setLoading(false);return;}
  try{const before=await warehouseApi.auth.getUser();if(!owner||before.error||before.data.user?.id!==owner)throw Error('Account changed');
   const [{data,error:e},access]=await Promise.all([warehouseApi.from('wallets').select('balance').eq('user_id',owner).maybeSingle(),warehouseApi.rpc('get_my_wallet_access_status')]);
   const after=await warehouseApi.auth.getUser();if(!current())return;if(after.error||after.data.user?.id!==owner||e||access.error||!['active','blocked','under_review'].includes(access.data))throw Error('Wallet unavailable');setWalletAccess(access.data);
   const n=walletBalanceCents(data?.balance);if(data?.balance!=null&&n===null)throw Error('Wallet unavailable');setBalance(n);
  }catch{if(current()){setBalance(null);setWalletAccess('unknown');setError('walletLoadFailed')}}finally{if(current())setLoading(false)}
 },[owner,illustrative]);
 useEffect(()=>{alive.current=true;setAccount(false);setStage(0);setReceipt('');void refresh();return()=>{alive.current=false;guard.current++}},[refresh]);
 const due=walletShortfallCents(charge.cents,balance),ready=!loading&&walletAccess==='active'&&due===0&&charge.cents>0;
 const submit=async()=>{if(!illustrative||lock.current||!ready||stage!==1)return;lock.current=true;setPaying(true);setError('');
  try{const id=await settle();if(alive.current&&id){setReceipt(id);setStage(2);}}
  catch{if(alive.current)setError(l('unavailable','Wallet unavailable'));}
  finally{lock.current=false;if(alive.current)setPaying(false)}};
 const txt=(s:string,size=13,color=t.tx,medium=false)=><Text style={{fontSize:size,color,fontWeight:medium?'500':'400',lineHeight:size*1.5}}>{s}</Text>;
 const btn=(s:string,fn:()=>void,primary=false,disabled=false)=><Pressable accessibilityRole="button" disabled={paying||disabled} onPress={fn} style={{padding:13,borderRadius:8,backgroundColor:primary?t.ac:t.tint,opacity:disabled?.45:1,alignItems:'center'}}>{txt(s,13,primary?t.bg:t.tx,true)}</Pressable>;
 const row=(a:string,b:string)=><View style={{flexDirection:'row',justifyContent:'space-between',gap:12}}><View style={{flex:1}}>{txt(a,12,t.mu)}</View>{txt(b)}</View>;
 return <View style={{flex:1,backgroundColor:t.bg}}><ScrollView contentContainerStyle={{padding:16,gap:12}}>
 <CheckoutFlow steps={[l('payment','Payment'),l('review','Review'),l('receipt','Receipt')]} active={stage} accent={t.ac} track={t.bd} foreground={t.tx} body={<View style={{gap:12}}>
 {illustrative?txt(l('practice','Practice transaction · no funds moved'),11,t.mu):null}
 <View style={{borderWidth:.5,borderColor:t.bd,borderRadius:9,padding:13,gap:8}}>{txt(charge.title,16,t.tx,true)}{row(l('package','Package'),charge.reference)}{row(l('total','Total'),cash(charge.cents))}</View>
 {stage<2?<><View style={{borderWidth:1,borderColor:t.ac,backgroundColor:t.tint,borderRadius:9,padding:13,gap:6}}>{txt(l('wallet','Wantiss Wallet'),14,t.tx,true)}{loading?<ActivityIndicator color={t.ac}/>:txt(balance===null?l('balance','Balance')+' · —':l('balance','Balance')+' · '+cash(balance),12,t.mu)}</View>
 <CheckoutWalletRecovery show={!loading&&error!=='walletLoadFailed'&&(walletAccess!=='active'||due===null||due>0)} title={walletAccess!=='active'?l('accessRestricted','Wallet unavailable'):due===null?l('unavailable','Wallet unavailable'):l('insufficient','Insufficient wallet balance')} detail={walletAccess!=='active'?l('accessHint','Check your Wallet account before paying.'):due===null?l('walletHint','Open Wallet to manage your account.'):l('add','Add at least')+' '+cash(due)} action={l('open','Open Wallet')} onOpen={()=>{if(!illustrative&&owner)setAccount(true)}} renderTitle={s=>txt(s,13,t.ac,true)} renderDetail={s=>txt(s,12,t.mu)} renderAction={(s,fn)=>illustrative?null:btn(s,fn)}/>
 {error?txt(error==='walletLoadFailed'?l('loadFailed','Wallet unavailable. Try again.'):error,12,t.ac):null}{btn(l('refresh','Refresh balance'),()=>void refresh())}
 {stage===0?btn(l('continue','Continue'),()=>setStage(1),true,!ready):!illustrative?txt(tx('konso.collectionClosed','Payment is unavailable.'),13,t.mu):btn(l('pay','Pay')+' · '+cash(charge.cents),()=>void submit(),true,!ready)}
 {btn(l('back','Back'),()=>stage===1?setStage(0):onBack())}</>:<>{txt(illustrative?l('donePractice','Payment steps completed'):l('paid','Payment received'),18,t.tx,true)}{receipt&&!illustrative?row(l('reference','Transaction reference'),receipt):null}{btn(l('details','Back to package'),onPaid,true)}</>}
 </View>}/>
 </ScrollView>{account&&owner&&!illustrative?<Modal visible presentationStyle="fullScreen" animationType="slide" onRequestClose={()=>{setAccount(false);void refresh()}}><CheckoutPaymentAccount initialPage="wallet" owner={owner} t={t} tx={tx} onBack={()=>{setAccount(false);void refresh()}}/></Modal>:null}</View>;
}
