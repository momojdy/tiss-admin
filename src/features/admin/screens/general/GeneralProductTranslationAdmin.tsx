import {categoryCopy,categoryName,reviewOptionLabel} from './categoryCopy';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,View} from 'react-native';
import {hasServerPermission,session} from '../../state/access';
import {useDb} from '../../state/db';
import {Card,Section} from '../../ui/Card';
import {OutlineBtn,Row,SearchInput} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {useForm,type FormValues} from '../../ui/FormSheet';
import {useToast} from '../../ui/Toast';
import {WANTISS_LANGUAGES,type WantissLocale} from '../../lib/locales';
import {useWantissLanguage} from '../../lib/wantissLanguage';
import {importerRpc} from './generalImportApi';
import {readGeneralGarmentTables,readVerifiedGarmentTables} from './generalSizeGuide';
const copy={"en":["Product translations","Product coverage","Category coverage","Search by product or shop","Refresh","Loading…","Could not load translations.","Previous","Next","Original description","Edit translation","Title","Description","Search phrases (one per line)","Reason for change","Save translation","Translation saved","Missing","Complete","No matching products"],"fr":["Traductions des produits","Couverture des produits","Couverture des catégories","Rechercher un produit ou une boutique","Actualiser","Chargement…","Impossible de charger les traductions.","Précédent","Suivant","Description originale","Modifier la traduction","Titre","Description","Expressions de recherche (une par ligne)","Motif de la modification","Enregistrer la traduction","Traduction enregistrée","Manquante","Complète","Aucun produit correspondant"],"ht":["Tradiksyon pwodwi yo","Kouvèti pwodwi yo","Kouvèti kategori yo","Chèche yon pwodwi oswa yon boutik","Rafrechi","N ap chaje…","Nou pa t ka chaje tradiksyon yo.","Anvan","Apre","Deskripsyon orijinal","Modifye tradiksyon","Tit","Deskripsyon","Fraz rechèch (youn pa liy)","Rezon pou chanjman an","Anrejistre tradiksyon","Tradiksyon anrejistre","Manke","Konplè","Pa gen pwodwi ki koresponn"],"es":["Traducciones de productos","Cobertura de productos","Cobertura de categorías","Buscar producto o tienda","Actualizar","Cargando…","No se pudieron cargar las traducciones.","Anterior","Siguiente","Descripción original","Editar traducción","Título","Descripción","Frases de búsqueda (una por línea)","Motivo del cambio","Guardar traducción","Traducción guardada","Falta","Completa","No hay productos coincidentes"],"zh-Hans":["商品翻译","商品翻译覆盖率","分类翻译覆盖率","按商品或店铺搜索","刷新","正在加载…","无法加载翻译。","上一页","下一页","原始描述","编辑翻译","标题","描述","搜索短语（每行一个）","修改原因","保存翻译","翻译已保存","缺失","完整","没有匹配的商品"]} as const;
const optionCopy={"en":["Variant display coverage","Source option values needing review","Affected SKUs"],"fr":["Couverture des libellés de variantes","Valeurs d’option source à vérifier","SKU concernés"],"ht":["Kouvèti etikèt varyant yo","Valè opsyon orijinal pou verifye","SKU ki konsène"],"es":["Cobertura de etiquetas de variantes","Valores de opción originales por revisar","SKU afectados"],"zh-Hans":["规格显示翻译覆盖率","待审核的原始选项值","受影响的 SKU"]} as const;
const sizeReviewCopy={
 en:['Verified-format garment measurement tables','No unambiguous garment measurement table in the canonical description. Review supplier evidence; do not infer measurements.','Canonical source size data (cm)','Size'],
 fr:['Tableaux de mesures au format reconnu','Aucun tableau de mesures non ambigu dans la description originale. Vérifiez les données du fournisseur ; ne déduisez pas les mesures.','Mesures de la source originale (cm)','Taille'],
 ht:['Tablo mezi rad nan fòma rekonèt','Pa gen tablo mezi rad ki klè nan deskripsyon orijinal la. Verifye dokiman founisè a; pa envante mezi.','Mezi sous orijinal la (cm)','Gwosè'],
 es:['Tablas de medidas en formato reconocido','No hay tabla de medidas inequívoca en la descripción original. Revisa la evidencia del proveedor; no deduzcas medidas.','Medidas de la fuente original (cm)','Talla'],
 'zh-Hans':['已识别格式的服装尺寸表','原始描述中没有明确的服装尺寸表。请核对供应商资料，不要推测尺寸。','原始资料尺寸（厘米）','尺码'],
} as const;
const photoReviewCopy={en:'Photos with reviewed localized labels',fr:'Photos avec libellés localisés vérifiés',ht:'Foto ak etikèt lokalize ki verifye',es:'Fotos con etiquetas localizadas verificadas','zh-Hans':'已审核本地化标签的照片'} as const;
const sourceEvidenceCopy={
 en:['Supplier-image evidence (main garment only)','Unit not specified'],
 fr:['Données des images du fournisseur (vêtement principal uniquement)','Unité non précisée'],
 ht:['Mezi nan imaj founisè a (rad prensipal sèlman)','Inite pa presize'],
 es:['Datos de imágenes del proveedor (solo prenda principal)','Unidad no especificada'],
 'zh-Hans':['供应商图片尺寸依据（仅主款）','未标明单位'],
} as const;
function SourceSizeReview({description,evidence,locale}:{description:string|null;evidence:unknown;locale:WantissLocale}){
 const rows=Array.isArray(evidence)?evidence:[];
 const labels=[...new Set<string>(rows.flatMap(t=>Array.isArray(t?.rows)?t.rows.filter((r:unknown):r is {size:string}=>!!r&&typeof r==='object'&&'size' in r&&typeof r.size==='string').map((r:{size:string})=>r.size):[]))];
 const verified=readVerifiedGarmentTables(rows,labels);
 const tables=verified.length?verified:readGeneralGarmentTables(description??''),w=sizeReviewCopy[locale],n=sourceEvidenceCopy[locale];
 return <View style={{gap:4}}><Txt weight={600}>{w[0]}: {tables.length}</Txt>{tables.length?tables.map((table,i)=><View key={i} style={{gap:3}}><Txt mut>{table.scope==='featured'?n[0]+' · '+(table.unit==='unlabelled'?n[1]:'cm'):w[2]} · {table.part}</Txt><Txt size={11}>{w[3]} · {table.columns.join(' / ')}</Txt>{table.rows.map(row=><Txt key={row.size} size={11}>{row.size}: {row.measurements.join(' / ')}</Txt>)}</View>):<Txt mut size={11}>{w[1]}</Txt>}</View>;
}
type Health={products:number;complete_products:number;translation_rows:number;required_rows:number;categories:number;complete_categories:number;option_values?:number;complete_option_values?:number;untranslated_options?:{dimension:string;source_value:string;sku_count:number}[]};
type Translation={title:string;description:string;search_terms:string[];origin:string;updated_at:string};
type Product={id:string;title:string;description:string|null;category:string;category_names?:Parameters<typeof categoryName>[1]|null;business_name:string;coverage:number;size_evidence?:unknown;localized_photo_count?:number;translations:Partial<Record<WantissLocale,Translation>>};
const PAGE=20,permission='importer.moderation.review';
const recoveryCopy={
 en:['This translation form is out of date. Reopen it from the current results.','Could not confirm this translation save. Check the refreshed product before trying again.'],
 fr:['Ce formulaire de traduction a expiré. Rouvrez-le depuis les résultats actuels.','Impossible de confirmer cet enregistrement. Vérifiez le produit actualisé avant de réessayer.'],
 ht:['Fòm tradiksyon sa a pa ajou. Louvri li ankò nan rezilta aktyèl yo.','Nou pa t ka konfime tradiksyon an te anrejistre. Tcheke pwodwi a apre li fin rafrechi anvan ou eseye ankò.'],
 es:['Este formulario de traducción está desactualizado. Vuelve a abrirlo desde los resultados actuales.','No se pudo confirmar el guardado. Revisa el producto actualizado antes de volver a intentarlo.'],
 'zh-Hans':['此翻译表单已过期。请从当前结果重新打开。','无法确认翻译已保存。请检查刷新后的商品再试。'],
} as const;
const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const localeCodes=new Set<string>(WANTISS_LANGUAGES.map(language=>language.code));

