import type {SupabaseClient} from '@supabase/supabase-js';

export type ChatKind='support'|'sourcing';
const pageSize=100;
const target=(kind:ChatKind)=>kind==='support'
 ? {table:'konsoliss_hub_support_messages',column:'ticket_id'}
 : {table:'konsoliss_sourcing_messages',column:'request_id'};

// Refetch the visible window on invalidation. This also redacts older quoted messages
// when a recall lands on another device. Never keep a separate cache of quoted text.
export async function chatHistory(client:SupabaseClient,kind:ChatKind,id:string,fields:string,pages=1){
 const {table,column}=target(kind);
 return recordWindow(()=>client.from(table).select(fields).eq(column,id),pages);
}

// Rebuild the requested window on refresh so deletions and permission changes
// do not leave previously accessible rows in the visible list.
export async function recordWindow(build:()=>any,pages=1,date:'created_at'|'updated_at'|'published_at'='created_at'){
 const rows:Record<string,any>[]=[];
 for(let i=0;i<pages;i++){
  const last=rows.at(-1);
  let query=build()
   .order(date,{ascending:false}).order('id',{ascending:false});
  if(last){
   if(!/^[0-9a-f-]{36}$/i.test(last.id)||!/^[0-9T:.+Z-]+$/.test(last[date]))throw Error('Invalid cursor');
   query=query.or(date+'.lt.'+last[date]+',and('+date+'.eq.'+last[date]+',id.lt.'+last.id+')');
  }
  const {data,error}=await query.limit(pageSize+1);
  if(error||!data)return {data:null,error:error||Error('Messages unavailable'),more:false};
  rows.push(...data.slice(0,pageSize));
  if(data.length<=pageSize)return {data:rows,error:null,more:false};
 }
 return {data:rows,error:null,more:true};
}

let sequence=0;
export function watchChat(client:SupabaseClient,kind:ChatKind,id:string,refresh:()=>void){
 const {table,column}=target(kind);
 let live=true,timer:ReturnType<typeof setTimeout>|undefined;
 const invalidate=()=>{
  if(!live)return;
  clearTimeout(timer);
  timer=setTimeout(()=>{if(live)refresh()},200);
 };
 const filter=column+'=eq.'+id;
 const channel=client.channel('konsoliss:'+kind+':'+id+':'+(++sequence))
  .on('postgres_changes',{event:'INSERT',schema:'public',table,filter},invalidate)
  .on('postgres_changes',{event:'UPDATE',schema:'public',table,filter},invalidate)
  .subscribe(status=>{if(status==='SUBSCRIBED')invalidate()});
 return ()=>{live=false;clearTimeout(timer);void client.removeChannel(channel)};
}
