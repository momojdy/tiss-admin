import {useEffect,useRef,useState} from 'react';
import {View} from 'react-native';
import {supabase} from '../../lib/supabase';
import type {WantissLocale} from '../../lib/locales';
import {hasServerPermission,session} from '../../state/access';
import {dataMode,useDb} from '../../state/db';
import {Card} from '../../ui/Card';
import {OutlineBtn,Row,StatusPill} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';

const SUBJECT='Wantiss chat message report';
const PAGE_SIZE=50;
type ReportStatus='open'|'in_progress'|'resolved'|'closed';
type ReportRow={id:string;ticket_code:string;message:string;status:ReportStatus;created_at:string};
type ReportPage={page:number;attempt:number;rows:ReportRow[];more:boolean;error:boolean};
type ReportCopy={locale:WantissLocale;translate:(text:string)=>string};

// The same owner-scoped support table that receives the authenticated customer/vendor report.
// This queue cannot modify message history, reporter identity, or any unrelated support request.
export function MessageReports({locale,translate:t}:ReportCopy){
 useDb();
 const owner=session.userId;
 if(!owner||dataMode!=='live'||!hasServerPermission('operations','view'))return null;
 return <StaffReportQueue key={owner} owner={owner} locale={locale} translate={t} canEdit={hasServerPermission('operations','edit')} />;
}

function StaffReportQueue({owner,locale,translate:t,canEdit}:ReportCopy & {owner:string;canEdit:boolean}){
 const [page,setPage]=useState(0),[attempt,retry]=useState(0),[result,setResult]=useState<ReportPage>();
 const [saving,setSaving]=useState(''),[writeError,setWriteError]=useState('');
 const request=useRef(0),lock=useRef(false),mounted=useRef(true);
 const isCurrentStaff=()=>mounted.current&&session.userId===owner&&dataMode==='live'&&hasServerPermission('operations','view');
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;request.current++;};},[]);
 useEffect(()=>{
  const token=++request.current;setWriteError('');
  void (async()=>{
   try{
    const {data,error}=await supabase.from('settings_support_requests').select('id,ticket_code,message,status,created_at').eq('subject',SUBJECT)
      .order('created_at',{ascending:false}).order('id',{ascending:false}).range(page*PAGE_SIZE,page*PAGE_SIZE+PAGE_SIZE);
    if(error||!Array.isArray(data))throw Error('Report read failed');
    if(request.current===token&&isCurrentStaff())setResult({page,attempt,rows:data.slice(0,PAGE_SIZE) as ReportRow[],more:data.length>PAGE_SIZE,error:false});
   }catch{if(request.current===token&&isCurrentStaff())setResult({page,attempt,rows:[],more:false,error:true});}
  })();
  return()=>{request.current++;};
 },[owner,page,attempt]);
 const update=async(row:ReportRow,status:ReportStatus)=>{
  if(lock.current||!isCurrentStaff()||!hasServerPermission('operations','edit'))return;
  lock.current=true;setSaving(row.id);setWriteError('');
  try{
   const {data,error}=await supabase.from('settings_support_requests').update({status}).eq('id',row.id).eq('subject',SUBJECT).eq('status',row.status).select('id,status').maybeSingle();
   if(error||data?.id!==row.id||data.status!==status)throw Error('Report update not confirmed');
   if(isCurrentStaff())retry(v=>v+1);
  }catch{if(isCurrentStaff())setWriteError(t('Could not confirm report status. Refresh and try again.'));}
  finally{lock.current=false;if(mounted.current)setSaving('');}
 };
 const current=result?.page===page&&result.attempt===attempt?result:undefined;
 return <View>
  <Row><OutlineBtn disabled={!!saving} onPress={()=>retry(v=>v+1)}>{t('Refresh')}</OutlineBtn></Row>
  {writeError?<Txt size={11}>{writeError}</Txt>:null}
  {!current?<Txt size={12} mut>{t('Loading message reports…')}</Txt>:current.error?<Card><Txt size={12}>{t('Message reports could not be loaded.')}</Txt><OutlineBtn onPress={()=>retry(v=>v+1)}>{t('Try again')}</OutlineBtn></Card>:<>
   {!current.rows.length?<Txt size={12} mut>{t('No message reports on this page.')}</Txt>:current.rows.map(row=>{
    const statusLabel=row.status.replaceAll('_',' ');
    return <Card key={row.id}>
    <Row wrap><Txt size={12}>{row.ticket_code}</Txt><StatusPill label={statusLabel} displayLabel={t(statusLabel)} /></Row>
    <Txt size={10} mut>{new Date(row.created_at).toLocaleString(locale)}</Txt>
    <Txt size={12} selectable>{row.message}</Txt>
    {canEdit?<Row wrap>{row.status==='open'?<OutlineBtn disabled={!!saving} onPress={()=>void update(row,'in_progress')}>{t('Mark in progress')}</OutlineBtn>:null}
      {row.status==='open'||row.status==='in_progress'?<OutlineBtn disabled={!!saving} onPress={()=>void update(row,'resolved')}>{t('Resolve')}</OutlineBtn>:<OutlineBtn disabled={!!saving} onPress={()=>void update(row,'open')}>{t('Reopen')}</OutlineBtn>}</Row>:null}
   </Card>;})}
   <Row><OutlineBtn disabled={!page||!!saving} onPress={()=>setPage(v=>Math.max(0,v-1))}>{t('Previous')}</OutlineBtn><Txt size={11} mut>{String(page+1)}</Txt><OutlineBtn disabled={!current.more||!!saving} onPress={()=>setPage(v=>v+1)}>{t('Next')}</OutlineBtn></Row>
  </>}
 </View>;
}
