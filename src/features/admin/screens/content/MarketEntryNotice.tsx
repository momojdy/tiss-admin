import React from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

/** Listed-country projection supplied by the authoritative market catalogue. */
export type MarketCountryOption = Readonly<{
  marketId: string;
  countryCode: string;
  displayName: string;
}>;

export type MarketCountryData =
  | { status: 'unavailable' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; countries: readonly MarketCountryOption[] };

type Props = {
  visible: boolean;
  onClose: () => void;
  data?: MarketCountryData;
  selectedMarketId?: string;
  /** Controlled draft intent; the caller owns confirmation and effective choice. */
  onCountryPress?: (marketId: string) => void;
  onConfirm?: () => void;
};

const UNAVAILABLE: MarketCountryData = { status: 'unavailable' };

/**
 * A display-only country selector. It does not derive market availability from
 * country reference data, GPS, account settings, or a local default.
 * The caller must supply approved options and any selection intent handler.
 */
export function MarketCountrySelector({
  visible, onClose, data = UNAVAILABLE, selectedMarketId, onCountryPress, onConfirm,
}: Props) {
  const countries = data.status === 'ready' ? data.countries : [];
  const canConfirm = visible && !!onConfirm && countries.some(country => country.marketId === selectedMarketId);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.panel} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.title}>Shopping country</Text>
          {data.status === 'loading' ? (
            <View style={styles.loading} accessibilityLiveRegion="polite">
              <ActivityIndicator color="#BF008E" />
              <Text style={styles.message}>Loading countries…</Text>
            </View>
          ) : data.status === 'error' ? (
            <Text accessibilityLiveRegion="polite" style={styles.message}>Couldn't load countries.</Text>
          ) : data.status === 'unavailable' ? (
            <Text style={styles.message}>Country selection is not available yet.</Text>
          ) : countries.length === 0 ? (
            <Text style={styles.message}>No shopping countries available.</Text>
          ) : (
            <ScrollView style={styles.list} showsVerticalScrollIndicator>
              {countries.map(country => {
                const checked = country.marketId === selectedMarketId;
                return (
                  <Pressable
                    key={country.marketId}
                    accessibilityRole="radio"
                    accessibilityLabel={country.displayName}
                    accessibilityState={{ checked, disabled: !onCountryPress }}
                    disabled={!onCountryPress}
                    onPress={onCountryPress ? () => onCountryPress(country.marketId) : undefined}
                    style={styles.countryRow}
                  >
                    <Text style={styles.countryName}>{country.displayName}</Text>
                    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.radio, checked && styles.radioChecked]}>
                      {checked ? <View style={styles.radioDot} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.close}>
              <Text style={styles.closeText}>{onConfirm ? 'Cancel' : 'Close'}</Text>
            </Pressable>
            {onConfirm ? (
              <Pressable accessibilityRole="button" accessibilityState={{ disabled: !canConfirm }}
                disabled={!canConfirm} onPress={canConfirm ? onConfirm : undefined}
                style={[styles.confirm, !canConfirm && styles.confirmDisabled]}>
                <Text style={styles.confirmText}>Confirm</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

// Preserve the Phase 1.1 entry contract and existing mounted Home/preview.
export const MarketEntryNotice = MarketCountrySelector;

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  panel: { backgroundColor: '#fff', borderRadius: 16, padding: 20, width: '100%', maxWidth: 340, maxHeight: '85%' },
  title: { fontSize: 17, fontWeight: '600', color: '#222', marginBottom: 8 },
  message: { fontSize: 14, color: '#555', marginBottom: 20 },
  loading: { alignItems: 'center', paddingTop: 8, gap: 8 },
  list: { flexGrow: 0, flexShrink: 1, marginBottom: 12 },
  countryRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E6E2E5' },
  countryName: { flex: 1, flexShrink: 1, fontSize: 15, color: '#222' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: '#B8B4BD', alignItems: 'center', justifyContent: 'center' },
  radioChecked: { borderColor: '#BF008E' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#BF008E' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, alignItems: 'center' },
  confirm: { minHeight: 44, minWidth: 88, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#BF008E', alignItems: 'center', justifyContent: 'center' },
  confirmDisabled: { opacity: 0.4 },
  confirmText: { fontSize: 15, fontWeight: '600', color: '#fff' },
  close: { alignSelf: 'flex-end', minHeight: 44, minWidth: 64, justifyContent: 'center', alignItems: 'center' },
  closeText: { fontSize: 15, fontWeight: '600', color: '#BF008E' },
});
