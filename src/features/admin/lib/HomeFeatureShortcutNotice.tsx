import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { HomeFeatureShortcut } from './homeFeatureShortcuts';
import { DEFAULT_HOME_COPY, type HomeCopy } from './wantissHomeContent';

/** Same compact notice treatment as 4.1; no permission or release actions. */
export function HomeFeatureShortcutNotice({entry,copy,onClose,preview=false,loading=false}:{entry:HomeFeatureShortcut;copy:HomeCopy;onClose:()=>void;preview?:boolean;loading?:boolean}){
  const h=(key:string)=>copy[key]||DEFAULT_HOME_COPY[key]||'';
  const message=loading?'feature_shortcut_loading':preview&&entry.boundary==='existing'?'feature_shortcut_preview_existing':preview&&entry.boundary==='development'?'feature_shortcut_preview_development':'feature_shortcut_unavailable';
  return <View style={styles.overlay} accessibilityViewIsModal>
    <View style={styles.card} testID="home-feature-shortcut-notice">
      <Text style={styles.title}>{h('cat_'+entry.slug)||entry.label}</Text>
      {preview?<Text style={styles.preview}>Admin preview · simulation only</Text>:null}
      {loading?<ActivityIndicator size="small" color="#BF008E"/>:null}
      <Text accessibilityLiveRegion="polite" style={styles.message}>{h(message)}</Text>
      <Pressable accessibilityRole="button" testID="home-feature-shortcut-close" onPress={onClose} style={styles.button}><Text style={styles.action}>{h('feature_shortcut_close')}</Text></Pressable>
    </View>
  </View>;
}
const styles=StyleSheet.create({
  overlay:{position:'absolute',top:0,right:0,bottom:0,left:0,zIndex:2000,backgroundColor:'rgba(0,0,0,0.22)',alignItems:'center',justifyContent:'center',padding:16},
  card:{width:'100%',maxWidth:300,borderRadius:14,backgroundColor:'#fff',padding:18,gap:10},
  title:{fontSize:17,fontWeight:'600',color:'#252125'},
  preview:{fontSize:11,color:'#6A626A'},
  message:{fontSize:14,color:'#403840',lineHeight:20},
  button:{minHeight:44,justifyContent:'center',alignItems:'center'},
  action:{color:'#BF008E',fontSize:14,fontWeight:'600'},
});
