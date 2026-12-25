import {categoryCopy,categoryName,reviewOptionLabel} from './categoryCopy';
import {useEffect,useState} from 'react';
import {ActivityIndicator,View} from 'react-native';
import {hasServerPermission,session} from '../../state/access';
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
export function GeneralProductTranslationAdmin(){
 const {locale}=useWantissLanguage(),w=copy[locale],ow=optionCopy[locale],identity=session.userId??'',allowed=hasServerPermission(permission,'view'),manage=hasServerPermission(permission,'manage');
 const form=useForm(),toast=useToast();
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[page,setPage]=useState(0),[revision,setRevision]=useState(0),[selected,setSelected]=useState<string|null>(null);
 const key=JSON.stringify([identity,query,page,revision]);
 const [state,setState]=useState<{key:string;health?:Health;rows?:Product[];error?:boolean}>({key:''});
 useEffect(()=>{
  if(!open||!allowed||!identity)return;
  let alive=true;const abort=new AbortController();
  const timer=setTimeout(()=>{void Promise.all([
   importerRpc<Health>('wantiss_general_admin_translation_health',{},abort.signal),
   importerRpc<Product[]>('wantiss_general_admin_translation_work',{p_offset:page*PAGE,p_limit:PAGE,p_query:query.trim()||null},abort.signal),
  ]).then(([health,rows])=>{if(alive)setState({key,health,rows});}).catch(()=>{if(alive)setState({key,error:true});});},query?250:0);
  return()=>{alive=false;clearTimeout(timer);abort.abort();};
 },[open,allowed,identity,key,page,query]);
 const edit=(row:Product,code:WantissLocale,label:string)=>{
  if(!manage)return;const value=row.translations[code];
  form({title:w[10]+' · '+label,sub:row.translations[locale]?.title || row.title,fields:[
   {id:'title',label:w[11],type:'text',required:true,maxLength:500,value:value?.title??''},
   {id:'description',label:w[12],type:'textarea',required:!!row.description,maxLength:20000,value:value?.description??''},
   {id:'terms',label:w[13],type:'textarea',maxLength:2400,value:value?.search_terms.join('\n')??''},
   {id:'reason',label:w[14],type:'textarea',required:true,maxLength:500,value:''},
  ],buttons:[{label:w[15],key:'save',primary:true}],onSubmit:async(_,v:FormValues)=>{
   await importerRpc('wantiss_general_admin_save_translation',{p_product_id:row.id,p_source_title:row.title,p_source_description:row.description,p_locale:code,p_title:String(v.title??'').trim(),p_description:String(v.description??''),p_search_terms:String(v.terms??'').split('\n').map(s=>s.trim()).filter(Boolean),p_expected_updated_at:value?.updated_at??null,p_reason:String(v.reason??'').trim()});
   setRevision(n=>n+1);toast(w[16]);
  }});
 };
 if(!allowed)return null;
 const snapshot=state.key===key?state:undefined;
 return <Card>
  <Row><Txt weight={600}>{w[0]}</Txt><OutlineBtn onPress={()=>setOpen(x=>!x)}>{open?'−':'+'}</OutlineBtn></Row>
  {open?<View style={{gap:8}}>
   <Row><SearchInput value={query} onChangeText={v=>{setQuery(v);setPage(0);}} placeholder={w[3]}/><OutlineBtn onPress={()=>setRevision(n=>n+1)}>{w[4]}</OutlineBtn></Row>
   {!snapshot?<><ActivityIndicator/><Txt mut>{w[5]}</Txt></>:snapshot.error?<Txt>{w[6]}</Txt>:<>
    {snapshot.health?<View><Txt>{w[1]}: {snapshot.health.complete_products} / {snapshot.health.products} · {snapshot.health.translation_rows} / {snapshot.health.required_rows}</Txt><Txt>{w[2]}: {snapshot.health.complete_categories} / {snapshot.health.categories}</Txt>{snapshot.health.option_values!==undefined?<Txt>{ow[0]}: {snapshot.health.complete_option_values??0} / {snapshot.health.option_values}</Txt>:null}{snapshot.health.untranslated_options?.length?<View style={{gap:4}}><Txt weight={600}>{ow[1]}</Txt>{snapshot.health.untranslated_options.map(option=><Txt key={JSON.stringify([option.dimension,option.source_value])} mut>{reviewOptionLabel(locale,option.dimension)}: {option.source_value} · {ow[2]}: {option.sku_count}</Txt>)}</View>:null}</View>:null}
    {(snapshot.rows??[]).map(row=><Section key={row.id} title={row.translations[locale]?.title || row.title} right={<Txt mut>{row.coverage}/5</Txt>}>
      <Txt mut size={10}>{row.business_name} · {row.category_names ? categoryName(locale,row.category_names) : categoryCopy(locale,row.category)}</Txt>
      <OutlineBtn onPress={()=>setSelected(selected===row.id?null:row.id)}>{w[9]}</OutlineBtn>
      {selected===row.id?<View style={{gap:6}}><Txt size={11}>{row.title}{'\n'}{row.description}</Txt><SourceSizeReview description={row.description} evidence={row.size_evidence} locale={locale}/>{typeof row.localized_photo_count==='number'?<Txt size={11}>{photoReviewCopy[locale]}: {row.localized_photo_count}</Txt>:null}</View>:null}
      <Row wrap>{WANTISS_LANGUAGES.map(({code,label})=><OutlineBtn key={code} disabled={!manage} onPress={()=>edit(row,code,label)}>{label} · {row.translations[code]?w[18]:w[17]}</OutlineBtn>)}</Row>
    </Section>)}
    {!snapshot.rows?.length?<Txt mut>{w[19]}</Txt>:null}
    <Row>{page>0?<OutlineBtn onPress={()=>setPage(x=>x-1)}>{w[7]}</OutlineBtn>:null}{snapshot.rows?.length===PAGE?<OutlineBtn onPress={()=>setPage(x=>x+1)}>{w[8]}</OutlineBtn>:null}</Row>
   </>}
  </View>:null}
 </Card>;
}