// PostgreSQL emits up to six fractional digits. Date.parse alone drops the last three.
function translationVersion(timestamp:string){
 const match=/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d:\d\d)$/.exec(timestamp);
 if(!match)return NaN;
 return Date.parse(match[1]+match[3])*1000+Number((match[2]??'').padEnd(6,'0'));
}
function validTranslation(input:unknown):input is Translation{
 const row=input as Translation|null;
 return !!row&&typeof row.title==='string'&&typeof row.description==='string'&&Array.isArray(row.search_terms)
  &&row.search_terms.every(term=>typeof term==='string')&&typeof row.origin==='string'
  &&typeof row.updated_at==='string'&&Number.isSafeInteger(translationVersion(row.updated_at));
}
function validProduct(input:unknown):input is Product{
 const row=input as Product|null;
 return !!row&&typeof row.id==='string'&&uuid.test(row.id)&&typeof row.title==='string'
  &&(row.description===null||typeof row.description==='string')&&typeof row.category==='string'
  &&typeof row.business_name==='string'&&Number.isInteger(row.coverage)&&row.coverage>=0&&row.coverage<=WANTISS_LANGUAGES.length
  &&!!row.translations&&typeof row.translations==='object'&&!Array.isArray(row.translations)
  &&Object.entries(row.translations).every(([code,entry])=>localeCodes.has(code)&&validTranslation(entry));
}
function validHealth(input:unknown):input is Health{
 const row=input as Health|null;
 if(!row||![row.products,row.complete_products,row.translation_rows,row.required_rows,row.categories,row.complete_categories]
  .every(value=>Number.isSafeInteger(value)&&value>=0))return false;
 return row.untranslated_options===undefined||(Array.isArray(row.untranslated_options)&&row.untranslated_options.every(option=>
  !!option&&typeof option.dimension==='string'&&typeof option.source_value==='string'&&Number.isSafeInteger(option.sku_count)));
}
export function GeneralProductTranslationAdmin(){
 useDb();
 const staff=session.userId;
 if(!staff||!hasServerPermission(permission,'view'))return null;
 return <StaffProductTranslations key={staff} staff={staff}/>;
}

