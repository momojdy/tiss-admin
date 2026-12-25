import React from 'react';
import {supabase} from '../../lib/supabase';
import {OperatorReview, type OperatorReviewProps} from './OperatorReview';
import type {Scope} from './operatorScope';

type Action='approve'|'suspend'|'revoke';
type Props={
  scope:Scope;
  action:Action;
  hasManage:(key:string)=>boolean;
  translate:OperatorReviewProps['translate'];
};
const uuid=(v:string)=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
type Target=Parameters<OperatorReviewProps['read']>[0];

// The host supplies a refreshed staff projection. This view grants no decision rights.
export function ScopedOperatorReview({scope,action,hasManage,translate}:Props){
  const {actor,feature}=scope;
  const canReview=()=>uuid(actor)&&(feature==='glowz'||feature==='gatherz')&&
    ['approve','suspend','revoke'].includes(action)&&hasManage(feature+'.operators.'+action)===true;
  const validTarget=(target:Target)=>target.feature===feature&&uuid(target.operator)&&uuid(target.resource)&&
    (target.kind==='application'?target.resource===target.operator:target.kind===(feature==='glowz'?'service':'event'));
  async function fetchReview(signal:AbortSignal,target?:Target){
    const current=()=>!signal.aborted&&scope.current()&&canReview();
    if(!current()||(target&&!validTarget(target)))throw Error('Invalid operator scope');
    const {data,error}=await supabase.rpc('wantiss_operator_review_v1',{
      p_actor:actor,p_feature:feature,p_action:action,
      ...(target?{p_operator:target.operator,p_kind:target.kind,p_resource:target.resource}:{}),
    }).abortSignal(signal);
    if(error)throw error;
    if(!current()||!data)throw Error('Review access changed');
    if(!target&&(!Array.isArray(data.rows)||!data.rows.every((row:Target)=>validTarget(row))))throw Error('Invalid queue');
    return data;
  }
  return <OperatorReview key={action} scope={scope} translate={translate} canReview={canReview}
    queue={(vertical,signal)=>vertical===feature?fetchReview(signal):Promise.reject(Error('Invalid feature'))}
    read={(target,signal)=>fetchReview(signal,target)}/>;
}
