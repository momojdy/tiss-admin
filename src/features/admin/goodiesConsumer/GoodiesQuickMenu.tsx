import {Modal} from './previewNative';
import {useReducedMotion} from '../featurePalette/featurePalette/UnreadDot';
import {label} from './content';
import {useFeaturePalette} from './previewFeaturePalette';
import React from 'react';
import {Modal as UnusedNativeModal} from 'react-native';
import {GoodiesQuickMenuSurface} from './components/GoodiesQuickMenuSurface';
import {S,useGoodies} from './store';
import * as A from './actions';
import {useUnreadSummary} from './previewUnread';

export type GoodiesMenuAction = 'home'|'messages'|'notifications'|'wallet'|'saved'|'orders'|'activity'|'help'|'feedback'|'business';
export default function GoodiesQuickMenu({visible, close, onUniversalAction}: {
  visible:boolean; close:()=>void; onUniversalAction?:(action:GoodiesMenuAction)=>void;
  unreadNotifications?:number; unreadMessages?:number;
}) {
  useGoodies();
 const reducedMotion=useReducedMotion();
  const dark=S.theme==='dark';
  const palette=useFeaturePalette('goodies',dark);
  const inbox=useUnreadSummary();
  const activate = (key:string) => {
    close();
    if(key==='dark'){S.theme=S.theme==='dark'?'light':'dark';require('./store').emit();require('./store').save();return;}
    // Goodies destinations remain inside Goodies, matching Gatherz's local navigation.
    if(key==='saved') { if(onUniversalAction) onUniversalAction('saved'); else A.go('favs'); return; }
    if(key==='orders') { A.tab('orders'); return; }
    if(key==='help') { A.go('help'); return; }
    if(key==='feedback') { A.go('contact'); return; }
    // Shared Wantiss destinations use the host navigation, as in Gatherz.
    if(onUniversalAction){onUniversalAction(key as GoodiesMenuAction);return;}
    if(key==='notifications') A.go('notifs');
  };
  return <Modal visible={visible} transparent animationType={reducedMotion?'none':'slide'} onRequestClose={close}>
    <GoodiesQuickMenuSurface close={close} onAction={activate} dark={dark} palette={palette} inbox={inbox} label={label}/>
  </Modal>;
}
