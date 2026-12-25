import React, {useLayoutEffect, useRef, useState} from 'react';
import {AppState, View} from 'react-native';
import {session} from '../../state/access';
import {dataMode, useDb} from '../../state/db';
import {Card, Section} from '../../ui/Card';
import {OutlineBtn} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {matches, revision, select, unique, validContext, type Context, type Scope, type Selection} from './operatorScope';

type Target = Selection & {resource:string; kind:'application'|'service'|'event'};
type Row = Target & {context:Context; revision:string; status:string};
type Detail = Row & {title:string};
export type OperatorReviewProps = {
  scope: Scope;
  // Bound to a reviewed staff grant by the host. Never use a generic workspace role here.
  canReview: () => boolean;
  queue: (feature:Scope['feature'],signal:AbortSignal)=>Promise<{actor:string;feature:Scope['feature'];rows:Row[]}>;
  read: (target:Target,signal:AbortSignal)=>Promise<Detail>;
  translate: (source:string)=>string;
};
function authorized(p:OperatorReviewProps) {
  return dataMode==='live' && session.userId===p.scope.actor && !!p.scope.epoch &&
    session.status==='active' && p.scope.current() && p.canReview()===true;
}
function valid(scope:Scope,row:Row) {
  return validContext(scope,row.context) && row.feature===scope.feature && row.operator===row.context.operator &&
    (row.kind==='application'||row.kind===(row.feature==='glowz'?'service':'event')) &&
    unique([row.resource]) && revision(row.revision) && typeof row.status==='string' && !!row.status.trim();
}
// A draft has one operator. A business has one operator per feature.
// Keep application and draft IDs separate, and allow many rows per owner.
function consistentQueue(scope:Scope, rows:Row[]) {
  const contexts=new Map<string,Context>();
  const workspaces=new Map<string,string>();
  const resources=new Set<string>();
  for (const row of rows) {
    if (!row || !valid(scope,row)) return false;
    const key=JSON.stringify([row.kind,row.resource]);
    if (resources.has(key)) return false;
    resources.add(key);
    const prior=contexts.get(row.operator);
    if (prior && !matches(scope,prior,row.context)) return false;
    contexts.set(row.operator,row.context);
    const workspace=row.context.workspace;
    if (workspace!==null) {
      const operator=workspaces.get(workspace);
      if (operator!==undefined && operator!==row.operator) return false;
      workspaces.set(workspace,row.operator);
    }
  }
  return true;
}

export function OperatorReview(props:OperatorReviewProps) {
  useDb();
  // Replace scope on revalidation, even when the staff identity is unchanged.
  // Clear the prior selection and abort its requests before displaying a new queue.
  const [binding,setBinding]=useState({scope:props.scope,version:0});
  if (binding.scope!==props.scope) {
    setBinding({scope:props.scope,version:binding.version+1});
    return null;
  }
  if (!authorized(props)) return null;
  const {actor,epoch,feature}=props.scope;
  return <Review key={JSON.stringify([actor,epoch,feature,binding.version])} {...props}/>;
}

// Read-only until a feature-specific decision contract and permission are approved.
function Review(props:OperatorReviewProps) {
  const {scope,translate:t}=props;
  const [rows,setRows]=useState<Row[]>([]);
  const [detail,setDetail]=useState<Detail>();
  const [state,setState]=useState<'idle'|'loading'|'ready'|'error'>('idle');
  const pending=useRef<AbortController|null>(null);
  useLayoutEffect(()=>{
    const listener=AppState.addEventListener('change',()=>{
      pending.current?.abort();setRows([]);setDetail(undefined);setState('idle');
    });
    return ()=>{pending.current?.abort();listener.remove();};
  },[]);
  async function load(selected?:Row) {
    if (!authorized(props) || (selected && !rows.includes(selected))) return;
    pending.current?.abort();
    const request=new AbortController();
    pending.current=request;
    const current=()=>!request.signal.aborted && authorized(props);
    setDetail(undefined);setState('loading');
    if (!selected) setRows([]);
    try {
      if (!selected) {
        const list=await props.queue(scope.feature,request.signal);
        if (!current()) return;
        if (list.actor!==scope.actor || list.feature!==scope.feature || !Array.isArray(list.rows) ||
            !consistentQueue(scope,list.rows)) throw Error();
        setRows(list.rows);
      } else {
        const row=await props.read({...select(selected.context),resource:selected.resource,kind:selected.kind},request.signal);
        if (!current()) return;
        if (!valid(scope,row) || !matches(scope,selected.context,row.context) ||
            row.resource!==selected.resource || row.kind!==selected.kind ||
            row.revision!==selected.revision || row.status!==selected.status ||
            typeof row.title!=='string' || !row.title.trim()) throw Error();
        setDetail(row);
      }
      setState('ready');
    } catch {
      if (current()) {setRows([]);setDetail(undefined);setState('error');}
    }
  }
  const label=(row:Row)=>[row.context.owner==='business'?t('Business workspace'):t('Independent operator'),
    row.context.workspace,row.operator,t(row.kind),row.resource].filter(Boolean).join(' · ');
  return <Card>
    <Section title={scope.feature==='glowz'?t('Glowz operator review'):t('Gatherz operator review')}/>
    <OutlineBtn onPress={()=>load()}>{t('Refresh review queue')}</OutlineBtn>
    {state==='loading'?<Txt>{t('Checking operator access…')}</Txt>:null}
    {state==='error'?<Txt>{t('Could not confirm the review record. Refresh the queue.')}</Txt>:null}
    {state==='ready'&&!rows.length?<Txt>{t('No records for review.')}</Txt>:null}
    {rows.map(row=><OutlineBtn key={JSON.stringify([row.operator,row.kind,row.resource])} onPress={()=>load(row)}>{label(row)}</OutlineBtn>)}
    {detail?<View><Txt weight={600}>{detail.title}</Txt><Txt>{label(detail)}</Txt>
      <Txt>{detail.status} · {t('Revision')} {detail.revision}</Txt></View>:null}
  </Card>;
}
