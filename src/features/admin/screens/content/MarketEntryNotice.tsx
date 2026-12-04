import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

type Props = { visible: boolean; onClose: () => void };

/**
 * Country-only shopping market entry (Phase 1.1).
 * No market catalogue, location permission, selection or persistence until the
 * relevant approved packages. Replace this unavailable body in Phase 1.2.
 */
export function MarketEntryNotice({ visible, onClose }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.panel} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.title}>Shopping country</Text>
          <Text style={styles.message}>Country selection is not available yet.</Text>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.close}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  panel: { backgroundColor: '#fff', borderRadius: 16, padding: 20, width: '100%', maxWidth: 340 },
  title: { fontSize: 17, fontWeight: '600', color: '#222', marginBottom: 8 },
  message: { fontSize: 14, color: '#555', marginBottom: 20 },
  close: { alignSelf: 'flex-end', minHeight: 44, minWidth: 64, justifyContent: 'center', alignItems: 'center' },
  closeText: { fontSize: 15, fontWeight: '600', color: '#BF008E' },
});
