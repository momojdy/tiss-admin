import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Image,Platform,View} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {ImageManipulator,SaveFormat} from 'expo-image-manipulator';
import {supabase} from '../../lib/supabase';
import {session} from '../../state/access';
import {Card} from '../../ui/Card';
import {OutlineBtn,Pill} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {warehouseJpegBytes} from './warehouseImageBytes';
const BUCKET='konsoliss-warehouse-evidence';
const KINDS=[['receipt','Receipt'],['verification','Verification'],['repack_before','Before repacking'],['repack_after','After repacking'],['handover','Return handover']] as const;
type Kind=typeof KINDS[number][0];
type Photo={id:string;kind:Kind;path:string;state:'pending'|'ready'|'discarding';published_at:string|null};
type Service={kind:string;status:string};
export function KonsolissWarehouseEvidence(props:{piece:{id:string;received_at:string|null;warehouse_returned_at:string|null;verification_status:string|null;repack_status:string|null;return_status:string|null;services?:Service[];photo_count?:number};onChanged:()=>void}){
 const [open,setOpen]=useState(false);
 return <View style={{gap:5}}><OutlineBtn onPress={()=>setOpen(v=>!v)}>{open?'Hide package photos':'Package photos'+(props.piece.photo_count?' · '+props.piece.photo_count:' (optional)')}</OutlineBtn>{open?<WarehouseEvidencePanel {...props}/>:null}</View>;
}
function WarehouseEvidencePanel({piece,onChanged}:{piece:{id:string;received_at:string|null;warehouse_returned_at:string|null;verification_status:string|null;repack_status:string|null;return_status:string|null;services?:Service[];photo_count?:number};onChanged:()=>void}){
 const staff=session.userId;
 const active=useRef(true),lock=useRef(false);
 const [photos,setPhotos]=useState<Photo[]>([]),[urls,setUrls]=useState<Record<string,string>>({}),[kind,setKind]=useState<Kind>('receipt'),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const stillCurrent=()=>active.current&&session.userId===staff&&session.role==='super_admin'&&session.status==='active';
 const reload=async()=>{try{
  const {data,error:e}=await supabase.rpc('konsoliss_warehouse_photos',{p_piece:piece.id,p_admin:true});if(e)throw e;if(!stillCurrent())return;
  const rows=data as Photo[]||[];setPhotos(rows);const paths=rows.filter(p=>p.state==='ready').map(p=>p.path);let next:Record<string,string>={};
  if(paths.length){const signed=await supabase.storage.from(BUCKET).createSignedUrls(paths,300);if(signed.error)throw signed.error;for(const p of signed.data||[])if(p.path&&p.signedUrl)next[p.path]=p.signedUrl;}
  if(stillCurrent()){setUrls(next);setError('');}
 }catch{if(stillCurrent())setError('Photo evidence could not be loaded. Refresh to retry.')}finally{if(stillCurrent())setLoading(false)}};
 useEffect(()=>{active.current=true;setPhotos([]);setUrls({});setLoading(true);void reload();const timer=setInterval(()=>void reload(),240000);return()=>{active.current=false;clearInterval(timer)}},[piece.id,staff,piece.photo_count]);
 const permitted=(k:Kind)=>!!piece.received_at&&(k==='receipt'?!piece.warehouse_returned_at:k==='verification'?piece.verification_status==='completed'||piece.services?.some(s=>s.kind==='verify'&&s.status==='paid'):k==='repack_before'?piece.services?.some(s=>s.kind==='repack'&&s.status==='paid'):k==='repack_after'?piece.repack_status==='completed'||piece.services?.some(s=>s.kind==='repack'&&s.status==='paid'):['paid','released'].includes(piece.return_status||''));
 const invoke=async(fn:()=>Promise<void>)=>{if(lock.current||!stillCurrent())return;lock.current=true;setBusy(true);setError('');try{await fn();if(stillCurrent()){await reload();onChanged();}}catch(e){if(stillCurrent()){await reload().catch(()=>{});if(stillCurrent())setError(String((e as {message?:string})?.message||'Upload could not be completed.'));}}finally{lock.current=false;if(stillCurrent())setBusy(false)}};
 const pick=async(camera:boolean)=>invoke(async()=>{
  if(!permitted(kind))throw Error('This evidence stage is not available.');
  if(camera&&Platform.OS!=='web'){const permission=await ImagePicker.requestCameraPermissionsAsync();if(!permission.granted)throw Error('Camera permission is required.');}
  const options:ImagePicker.ImagePickerOptions={mediaTypes:['images'],quality:1,exif:false,allowsEditing:false};
  const result=camera?await ImagePicker.launchCameraAsync(options):await ImagePicker.launchImageLibraryAsync(options);
  if(result.canceled||!stillCurrent())return;
  const asset=result.assets[0];const context=ImageManipulator.manipulate(asset.uri);
  if(Math.max(asset.width,asset.height)>1600)context.resize(asset.width>=asset.height?{width:1600}:{height:1600});
  const original=await context.renderAsync();const saved=await original.saveAsync({format:SaveFormat.JPEG,compress:.82,base64:true});
  const bytes=warehouseJpegBytes(saved.base64||'');
  if(!stillCurrent())return;
  const prep=await supabase.rpc('konsoliss_warehouse_prepare_photo',{p_piece:piece.id,p_kind:kind});
  if(prep.error||!prep.data)throw prep.error||Error('Photo preparation failed');
  const ph=prep.data as {id:string;path:string};if(!stillCurrent())return;
  const uploaded=await supabase.storage.from(BUCKET).upload(ph.path,bytes,{contentType:'image/jpeg',upsert:false,cacheControl:'0'});
  if(uploaded.error)throw uploaded.error;if(!stillCurrent())return;
  const published=await supabase.rpc('konsoliss_warehouse_publish_photo',{p_photo:ph.id});if(published.error)throw published.error;
 });
 const publish=(ph:Photo)=>invoke(async()=>{const r=await supabase.rpc('konsoliss_warehouse_publish_photo',{p_photo:ph.id});if(r.error)throw r.error});
 const discard=(ph:Photo)=>invoke(async()=>{
  const begin=await supabase.rpc('konsoliss_warehouse_begin_discard_photo',{p_photo:ph.id});if(begin.error)throw begin.error;
  const remove=await supabase.storage.from(BUCKET).remove([ph.path]);if(remove.error)throw remove.error;
  const end=await supabase.rpc('konsoliss_warehouse_discard_photo',{p_photo:ph.id});if(end.error)throw end.error;
 });
 return <Card><Txt size={12}>Private package photos</Txt><Txt size={10} mut>Upload real package evidence only. Avoid unrelated people, documents or labels with unnecessary personal information. Published photos are visible only to the package owner and authorized staff.</Txt>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}>{KINDS.filter(([key])=>permitted(key)).map(([key,label])=><Pill key={key} on={key===kind} onPress={()=>setKind(key)}>{label}</Pill>)}</View>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}><OutlineBtn disabled={busy||!permitted(kind)||photos.length>=24} onPress={()=>void pick(false)}>Choose photo</OutlineBtn><OutlineBtn disabled={busy||!permitted(kind)||photos.length>=24} onPress={()=>void pick(true)}>Take photo</OutlineBtn><OutlineBtn disabled={busy} onPress={()=>void reload()}>Refresh photos</OutlineBtn></View>
  {busy||loading?<ActivityIndicator color="#A90E02"/>:null}{error?<Txt size={11} color="#A90E02">{error}</Txt>:null}
  {photos.length===0&&!loading?<Txt size={11} mut>No warehouse photos yet.</Txt>:null}
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>
   {photos.map(ph=><View key={ph.id} style={{width:142,gap:4}}>
    {ph.state==='ready'&&urls[ph.path]?<Image source={{uri:urls[ph.path],cache:'reload'}} style={{width:142,height:110,borderRadius:7,backgroundColor:'#F4EED8'}} resizeMode="cover"/>:null}
    <Txt size={10} mut>{KINDS.find(k=>k[0]===ph.kind)?.[1]||ph.kind} · {ph.state}</Txt>
    {ph.state==='pending'?<OutlineBtn disabled={busy} onPress={()=>void publish(ph)}>Retry publish</OutlineBtn>:null}
    {ph.state!=='ready'?<OutlineBtn disabled={busy} onPress={()=>void discard(ph)}>Discard unfinished upload</OutlineBtn>:null}
   </View>)}
  </View>
 </Card>;
}
