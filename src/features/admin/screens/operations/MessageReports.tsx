import {useEffect,useRef,useState} from 'react';
import {View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {hasServerPermission,session} from '../../state/access';
import {dataMode,useDb} from '../../state/db';
import {Card} from '../../ui/Card';
import {OutlineBtn,Row,StatusPill} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';

const SUBJECT='Wantiss chat message report';
const PAGE_SIZE=50;
type ReportStatus='open'|'in_progress'|'resolved'|'closed';
type ReportRow={id:string;ticket_code:string;message:string;status:ReportStatus;created_at:string};
type ReportPage={owner:string;page:number;rows:ReportRow[];more:boolean;error:boolean};

// The same owner-scoped support table that receives the authenticated customer/vendor report.
// This queue cannot modify message history, reporter identity, or any unrelated support request.
export function MessageReports({translate:t}:{translate:(text:string)=>string}){
 useDb();
 const owner=session.userId??'',canRead=dataMode==='live'&&hasServerPermission('operations','view'),canEdit=canRead&&hasServerPermission('operations','edit');
 const [page,setPage]=useState(0),[attempt,retry]=useState(0),[result,setResult]=useState<ReportPage>();
 const [saving,setSaving]=useState(''),[writeError,setWriteError]=useState('');
 const request=useRef(0),lock=useRef(false),mounted=useRef(true);
 const scope=useRef({owner,canRead,canEdit,page});scope.current={owner,canRead,canEdit,page};
 const live=(id:string)=>mounted.current&&scope.current.owner===id&&session.userId===id&&scope.current.canRead&&hasServerPermission('operations','view');
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;request.current++;};},[]);
 useEffect(()=>{
  const token=++request.current;setResult(undefined);setWriteError('');
  if(!owner||!canRead)return;
  void (async()=>{
   try{
    const {data,error}=await supabase.from('settings_support_requests').select('id,ticket_code,message,status,created_at').eq('subject',SUBJECT)
      .order('created_at',{ascending:false}).order('id',{ascending:false}).range(page*PAGE_SIZE,page*PAGE_SIZE+PAGE_SIZE);
    if(error||!Array.isArray(data))throw Error('Report read failed');
    if(request.current===token&&live(owner))setResult({owner,page,rows:data.slice(0,PAGE_SIZE) as ReportRow[],more:data.length>PAGE_SIZE,error:false});
   }catch{if(request.current===token&&live(owner))setResult({owner,page,rows:[],more:false,error:true});}
  })();
  return()=>{request.current++;};
 },[owner,canRead,page,attempt]);
 const update=async(row:ReportRow,status:ReportStatus)=>{
  if(lock.current||!live(owner)||!scope.current.canEdit||!hasServerPermission('operations','edit'))return;
  lock.current=true;setSaving(row.id);setWriteError('');
  try{
   const {data,error}=await supabase.from('settings_support_requests').update({status}).eq('id',row.id).eq('subject',SUBJECT).eq('status',row.status).select('id,status').maybeSingle();
   if(error||data?.id!==row.id||data.status!==status)throw Error('Report update not confirmed');
   if(live(owner))retry(v=>v+1);
  }catch{if(live(owner))setWriteError(t('Could not confirm report status. Refresh and try again.'));}
  finally{lock.current=false;if(mounted.current)setSaving('');}
 };
 if(!canRead)return null;
 const current=result?.owner===owner&&result.page===page?result:undefined;
 return <View>
  <Row><OutlineBtn disabled={!!saving} onPress={()=>retry(v=>v+1)}>{t('Refresh')}</OutlineBtn></Row>
  {writeError?<Txt size={11}>{writeError}</Txt>:null}
  {!current?<Txt size={12} mut>{t('Loading message reports…')}</Txt>:current.error?<Card><Txt size={12}>{t('Message reports could not be loaded.')}</Txt><OutlineBtn onPress={()=>retry(v=>v+1)}>{t('Try again')}</OutlineBtn></Card>:<>
   {!current.rows.length?<Txt size={12} mut>{t('No message reports on this page.')}</Txt>:current.rows.map(row=><Card key={row.id}>
    <Row wrap><Txt size={12}>{row.ticket_code}</Txt><StatusPill label={row.status.replace(/_/g,' ')} /></Row>
    <Txt size={10} mut>{new Date(row.created_at).toLocaleString()}</Txt>
    <Txt size={12} selectable>{row.message}</Txt>
    {canEdit?<Row wrap>{row.status==='open'?<OutlineBtn disabled={!!saving} onPress={()=>void update(row,'in_progress')}>{t('Mark in progress')}</OutlineBtn>:null}
      {row.status==='open'||row.status==='in_progress'?<OutlineBtn disabled={!!saving} onPress={()=>void update(row,'resolved')}>{t('Resolve')}</OutlineBtn>:<OutlineBtn disabled={!!saving} onPress={()=>void update(row,'open')}>{t('Reopen')}</OutlineBtn>}</Row>:null}
   </Card>)}
   <Row><OutlineBtn disabled={!page||!!saving} onPress={()=>setPage(v=>Math.max(0,v-1))}>{t('Previous')}</OutlineBtn><Txt size={11} mut>{String(page+1)}</Txt><OutlineBtn disabled={!current.more||!!saving} onPress={()=>setPage(v=>v+1)}>{t('Next')}</OutlineBtn></Row>
  </>}
 </View>;
}
