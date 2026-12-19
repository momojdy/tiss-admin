// Consumer owns the live purchase-channel pull gesture. Admin preview does not
// pass a pull binding and must never invoke a real shopper refresh/route.
import type {ReactElement,MutableRefObject} from 'react';
import type {HomePullAction,HomePullStage} from './homePullPolicy';
type PreviewSharedValue<T>={get():T;set(value:T):void};
export type HomePullMotion={reveal:PreviewSharedValue<number>;phase:PreviewSharedValue<HomePullStage>;limit:PreviewSharedValue<number>};
export type HomePullBinding={enabled:boolean;refreshing:boolean;onAction:(action:Exclude<HomePullAction,'none'>)=>boolean;motion?:HomePullMotion;allowHub?:boolean;externalCurtain?:boolean};
export function HomePullSurface({children,pull}:{children:ReactElement;pull:HomePullBinding;offsetRef:MutableRefObject<number>;reportOffsetRef:MutableRefObject<((y:number)=>void)|null>}){
 if(pull.enabled)throw Error('Live shopper pull actions are not available inside the Admin preview.');
 return children;
}
