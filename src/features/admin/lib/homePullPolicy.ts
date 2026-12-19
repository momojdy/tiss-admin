export const HOME_PULL_THRESHOLDS = {claim:10,refresh:64,hubHint:144,hub:240,top:2,maxReveal:84} as const;
export type HomePullStage='idle'|'pulling'|'refreshArmed'|'hubHint'|'hubArmed'|'refreshing'|'opened';
export type HomePullAction='none'|'refresh'|'hub';

export function homePullIntent(dx:number,dy:number,touches:number,offset:number,enabled:boolean):'wait'|'claim'|'reject'{
 'worklet';
 if(!enabled||touches!==1||!Number.isFinite(offset)||offset>HOME_PULL_THRESHOLDS.top||!Number.isFinite(dx)||!Number.isFinite(dy))return 'reject';
 if(dy<-6||Math.abs(dx)>HOME_PULL_THRESHOLDS.claim&&Math.abs(dx)>=Math.abs(dy)/1.2)return 'reject';
 return dy>=HOME_PULL_THRESHOLDS.claim&&dy>Math.abs(dx)*1.2?'claim':'wait';
}
export function homePullStage(distance:number,allowHub=true):HomePullStage{
 'worklet';
 if(!Number.isFinite(distance)||distance<=0)return 'idle';
 if(allowHub&&distance>=HOME_PULL_THRESHOLDS.hub)return 'hubArmed';
 if(allowHub&&distance>=HOME_PULL_THRESHOLDS.hubHint)return 'hubHint';
 return distance>=HOME_PULL_THRESHOLDS.refresh?'refreshArmed':'pulling';
}
export function homePullAction(distance:number,valid:boolean,allowHub=true):HomePullAction{
 'worklet';
 if(!valid)return 'none';
 const stage=homePullStage(distance,allowHub);
 return stage==='hubArmed'?'hub':stage==='refreshArmed'||stage==='hubHint'?'refresh':'none';
}
export function homePullReveal(distance:number,allowHub=true,limit=600){
 'worklet';
 if(!Number.isFinite(distance)||distance<=0)return 0;
 if(!allowHub)return Math.min(HOME_PULL_THRESHOLDS.maxReveal,distance*.62);
 // Refresh is deliberately resistant; the second floor follows the hand and
 // progressively reveals the actual directory, rather than jumping to a modal.
 const first=Math.min(distance,HOME_PULL_THRESHOLDS.hubHint)*.58;
 const second=Math.min(Math.max(0,distance-HOME_PULL_THRESHOLDS.hubHint),HOME_PULL_THRESHOLDS.hub-HOME_PULL_THRESHOLDS.hubHint)*1.05;
 return Math.min(Math.max(0,limit),first+second+Math.max(0,distance-HOME_PULL_THRESHOLDS.hub)*1.35);
}
