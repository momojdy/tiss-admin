import React,{useEffect,useRef,useState} from 'react';
import {Alert,Platform,Pressable,Text,View} from 'react-native';
import * as Clipboard from 'expo-clipboard';
const MessageActionMenu=(_props:any)=>null;

const en=['Mark as read','Read','Reply','Copy','Recall','Message recalled','Dismiss message actions','Cancel','Original message unavailable','Copied','Recall this message?','Message actions','Sent','Could not update the conversation. Try again.'];
const translations:Record<string,string[]>={
 en,
 fr:['Marquer comme lu','Lu','Répondre','Copier','Retirer','Message retiré','Fermer les actions','Annuler','Message d’origine indisponible','Copié','Retirer ce message ?','Actions du message','Envoyé','Impossible de mettre à jour la discussion. Réessayez.'],
 ht:['Make kòm li','Li','Reponn','Kopye','Retire','Mesaj retire','Fèmen aksyon yo','Anile','Mesaj orijinal la pa disponib','Kopye','Retire mesaj sa a?','Aksyon pou mesaj la','Voye','Nou pa ka mete konvèsasyon an ajou. Eseye ankò.'],
 es:['Marcar como leído','Leído','Responder','Copiar','Retirar','Mensaje retirado','Cerrar acciones','Cancelar','Mensaje original no disponible','Copiado','¿Retirar este mensaje?','Acciones del mensaje','Enviado','No se pudo actualizar la conversación. Inténtalo de nuevo.'],
 zh:['标为已读','已读','回复','复制','撤回','消息已撤回','关闭消息操作','取消','原消息不可用','已复制','撤回这条消息？','消息操作','已发送','无法更新对话，请重试。']
};
export type ChatRow={id:string;body:string;mine:boolean;read_at?:string|null;recalled_at?:string|null;reply_to_id?:string|null;original?:boolean};
export type ChatAction=(action:'read'|'recall',ids:string[])=>Promise<void>;
type Theme={ink:string;muted:string;surface:string;accent:string};
export function useChatTools(thread:string|undefined,rows:ChatRow[],locale:string,dark:boolean,tone:Theme,disabled:boolean,action:ChatAction,changed:()=>void,canReply=true){
 const tr=translations[locale.split('-')[0]]??en;
 const [menu,setMenu]=useState<{id:string;x:number;y:number}|null>(null);
 const [reply,setReply]=useState(''),[hint,setHint]=useState(''),[working,setWorking]=useState(false);
 const lock=useRef(false),current=useRef(thread);
 useEffect(()=>{current.current=thread;setWorking(false);setMenu(null);setReply('');setHint('');return()=>{current.current=undefined;};},[thread]);
 useEffect(()=>{if(hint===tr[9]){const timer=setTimeout(()=>setHint(''),1800);return()=>clearTimeout(timer);}},[hint,tr]);
 const selected=rows.find(r=>r.id===menu?.id&&!r.recalled_at);
 const unread=rows.filter(r=>!r.mine&&!r.read_at&&!r.recalled_at).map(r=>r.id);
 const run=async(fn:()=>Promise<void>)=>{
  if(!thread||disabled||lock.current||current.current!==thread)return;
  lock.current=true;setWorking(true);setHint('');
  try{await fn();}catch{if(current.current===thread)setHint(tr[13]);}
  finally{lock.current=false;if(current.current)setWorking(false);}
 };
 const recall=(id:string)=>{
  const confirm=()=>void run(()=>action('recall',[id]));
  if(Platform.OS==='web'){if(globalThis.confirm(tr[10]))confirm();}
  else Alert.alert(tr[10],undefined,[{text:tr[7],style:'cancel'},{text:tr[4],style:'destructive',onPress:confirm}]);
 };
 const quote=(id?:string|null)=>{
  if(!id)return null;
  const row=rows.find(m=>m.id===id);
  return <Text numberOfLines={2} style={{borderLeftWidth:2,borderLeftColor:tone.accent,paddingLeft:8,fontSize:12,color:tone.muted,flexShrink:1}}>{!row?tr[8]:row.recalled_at?tr[5]:row.body}</Text>;
 };
 const choose=(id:string)=>{setReply(id);changed();};
 const visible=!disabled&&!working&&!!thread;
 return {
  reply,clear:()=>setReply(''),quote,
  body:(m:ChatRow)=>m.recalled_at?tr[5]:m.body,
  receipt:(m:ChatRow)=>m.mine&&!m.original&&!m.recalled_at?' · '+tr[m.read_at?1:12]:'',
  actions:(m:ChatRow)=>visible&&!m.recalled_at?{
   accessibilityRole:'button' as const,accessibilityHint:tr[11],delayLongPress:320,
   onLongPress:(e:{nativeEvent:{pageX:number;pageY:number}})=>setMenu({id:m.id,x:e.nativeEvent.pageX,y:e.nativeEvent.pageY}),
   accessibilityActions:[{name:'showActions',label:tr[11]}],
   onAccessibilityAction:()=>setMenu({id:m.id,x:175,y:320})
  }:{},
  tools:<>
   {visible&&menu&&selected?<MessageActionMenu tone={tone} dark={dark} anchor={menu} translate={(label:string)=>tr[en.indexOf(label)]??label}
    onClose={()=>setMenu(null)}
    onReply={selected.original||!canReply?undefined:()=>choose(selected.id)}
    onCopy={()=>void run(async()=>{if(!await Clipboard.setStringAsync(selected.body))throw Error();setHint(tr[9]);})}
    onRecall={selected.mine&&!selected.original?()=>recall(selected.id):undefined}/>:null}
   {hint?<Text accessibilityLiveRegion="polite" style={{fontSize:12,color:tone.accent,paddingHorizontal:16}}>{hint}</Text>:null}
   {unread.length&&!disabled?<Pressable testID="konsoliss-read" accessibilityRole="button" disabled={working} onPress={()=>void run(()=>action('read',unread.slice(0,300)))} style={{alignSelf:'center',justifyContent:'center',minHeight:40,paddingHorizontal:12}}>
    <Text style={{fontSize:12,color:tone.accent}}>{tr[0]} · {unread.length}</Text>
   </Pressable>:null}
   {reply?<View style={{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:16}}>{quote(reply)}<Pressable accessibilityRole="button" accessibilityLabel={tr[7]} hitSlop={8} style={{marginLeft:'auto',padding:8}} onPress={()=>choose('')}><Text style={{color:tone.accent,fontSize:19}}>×</Text></Pressable></View>:null}
  </>
 };
}
