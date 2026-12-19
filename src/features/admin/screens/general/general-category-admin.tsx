import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,Image,View} from 'react-native';
import {hasServerPermission,session} from '../../state/access';
import {Card,Section} from '../../ui/Card';
import {Btn,OutlineBtn,Row,SearchInput,StatusPill} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {useForm,type FieldSpec,type FormValues} from '../../ui/FormSheet';
import {useToast} from '../../ui/Toast';
import {importerRpc,integer} from './generalImportApi';
import {prepareCategoryImage} from './general-category-image';

type Category={id:string;parent_id:string|null;name_en:string;name_fr:string|null;name_ht:string|null;name_es?:string|null;name_zh_hans?:string|null;sort_order:number;active:boolean;revision:number;is_leaf:boolean;thumbnail_revision:number|null;thumbnail_custom:boolean;published_count:number;draft_count:number};
type CategoryWork={id:string;title:string;status:string;category:string|null;missing:boolean;business_name:string};
type Health={unclassified_published:number;broad_published:number;unclassified_drafts:number;broad_drafts:number;direct_thumbnails:number};
type Art={id:string;revision:number;jpeg:string};
const normalized=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().trim();
const PAGE=40;
const permission='importer.moderation.review';
const reasonField:FieldSpec={id:'reason',label:'Audit reason',type:'textarea',required:true,maxLength:500};
function indexRows(rows:readonly Category[]){
 const byId=new Map(rows.map(r=>[r.id,r])),children=new Map<string|null,Category[]>();
 for(const row of rows){const siblings=children.get(row.parent_id)??[];siblings.push(row);children.set(row.parent_id,siblings);}
 for(const childrenRows of children.values())childrenRows.sort((a,b)=>a.sort_order-b.sort_order||a.id.localeCompare(b.id));
 const path=(id:string)=>{const p:Category[]=[];const seen=new Set<string>();let current=byId.get(id);while(current&&!seen.has(current.id)){p.unshift(current);seen.add(current.id);current=current.parent_id?byId.get(current.parent_id):undefined;}return p;};
 return{byId,children,path};
}
const clean=(v:unknown)=>String(v??'').trim();
export function GeneralCategoryAdmin(){
 const allowed=hasServerPermission(permission,'view'),manage=hasServerPermission(permission,'manage'),identity=session.userId??'';
 const form=useForm(),toast=useToast();
 const [open,setOpen]=useState(false),[revision,setRevision]=useState(0),[parent,setParent]=useState<string|null>(null),[query,setQuery]=useState(''),[page,setPage]=useState(0);
 const key=JSON.stringify([identity,revision]);
 const [snapshot,setSnapshot]=useState<{key:string;rows?:Category[];health?:Health;error?:string;loading:boolean}>({key:'',loading:true});
 useEffect(()=>{
  if(!allowed||!identity||!open)return;
  let live=true;const abort=new AbortController();setSnapshot(previous=>({key,rows:previous.key===key?previous.rows:undefined,loading:true}));
  Promise.all([importerRpc<Category[]>('wantiss_general_admin_categories',{},abort.signal),importerRpc<Health>('wantiss_general_admin_category_health',{},abort.signal)]).then(([rows,health])=>{if(live)setSnapshot({key,rows,health,loading:false});}).catch(e=>{if(live)setSnapshot({key,error:e instanceof Error?e.message:'Categories could not load.',loading:false});});
  return()=>{live=false;abort.abort();};
 },[allowed,identity,open,key]);
 const [workOpen,setWorkOpen]=useState(false),[workPage,setWorkPage]=useState(0);
 const workKey=JSON.stringify([identity,revision,workPage]);
 const [work,setWork]=useState<{key:string;rows?:CategoryWork[];error?:boolean}>({key:''});
 useEffect(()=>{
  if(!allowed||!identity||!open||!workOpen)return;
  let live=true;const abort=new AbortController();
  importerRpc<CategoryWork[]>('wantiss_general_admin_category_work',{p_offset:workPage*30,p_limit:30},abort.signal).then(rows=>{if(live)setWork({key:workKey,rows});}).catch(()=>{if(live)setWork({key:workKey,error:true});});
  return()=>{live=false;abort.abort();};
 },[allowed,identity,open,workOpen,workPage,workKey]);
 const rows=snapshot.key===key?snapshot.rows:undefined;
 const tree=useMemo(()=>indexRows(rows??[]),[rows]);
 const current=parent?tree.byId.get(parent):undefined;
 const needle=normalized(query);
 const matches=useMemo(()=>needle?(rows??[]).filter(n=>normalized([n.name_en,n.name_fr,n.name_ht,n.name_es,n.name_zh_hans,...tree.path(n.id).flatMap(x=>[x.name_en,x.name_fr,x.name_ht,x.name_es,x.name_zh_hans])].filter(Boolean).join(' ')).includes(needle)):tree.children.get(parent)??[],[rows,tree,needle,parent]);
 const actualPage=Math.min(page,Math.max(0,Math.ceil(matches.length/PAGE)-1));
 const visible=matches.slice(actualPage*PAGE,(actualPage+1)*PAGE);
 const artFor=(node:Category)=>node.thumbnail_revision!=null?node:undefined;
 const artRefs=Array.from(new Map(visible.flatMap(node=>{const art=artFor(node);return art?[[art.id,{id:art.id,revision:art.thumbnail_revision}] as const]:[];})).values());
 const artKey=JSON.stringify([identity,artRefs]);
 const [art,setArt]=useState<{key:string;items:Record<string,string>;error?:boolean}>({key:'',items:{}});
 const [artAttempt,setArtAttempt]=useState(0);
 useEffect(()=>{
  if(!open||!allowed||!identity)return;
  const refs=(JSON.parse(artKey)[1]) as {id:string;revision:number}[];
  if(!refs.length)return;
  let live=true;const abort=new AbortController();
  importerRpc<Art[]>('wantiss_general_category_thumbnails',{p_ids:refs.map(r=>r.id),p_admin:true},abort.signal).then(result=>{
   if(!live)return;
   const items:Record<string,string>={};
   for(const row of result)if(refs.some(ref=>ref.id===row.id&&ref.revision===row.revision)&&row.jpeg.startsWith('/9j/')&&row.jpeg.length<=87384)items[row.id]='data:image/jpeg;base64,'+row.jpeg;
   setArt({key:artKey,items});
  }).catch(()=>{if(live)setArt({key:artKey,items:{},error:true});});
  return()=>{live=false;abort.abort();};
 },[artKey,artAttempt,allowed,open,identity]);
 const uriFor=(node:Category)=>art.key===artKey?art.items[artFor(node)?.id??'']:undefined;
 const [selectedImage,setSelectedImage]=useState<{node:Category;jpeg:string;identity:string}|null>(null);
 const [imageBusy,setImageBusy]=useState(false),[imageError,setImageError]=useState(''),[editingImageId,setEditingImageId]=useState<string|null>(null);
 const picking=useRef(false);
 const chooseImage=async(node:Category,source:'photos'|'files')=>{
  if(!manage||picking.current)return;
  picking.current=true;setImageBusy(true);setImageError('');
  try{const jpeg=await prepareCategoryImage(source);if(jpeg)setSelectedImage({node,jpeg,identity});}
  catch(e){setImageError(e instanceof Error?e.message:'Could not read the image.');}
  finally{picking.current=false;setImageBusy(false);}
 };
 const refresh=()=>setRevision(v=>v+1);
 const saveImage=(node:Category,jpeg:string|null)=>{
  if(!manage)return;
  form({title:jpeg?'Save category thumbnail':'Restore default thumbnail',sub:tree.path(node.id).map(n=>n.name_en).join(' › '),fields:[reasonField],buttons:[{label:jpeg?'Save thumbnail':'Restore',key:'save',primary:true}],onSubmit:async(_,v:FormValues)=>{
   const reason=clean(v.reason);if(reason.length<3)throw Error('Enter an audit reason.');
   await importerRpc('wantiss_general_admin_save_category_thumbnail',{p_id:node.id,p_expected_revision:node.revision,p_jpeg_base64:jpeg,p_reason:reason});
   setSelectedImage(null);setEditingImageId(null);setImageError('');refresh();toast(jpeg?'Category thumbnail saved':'Default category thumbnail restored');
  }});
 };
 const browse=(id:string|null)=>{setParent(id);setQuery('');setPage(0);};
 const edit=(node:Category|null,parentId:string|null)=>{
  const fields:FieldSpec[]=[
   {id:'en',label:'English name',type:'text',required:true,maxLength:160,value:node?.name_en??''},
   {id:'fr',label:'French name (optional)',type:'text',maxLength:160,value:node?.name_fr??''},
   {id:'ht',label:'Haitian Creole name (optional)',type:'text',maxLength:160,value:node?.name_ht??''},
   {id:'es',label:'Spanish name (optional)',type:'text',maxLength:160,value:node?.name_es??''},
   {id:'zh',label:'Simplified Chinese name (optional)',type:'text',maxLength:160,value:node?.name_zh_hans??''},
   {id:'sort',label:'Display order',type:'number',required:true,value:node?.sort_order??((tree.children.get(parentId)?.at(-1)?.sort_order??0)+1)},
   {id:'active',label:'Visible and selectable',type:'check',value:node?.active??true},
   reasonField,
  ];
  form({title:node?'Edit category':'Add category',sub:parentId?tree.path(parentId).map(n=>n.name_en).join(' › '):'Main department',fields,buttons:[{label:'Save category',key:'save',primary:true}],onSubmit:async(_,v:FormValues)=>{
   const reason=clean(v.reason);if(reason.length<3)throw Error('Enter an audit reason.');
   await importerRpc('wantiss_general_admin_save_category_v2',{p_id:node?.id??null,p_parent_id:node?.parent_id??parentId,p_expected_revision:node?.revision??null,p_name_en:clean(v.en),p_name_fr:clean(v.fr)||null,p_name_ht:clean(v.ht)||null,p_name_es:clean(v.es)||null,p_name_zh_hans:clean(v.zh)||null,p_sort_order:integer(v.sort,'Display order',0,100000),p_active:v.active===true,p_reason:reason});
   refresh();toast('Category saved');
  }});
 };
 if(!allowed)return null;
 return <Card>
  <Row><Txt weight={600}>General categories</Txt><OutlineBtn onPress={()=>setOpen(v=>!v)}>{open?'Close':'Open'}</OutlineBtn></Row>
  {open?<>
   <Row wrap><OutlineBtn onPress={refresh}>Refresh</OutlineBtn>{manage?<Btn onPress={()=>edit(null,current?.id??null)}>{current?'Add child category':'Add department'}</Btn>:null}</Row>
   <Row><SearchInput value={query} onChangeText={v=>{setQuery(v);setPage(0);}} placeholder="Search categories"/></Row>
   {current?<Row wrap><OutlineBtn onPress={()=>browse(current.parent_id)}>Back</OutlineBtn><Txt weight={600}>{tree.path(current.id).map(n=>n.name_en).join(' › ')}</Txt></Row>:null}
   {snapshot.key!==key||snapshot.loading?<ActivityIndicator/>:snapshot.error?<Txt>{snapshot.error}</Txt>:null}
   {rows?<>{snapshot.health?<View style={{gap:4,paddingVertical:5}}><Txt mut>{snapshot.health.direct_thumbnails} categories with their own thumbnail · product types can use actual product photos</Txt><Txt mut>{snapshot.health.broad_published} published listings use broad legacy categories · {snapshot.health.unclassified_published} unclassified</Txt><Txt mut>{snapshot.health.broad_drafts} broad draft records · {snapshot.health.unclassified_drafts} unclassified. Reclassify through the merchant editor and existing review workflow.</Txt><Row><OutlineBtn onPress={()=>{setWorkOpen(v=>!v);setWorkPage(0);}}>{workOpen?'Close classification queue':'View classification queue'}</OutlineBtn></Row>{workOpen?<View style={{gap:6}}>{work.key!==workKey?<ActivityIndicator/>:work.error?<Txt>Could not load the queue. Refresh to retry.</Txt>:<>{(work.rows??[]).map(item=><View key={item.id} style={{paddingVertical:4}}><Txt weight={600}>{item.title||'Untitled product'}</Txt><Txt mut size={11}>{item.business_name} · {item.status} · {item.missing?'Unclassified':item.category||'Broad category'}</Txt></View>)}{!work.rows?.length?<Txt mut>No products on this page.</Txt>:null}<Row>{workPage>0?<OutlineBtn onPress={()=>setWorkPage(p=>p-1)}>Previous</OutlineBtn>:null}{work.rows?.length===30?<OutlineBtn onPress={()=>setWorkPage(p=>p+1)}>Next</OutlineBtn>:null}</Row></>}</View>:null}</View>:null}
    {art.key===artKey&&art.error?<OutlineBtn onPress={()=>setArtAttempt(n=>n+1)}>Retry images</OutlineBtn>:null}
    <Txt mut>{rows.filter(n=>n.name_fr&&n.name_ht&&n.name_es&&n.name_zh_hans).length} / {rows.length} categories have all five language names.</Txt>
    <Txt mut>{matches.length} {needle?'matches':'categories'} · {rows.length} total</Txt>
    {!matches.length?<Txt mut>No categories.</Txt>:null}
    {visible.map(node=><Section key={node.id} title={node.name_en} right={<StatusPill label={tree.path(node.id).every(n=>n.active)?'Active':'Hidden'}/>}>
     {needle?<Txt mut size={11}>{tree.path(node.id).map(n=>n.name_en).join(' › ')}</Txt>:null}
     <Row wrap>{uriFor(node)?<Image source={{uri:uriFor(node)}} resizeMode="cover" style={{width:62,height:62,borderRadius:6}}/>:null}<View style={{flex:1,gap:3}}><Txt mut size={11}>{node.is_leaf?'Product type':(tree.children.get(node.id)?.length??0)+' subcategories'} · Order {node.sort_order}</Txt><Txt mut size={11}>{node.published_count??0} directly assigned published · {node.draft_count??0} draft records</Txt><Txt mut size={11}>{node.thumbnail_custom?'Custom thumbnail':node.thumbnail_revision!=null?'Curated thumbnail':node.is_leaf?'Actual product photo when available':'Thumbnail missing'}</Txt></View></Row>
     <Row wrap>{!node.is_leaf?<OutlineBtn onPress={()=>browse(node.id)}>Subcategories</OutlineBtn>:null}{manage?<><OutlineBtn onPress={()=>edit(node,node.parent_id)}>Edit</OutlineBtn>{tree.path(node.id).every(n=>n.active)&&(!node.is_leaf||!(node.draft_count||node.published_count))?<OutlineBtn onPress={()=>edit(null,node.id)}>Add child</OutlineBtn>:null}</>:null}</Row>
     {manage?<OutlineBtn disabled={imageBusy} onPress={()=>{setEditingImageId(editingImageId===node.id?null:node.id);setSelectedImage(null);setImageError('');}}>{editingImageId===node.id?'Close thumbnail editor':'Edit thumbnail'}</OutlineBtn>:null}
     {manage&&editingImageId===node.id?<View style={{gap:7}}>
      {selectedImage?.identity===identity&&selectedImage.node.id===node.id?<><Image source={{uri:'data:image/jpeg;base64,'+selectedImage.jpeg}} style={{width:112,height:112,borderRadius:8}} resizeMode="cover"/><Row wrap><Btn disabled={imageBusy} onPress={()=>saveImage(selectedImage.node,selectedImage.jpeg)}>Save thumbnail</Btn><OutlineBtn onPress={()=>setSelectedImage(null)}>Discard preview</OutlineBtn></Row></>:null}
      {imageError?<Txt>{imageError}</Txt>:null}
      <Row wrap><OutlineBtn disabled={imageBusy} onPress={()=>void chooseImage(node,'photos')}>{imageBusy?'Preparing…':'Choose from Photos'}</OutlineBtn><OutlineBtn disabled={imageBusy} onPress={()=>void chooseImage(node,'files')}>Choose from Files</OutlineBtn>{node.thumbnail_custom?<OutlineBtn disabled={imageBusy} onPress={()=>saveImage(node,null)}>Restore default</OutlineBtn>:null}</Row>
     </View>:null}
    </Section>)}
    <Row>{actualPage>0?<OutlineBtn onPress={()=>setPage(actualPage-1)}>Previous</OutlineBtn>:null}{(actualPage+1)*PAGE<matches.length?<OutlineBtn onPress={()=>setPage(actualPage+1)}>Next</OutlineBtn>:null}</Row>
   </>:null}
  </>:null}
 </Card>;
}
