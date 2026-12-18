import React,{useEffect,useMemo,useState} from 'react';
import {ActivityIndicator} from 'react-native';
import {hasServerPermission,session} from '../../state/access';
import {Card,Section} from '../../ui/Card';
import {Btn,OutlineBtn,Row,SearchInput,StatusPill} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {useForm,type FieldSpec,type FormValues} from '../../ui/FormSheet';
import {useToast} from '../../ui/Toast';
import {importerRpc,integer} from './generalImportApi';

type Category={id:string;parent_id:string|null;name_en:string;name_fr:string|null;name_ht:string|null;sort_order:number;active:boolean;revision:number;is_leaf:boolean};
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
 const [snapshot,setSnapshot]=useState<{key:string;rows?:Category[];error?:string;loading:boolean}>({key:'',loading:true});
 useEffect(()=>{
  if(!allowed||!identity||!open)return;
  let live=true;const abort=new AbortController();setSnapshot(previous=>({key,rows:previous.key===key?previous.rows:undefined,loading:true}));
  importerRpc<Category[]>('wantiss_general_admin_categories',{},abort.signal).then(rows=>{if(live)setSnapshot({key,rows,loading:false});}).catch(e=>{if(live)setSnapshot({key,error:e instanceof Error?e.message:'Categories could not load.',loading:false});});
  return()=>{live=false;abort.abort();};
 },[allowed,identity,open,key]);
 const rows=snapshot.key===key?snapshot.rows:undefined;
 const tree=useMemo(()=>indexRows(rows??[]),[rows]);
 const current=parent?tree.byId.get(parent):undefined;
 const needle=query.trim().toLocaleLowerCase();
 const matches=useMemo(()=>needle?(rows??[]).filter(n=>[n.name_en,n.name_fr,n.name_ht,...tree.path(n.id).map(x=>x.name_en)].filter(Boolean).join(' ').toLocaleLowerCase().includes(needle)):tree.children.get(parent)??[],[rows,tree,needle,parent]);
 const actualPage=Math.min(page,Math.max(0,Math.ceil(matches.length/PAGE)-1));
 const refresh=()=>setRevision(v=>v+1);
 const browse=(id:string|null)=>{setParent(id);setQuery('');setPage(0);};
 const edit=(node:Category|null,parentId:string|null)=>{
  const fields:FieldSpec[]=[
   {id:'en',label:'English name',type:'text',required:true,maxLength:160,value:node?.name_en??''},
   {id:'fr',label:'French name (optional)',type:'text',maxLength:160,value:node?.name_fr??''},
   {id:'ht',label:'Haitian Creole name (optional)',type:'text',maxLength:160,value:node?.name_ht??''},
   {id:'sort',label:'Display order',type:'number',required:true,value:node?.sort_order??((tree.children.get(parentId)?.at(-1)?.sort_order??0)+1)},
   {id:'active',label:'Visible and selectable',type:'check',value:node?.active??true},
   reasonField,
  ];
  form({title:node?'Edit category':'Add category',sub:parentId?tree.path(parentId).map(n=>n.name_en).join(' › '):'Main department',fields,buttons:[{label:'Save category',key:'save',primary:true}],onSubmit:async(_,v:FormValues)=>{
   const reason=clean(v.reason);if(reason.length<3)throw Error('Enter an audit reason.');
   await importerRpc('wantiss_general_admin_save_category',{p_id:node?.id??null,p_parent_id:node?.parent_id??parentId,p_expected_revision:node?.revision??null,p_name_en:clean(v.en),p_name_fr:clean(v.fr)||null,p_name_ht:clean(v.ht)||null,p_sort_order:integer(v.sort,'Display order',0,100000),p_active:v.active===true,p_reason:reason});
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
   {rows?<><Txt mut>{matches.length} {needle?'matches':'categories'} · {rows.length} total</Txt>
    {!matches.length?<Txt mut>No categories.</Txt>:null}
    {matches.slice(actualPage*PAGE,(actualPage+1)*PAGE).map(node=><Section key={node.id} title={node.name_en} right={<StatusPill label={node.active?'Active':'Hidden'}/>}>
     {needle?<Txt mut size={11}>{tree.path(node.id).map(n=>n.name_en).join(' › ')}</Txt>:null}
     <Txt mut size={11}>{node.is_leaf?'Product type':(tree.children.get(node.id)?.length??0)+' subcategories'} · Order {node.sort_order}</Txt>
     <Row wrap>{!node.is_leaf?<OutlineBtn onPress={()=>browse(node.id)}>Subcategories</OutlineBtn>:null}{manage?<><OutlineBtn onPress={()=>edit(node,node.parent_id)}>Edit</OutlineBtn>{node.active?<OutlineBtn onPress={()=>edit(null,node.id)}>Add child</OutlineBtn>:null}</>:null}</Row>
    </Section>)}
    <Row>{actualPage>0?<OutlineBtn onPress={()=>setPage(actualPage-1)}>Previous</OutlineBtn>:null}{(actualPage+1)*PAGE<matches.length?<OutlineBtn onPress={()=>setPage(actualPage+1)}>Next</OutlineBtn>:null}</Row>
   </>:null}
  </>:null}
 </Card>;
}
