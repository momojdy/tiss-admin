import React, { useLayoutEffect, useRef } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type NativeSyntheticEvent, type NativeScrollEvent } from 'react-native';
import { MARKET_ROW_HEIGHT, marketWheelIndex } from './MarketWheel';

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
  const { height } = useWindowDimensions();
  const visibleRows = height < 360 ? 1 : height < 520 ? 3 : 5;
  const wheelPadding = ((visibleRows - 1) / 2) * MARKET_ROW_HEIGHT;
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lastId = useRef<string | undefined>(selectedMarketId);
  const pendingOffset = useRef<number | undefined>(undefined);
  const programmaticUntil = useRef(0);
  const drag = useRef(false);
  const snapTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clearSnap = () => { if (snapTimer.current !== undefined) clearTimeout(snapTimer.current); snapTimer.current = undefined; };
  const selectedIndex = countries.findIndex(country => country.marketId === selectedMarketId);

  // Position a newly loaded list without choosing an arbitrary first country.
  // Never re-align on every draft update, which would fight a user's scroll.
  useLayoutEffect(() => {
    clearSnap();
    drag.current = false;
    if (!visible || data.status !== 'ready') return;
    const offset = Math.max(0, data.countries.findIndex(country => country.marketId === selectedMarketId)) * MARKET_ROW_HEIGHT;
    lastId.current = selectedMarketId;
    pendingOffset.current = offset;
    programmaticUntil.current = Date.now() + 350;
    scroll.current?.scrollTo({ y: offset, animated: false });
    return clearSnap;
  }, [visible, data, visibleRows]);

  const align = (index: number) => {
    const country = countries[index];
    if (!country || !onCountryPress) return;
    clearSnap();
    const offset = index * MARKET_ROW_HEIGHT;
    pendingOffset.current = offset;
    programmaticUntil.current = Date.now() + 350;
    lastId.current = country.marketId;
    onCountryPress(country.marketId);
    scroll.current?.scrollTo({ y: offset, animated: false });
  };
  const readScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!visible || !onCountryPress) return;
    const offset = event.nativeEvent.contentOffset.y;
    if (pendingOffset.current !== undefined) {
      if (Math.abs(offset - pendingOffset.current) < 1) {
        pendingOffset.current = undefined;
        return;
      }
      if (Date.now() < programmaticUntil.current) return;
      pendingOffset.current = undefined;
    }
    const index = marketWheelIndex(offset, countries.length);
    const country = countries[index];
    if (country && country.marketId !== lastId.current) {
      lastId.current = country.marketId;
      onCountryPress(country.marketId);
    }
    clearSnap();
    // Native snap handles momentum. The idle fallback also centers mouse-wheel/trackpad scrolling on web.
    if (!drag.current && country && Math.abs(offset - index * MARKET_ROW_HEIGHT) >= 1) {
      snapTimer.current = setTimeout(() => align(index), 180);
    }
  };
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
            <View style={[styles.wheel, { height: visibleRows * MARKET_ROW_HEIGHT }]}>
              <ScrollView
                ref={scroll}
                style={styles.list}
                contentContainerStyle={{ paddingVertical: wheelPadding }}
                onContentSizeChange={() => {
                  if (pendingOffset.current !== undefined) scroll.current?.scrollTo({ y: pendingOffset.current, animated: false });
                }}
                showsVerticalScrollIndicator={false}
                snapToInterval={MARKET_ROW_HEIGHT}
                snapToAlignment="start"
                decelerationRate="fast"
                bounces={false}
                overScrollMode="never"
                scrollEventThrottle={16}
                onScrollBeginDrag={() => { clearSnap(); drag.current = true; pendingOffset.current = undefined; }}
                onScroll={readScroll}
                onScrollEndDrag={event => { drag.current = false; readScroll(event); }}
                onMomentumScrollBegin={clearSnap}
                onMomentumScrollEnd={event => { drag.current = false; readScroll(event); }}
              >
                {countries.map((country, index) => {
                  const checked = country.marketId === selectedMarketId;
                  const distance = selectedIndex < 0 ? 0 : Math.abs(index - selectedIndex);
                  return (
                    <Pressable
                      key={country.marketId}
                      accessibilityRole="radio"
                      accessibilityLabel={country.displayName}
                      accessibilityState={{ checked, disabled: !onCountryPress }}
                      disabled={!onCountryPress}
                      onPress={onCountryPress ? () => align(index) : undefined}
                      style={[styles.countryRow, checked && styles.countrySelected]}
                    >
                      <Text numberOfLines={1} style={[styles.countryName, checked ? styles.countryNameSelected : distance >= 2 ? styles.countryNameOuter : styles.countryNameNear]}>
                        {country.displayName}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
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
  panel: { backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 16, padding: 20, width: '100%', maxWidth: 340, maxHeight: '85%' },
  title: { fontSize: 17, fontWeight: '600', color: '#222', marginBottom: 8 },
  message: { fontSize: 14, color: '#555', marginBottom: 20 },
  loading: { alignItems: 'center', paddingTop: 8, gap: 8 },
  wheel: { marginBottom: 12, overflow: 'hidden' },
  list: { flex: 1 },
  countryRow: { height: MARKET_ROW_HEIGHT, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8, borderRadius: 8 },
  countrySelected: { backgroundColor: 'rgba(191,0,142,0.08)' },
  countryName: { fontSize: 15, color: '#222', textAlign: 'center' },
  countryNameSelected: { color: '#222', fontWeight: '600' },
  countryNameNear: { opacity: 0.82 },
  countryNameOuter: { opacity: 0.58 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, alignItems: 'center' },
  confirm: { minHeight: 44, minWidth: 88, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#BF008E', alignItems: 'center', justifyContent: 'center' },
  confirmDisabled: { opacity: 0.4 },
  confirmText: { fontSize: 15, fontWeight: '600', color: '#fff' },
  close: { alignSelf: 'flex-end', minHeight: 44, minWidth: 64, justifyContent: 'center', alignItems: 'center' },
  closeText: { fontSize: 15, fontWeight: '600', color: '#BF008E' },
});