function StaffProductTranslations({staff}:{staff:string}){
 const {locale}=useWantissLanguage(),w=copy[locale],ow=optionCopy[locale],recovery=recoveryCopy[locale];
 const manage=hasServerPermission(permission,'manage');
 const form=useForm(),toast=useToast();
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[page,setPage]=useState(0),[revision,setRevision]=useState(0),[selected,setSelected]=useState<string|null>(null);
 const target=useMemo(()=>({open,query,page,revision,manage}),[open,query,page,revision,manage]);
 const current=useRef<typeof target|null>(null);
 const writing=useRef(false);
 const [state,setState]=useState<{target:typeof target;health?:Health;rows?:Product[];error?:boolean}>();
 const snapshot=state?.target===target?state:undefined;
 useLayoutEffect(()=>{
  current.current=target;
  return()=>{current.current=null;};
 },[target]);
 useEffect(()=>{
  if(!target.open)return;
  const abort=new AbortController(),isCurrent=()=>!abort.signal.aborted&&current.current===target&&session.userId===staff&&hasServerPermission(permission,'view');
  const timer=setTimeout(()=>{void Promise.all([
   importerRpc<unknown>('wantiss_general_admin_translation_health',{},abort.signal),
   importerRpc<unknown>('wantiss_general_admin_translation_work',{p_offset:target.page*PAGE,p_limit:PAGE,p_query:target.query.trim()||null},abort.signal),
  ]).then(([health,rows])=>{
   if(!isCurrent())return;
   if(!validHealth(health)||!Array.isArray(rows)||rows.length>PAGE||!rows.every(validProduct)
    ||new Set(rows.map(row=>row.id)).size!==rows.length){setState({target,error:true});return;}
   setState({target,health,rows});
  }).catch(()=>{if(isCurrent())setState({target,error:true});});},target.query?250:0);
  return()=>{clearTimeout(timer);abort.abort();};
 },[staff,target]);
 function invalidate(){
  current.current=null;
  setSelected(null);
 }
 function refresh(){
  invalidate();
  setRevision(n=>n+1);
 }
 const edit=(row:Product,code:WantissLocale,label:string)=>{
  const canSave=()=>target.open&&current.current===target&&session.userId===staff&&hasServerPermission(permission,'manage');
  if(!canSave()||writing.current)return;
  const value=row.translations[code];
  form({title:w[10]+' · '+label,sub:row.translations[locale]?.title || row.title,fields:[
   {id:'title',label:w[11],type:'text',required:true,maxLength:500,value:value?.title??''},
   {id:'description',label:w[12],type:'textarea',required:!!row.description,maxLength:20000,value:value?.description??''},
   {id:'terms',label:w[13],type:'textarea',maxLength:2400,value:value?.search_terms.join('\n')??''},
   {id:'reason',label:w[14],type:'textarea',required:true,maxLength:500,value:''},
  ],buttons:[{label:w[15],key:'save',primary:true}],onSubmit:async(_,v:FormValues)=>{
   if(!canSave()||writing.current)return recovery[0];
   const args={
    p_product_id:row.id,p_source_title:row.title,p_source_description:row.description,p_locale:code,
    p_title:String(v.title??'').trim(),p_description:String(v.description??''),
    p_search_terms:String(v.terms??'').split('\n').map(term=>term.trim()).filter(Boolean),
    p_expected_updated_at:value?.updated_at??null,p_reason:String(v.reason??'').trim(),
   };
   writing.current=true;
   let result:unknown;
   try{
    result=await importerRpc('wantiss_general_admin_save_translation',args);
   }catch{
    // An interrupted response can arrive after a save. Refresh before another attempt.
   }finally{
    writing.current=false;
   }
   if(!canSave())return recovery[0];
   refresh();
   if(!validTranslation(result))return recovery[1];
   const receipt=result as Translation&{product_id?:string;locale?:string;source_title?:string;source_description?:string|null};
   if(receipt.product_id!==args.p_product_id||receipt.locale!==code||receipt.source_title!==args.p_source_title
    ||receipt.source_description!==args.p_source_description||receipt.title!==args.p_title||receipt.description!==args.p_description
    ||(value&&translationVersion(receipt.updated_at)<=translationVersion(value.updated_at))
    ||receipt.origin!=='manual'||receipt.search_terms.length!==args.p_search_terms.length
    ||!receipt.search_terms.every((term,index)=>term===args.p_search_terms[index]))return recovery[1];
   toast(w[16]);
  }});
 };
 return <Card>
  <Row><Txt weight={600}>{w[0]}</Txt><OutlineBtn onPress={()=>{invalidate();setOpen(x=>!x);}}>{open?'−':'+'}</OutlineBtn></Row>
  {open?<View style={{gap:8}}>
   <Row><SearchInput value={query} onChangeText={v=>{if(v!==query){invalidate();setQuery(v);setPage(0);}}} placeholder={w[3]}/><OutlineBtn onPress={refresh}>{w[4]}</OutlineBtn></Row>
   {!snapshot?<><ActivityIndicator/><Txt mut>{w[5]}</Txt></>:snapshot.error?<Txt>{w[6]}</Txt>:<>
    {snapshot.health?<View><Txt>{w[1]}: {snapshot.health.complete_products} / {snapshot.health.products} · {snapshot.health.translation_rows} / {snapshot.health.required_rows}</Txt><Txt>{w[2]}: {snapshot.health.complete_categories} / {snapshot.health.categories}</Txt>{snapshot.health.option_values!==undefined?<Txt>{ow[0]}: {snapshot.health.complete_option_values??0} / {snapshot.health.option_values}</Txt>:null}{snapshot.health.untranslated_options?.length?<View style={{gap:4}}><Txt weight={600}>{ow[1]}</Txt>{snapshot.health.untranslated_options.map(option=><Txt key={JSON.stringify([option.dimension,option.source_value])} mut>{reviewOptionLabel(locale,option.dimension)}: {option.source_value} · {ow[2]}: {option.sku_count}</Txt>)}</View>:null}</View>:null}
    {(snapshot.rows??[]).map(row=><Section key={row.id} title={row.translations[locale]?.title || row.title} right={<Txt mut>{row.coverage}/5</Txt>}>
      <Txt mut size={10}>{row.business_name} · {row.category_names ? categoryName(locale,row.category_names) : categoryCopy(locale,row.category)}</Txt>
      <OutlineBtn onPress={()=>setSelected(selected===row.id?null:row.id)}>{w[9]}</OutlineBtn>
      {selected===row.id?<View style={{gap:6}}><Txt size={11}>{row.title}{'\n'}{row.description}</Txt><SourceSizeReview description={row.description} evidence={row.size_evidence} locale={locale}/>{typeof row.localized_photo_count==='number'?<Txt size={11}>{photoReviewCopy[locale]}: {row.localized_photo_count}</Txt>:null}</View>:null}
      <Row wrap>{WANTISS_LANGUAGES.map(({code,label})=><OutlineBtn key={code} disabled={!manage} onPress={()=>edit(row,code,label)}>{label} · {row.translations[code]?w[18]:w[17]}</OutlineBtn>)}</Row>
    </Section>)}
    {!snapshot.rows?.length?<Txt mut>{w[19]}</Txt>:null}
    <Row>{page>0?<OutlineBtn onPress={()=>{invalidate();setPage(x=>x-1);}}>{w[7]}</OutlineBtn>:null}{snapshot.rows?.length===PAGE?<OutlineBtn onPress={()=>{invalidate();setPage(x=>x+1);}}>{w[8]}</OutlineBtn>:null}</Row>
   </>}
  </View>:null}
 </Card>;
}
