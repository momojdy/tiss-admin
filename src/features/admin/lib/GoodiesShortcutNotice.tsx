import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { GoodiesShortcutState } from './goodiesShortcutPolicy';
import { DEFAULT_HOME_COPY, type HomeCopy } from './wantissHomeContent';

export function GoodiesShortcutNotice({ state, copy, onClose, onRetry, onHistory, preview = false }: {
  state: GoodiesShortcutState; copy: HomeCopy; onClose: () => void; onRetry?: () => void; onHistory?: () => void; preview?: boolean;
}) {
  if (state === 'idle' || (state === 'allowed' && !preview)) return null;
  const h = (key: string) => copy[key] || DEFAULT_HOME_COPY[key] || '';
  const key = state === 'allowed' ? 'goodies_shortcut_preview_allowed' : 'goodies_shortcut_' + state;
  return <View style={styles.overlay} accessibilityViewIsModal>
    <View style={styles.card} testID="goodies-shortcut-notice">
      <Text style={styles.title}>{h('cat_goodies')}</Text>
      {preview ? <Text style={styles.preview}>Admin preview · simulation only</Text> : null}
      {state === 'loading' ? <ActivityIndicator size="small" color="#BF008E" /> : null}
      <Text accessibilityLiveRegion="polite" style={styles.message}>{h(key)}</Text>
      {state === 'error' && onRetry ? <Pressable accessibilityRole="button" testID="goodies-shortcut-retry" onPress={onRetry} style={styles.button}><Text style={styles.action}>{h('goodies_shortcut_retry')}</Text></Pressable> : null}
      {(state === 'restricted' || state === 'error' || state === 'unavailable') && onHistory ? <Pressable accessibilityRole="button" testID="goodies-shortcut-history" onPress={onHistory} style={styles.button}><Text style={styles.action}>{h('goodies_shortcut_history')}</Text></Pressable> : null}
      <Pressable accessibilityRole="button" testID="goodies-shortcut-close" onPress={onClose} style={styles.button}><Text style={styles.action}>{h('goodies_shortcut_close')}</Text></Pressable>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 2000, backgroundColor: 'rgba(0,0,0,0.22)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 300, borderRadius: 14, backgroundColor: '#fff', padding: 18, gap: 10 },
  title: { fontSize: 17, fontWeight: '600', color: '#252125' },
  preview: { fontSize: 11, color: '#6A626A' },
  message: { fontSize: 14, color: '#403840', lineHeight: 20 },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  action: { color: '#BF008E', fontSize: 14, fontWeight: '600' },
});
