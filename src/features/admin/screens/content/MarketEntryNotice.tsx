import React, { useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type NativeSyntheticEvent, type NativeScrollEvent } from 'react-native';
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

export type MarketLocationState = 'idle' | 'locating' | 'denied' | 'unavailable' | 'unsupported' | 'found';
export type MarketLocationResult = { status: 'found'; countryCode: string } | { status: 'denied' | 'unavailable' };
type Props = {
  visible: boolean;
  onClose: () => void;
  data?: MarketCountryData;
  selectedMarketId?: string;
  /** Controlled draft intent; the caller owns confirmation and effective choice. */
  onCountryPress?: (marketId: string) => void;
  onConfirm?: () => void;
  saveState?: 'idle' | 'saving' | 'error';
  preferenceError?: boolean;
  onRetry?: () => void;
  copy?: Record<string, string>;
  onUseLocation?: () => void;
  locationState?: MarketLocationState;
};

const UNAVAILABLE: MarketCountryData = { status: 'unavailable' };
const EMPTY_COUNTRIES: readonly MarketCountryOption[] = [];
const DEFAULT_MARKET_COPY = {
  market_use_location: "Use current country",
  market_location_purpose: "Optional: use your location once to suggest a shopping country. You can also choose manually.",
  market_locating: "Finding country…",
  market_location_denied: "Location permission is off. Choose a country manually or enable location in device settings.",
  market_location_unavailable: "Couldn't detect your country. Choose a country manually.",
  market_location_unsupported: "Your current country is not listed. Choose a shopping country manually.",
  market_location_found: "Country detected. Confirm to save your choice.",
  market_title: "Shopping country",
  market_loading: "Loading countries…",
  market_error: "Couldn't load countries.",
  market_unavailable: "Country selection is not available yet.",
  market_empty: "No shopping countries available.",
  market_cancel: "Cancel",
  market_close: "Close",
  market_confirm: "Confirm",
  market_saving: "Saving…",
  market_save_error: "Couldn't confirm your saved country. Please try again.",
  market_preference_error: "Couldn't load your shopping country. Please retry.",
  market_retry: "Retry",
};

/**
 * A display-only country selector. It does not derive market availability from
 * country reference data, GPS, account settings, or a local default.
 * The caller must supply approved options and any selection intent handler.
 */
export function MarketCountrySelector({
  visible, onClose, data = UNAVAILABLE, selectedMarketId, onCountryPress, onConfirm, copy, saveState = 'idle', preferenceError = false, onRetry, onUseLocation, locationState = 'idle',
}: Props) {
  const countries = data.status === 'ready' ? data.countries : EMPTY_COUNTRIES;
  const label = (key: keyof typeof DEFAULT_MARKET_COPY) => copy?.[key]?.trim() || DEFAULT_MARKET_COPY[key];
  const { height } = useWindowDimensions();
  const visibleRows = height < (onUseLocation ? 480 : 350) ? 1 : height < (onUseLocation ? 600 : 480) ? 3 : 4;
  const wheelPadding = ((visibleRows - 1) / 2) * MARKET_ROW_HEIGHT;
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const lastId = useRef(selectedMarketId);
  const initialOffset = useRef<number | undefined>(undefined);
  const initialUntil = useRef(0);
  const target = useRef<number | undefined>(undefined);
  const dragging = useRef(false);
  const momentum = useRef(false);
  const moving = useRef(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clearIdle = () => { if (timer.current !== undefined) clearTimeout(timer.current); timer.current = undefined; };
  const motion = (value: boolean) => {
    if (moving.current !== value) { moving.current = value; setBusy(value); }
  };
  const selectedIndex = countries.findIndex(country => country.marketId === selectedMarketId);
  const saving = saveState === 'saving';
  const locating = locationState === 'locating';
  const canConfirm = visible && !busy && !saving && !locating && !preferenceError && !!onConfirm && selectedIndex >= 0;
  const dismiss = () => { if (!saving) onClose(); };

  // Initialize once per catalogue/opening. Scroll frames do not change React selection state.
  useLayoutEffect(() => {
    clearIdle();
    dragging.current = false;
    momentum.current = false;
    target.current = undefined;
    motion(false);
    initialOffset.current = undefined;
    if (!visible || data.status !== 'ready') return;
    const y = Math.max(0, data.countries.findIndex(country => country.marketId === selectedMarketId)) * MARKET_ROW_HEIGHT;
    lastId.current = selectedMarketId;
    offset.current = y;
    initialOffset.current = y;
    initialUntil.current = Date.now() + 150;
    scroll.current?.scrollTo({ y, animated: false });
    return clearIdle;
  }, [visible, data, visibleRows]);

  const settle = () => {
    clearIdle();
    if (!visible || !onCountryPress || locating || dragging.current || momentum.current) return;
    const index = marketWheelIndex(offset.current, countries.length);
    const country = countries[index];
    if (!country) { motion(false); return; }
    const y = index * MARKET_ROW_HEIGHT;
    // Native snapping normally reaches this offset. Correct a fractional web/short
    // drag once, with animation, instead of fighting the active native gesture.
    if (Math.abs(offset.current - y) >= 1 && target.current === undefined) {
      target.current = y;
      scroll.current?.scrollTo({ y, animated: true });
      timer.current = setTimeout(settle, 220);
      return;
    }
    if (target.current !== undefined && Math.abs(offset.current - target.current) >= 1) {
      // If a platform does not emit animated scroll events, use the requested target.
      // Never run this branch during user drag or native momentum.
      offset.current = target.current;
    }
    const final = countries[marketWheelIndex(offset.current, countries.length)];
    target.current = undefined;
    if (final && final.marketId !== lastId.current) {
      lastId.current = final.marketId;
      onCountryPress(final.marketId);
    }
    motion(false);
  };
  const idle = () => {
    clearIdle();
    if (!dragging.current && !momentum.current) timer.current = setTimeout(settle, 180);
  };
  const readScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!visible || !onCountryPress || locating) return;
    const y = event.nativeEvent.contentOffset.y;
    if (!Number.isFinite(y)) return;
    if (initialOffset.current !== undefined) {
      if (Math.abs(y - initialOffset.current) < 1) { offset.current = y; initialOffset.current = undefined; return; }
      if (Date.now() < initialUntil.current) return;
      initialOffset.current = undefined;
    }
    offset.current = y;
    motion(true);
    if (!dragging.current && !momentum.current) idle();
  };
  const align = (index: number) => {
    if (!countries[index] || !onCountryPress || locating || saving) return;
    clearIdle();
    initialOffset.current = undefined;
    dragging.current = false;
    momentum.current = false;
    target.current = index * MARKET_ROW_HEIGHT;
    motion(true);
    scroll.current?.scrollTo({ y: target.current, animated: true });
    idle();
  };
  // Web mouse/trackpad input has no native onScrollBeginDrag event. Release
  // the initial-position guard before allowing the browser's normal wheel scroll.
  const webWheelHandlers = Platform.OS === 'web' ? {
    onWheel: () => {
      clearIdle();
      initialOffset.current = undefined;
      target.current = undefined;
      dragging.current = false;
      momentum.current = false;
      motion(true);
      idle();
    },
  } : {};
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={dismiss}>
      <View style={styles.backdrop}>
        <View style={styles.panel} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.title}>{label('market_title')}</Text>
          {data.status === 'loading' ? (
            <View style={styles.loading} accessibilityLiveRegion="polite">
              <ActivityIndicator color="#BF008E" />
              <Text style={styles.message}>{label('market_loading')}</Text>
            </View>
          ) : data.status === 'error' ? (
            <Text accessibilityLiveRegion="polite" style={styles.message}>{label(preferenceError ? 'market_preference_error' : 'market_error')}</Text>
          ) : data.status === 'unavailable' ? (
            <Text style={styles.message}>{label('market_unavailable')}</Text>
          ) : countries.length === 0 ? (
            <Text style={styles.message}>{label('market_empty')}</Text>
          ) : (
            <View style={[styles.wheel, { height: visibleRows * MARKET_ROW_HEIGHT }]}>
              {(selectedIndex >= 0 || busy) ? <View pointerEvents="none" style={[styles.centerBand, { top: wheelPadding }]} /> : null}
              <ScrollView
                {...webWheelHandlers}
                scrollEnabled={!saving && !locating}
                ref={scroll}
                style={styles.list}
                contentContainerStyle={{ paddingVertical: wheelPadding }}
                onContentSizeChange={() => {
                  if (initialOffset.current !== undefined && !dragging.current && !momentum.current && !moving.current) scroll.current?.scrollTo({ y: initialOffset.current, animated: false });
                }}
                showsVerticalScrollIndicator={false}
                snapToInterval={MARKET_ROW_HEIGHT}
                snapToAlignment="start"
                decelerationRate="normal"
                bounces={false}
                overScrollMode="never"
                scrollEventThrottle={32}
                onScrollBeginDrag={() => { clearIdle(); initialOffset.current = undefined; target.current = undefined; dragging.current = true; momentum.current = false; motion(true); }}
                onScroll={readScroll}
                onScrollEndDrag={event => { dragging.current = false; readScroll(event); idle(); }}
                onMomentumScrollBegin={() => { clearIdle(); momentum.current = true; motion(true); }}
                onMomentumScrollEnd={event => { momentum.current = false; dragging.current = false; readScroll(event); settle(); }}
              >
                {countries.map((country, index) => {
                  const checked = country.marketId === selectedMarketId;
                  return (
                    <Pressable
                      key={country.marketId}
                      accessibilityRole="radio"
                      accessibilityLabel={country.displayName}
                      aria-checked={checked}
                      accessibilityState={{ checked, disabled: !onCountryPress || saving || locating }}
                      disabled={!onCountryPress || saving || locating}
                      onPress={onCountryPress ? () => align(index) : undefined}
                      style={styles.countryRow}
                    >
                      <Text numberOfLines={1} style={[styles.countryName, checked && !busy && styles.countryNameSelected]}>
                        {country.displayName}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}
          {saveState === 'error' ? <Text accessibilityLiveRegion="polite" style={styles.message}>{label('market_save_error')}</Text> : null}
          {onUseLocation && data.status === 'ready' && countries.length > 0 ? <View style={{marginBottom:4}}>
            <Text style={{fontSize:11,color:'#555',textAlign:'center'}}>{label('market_location_purpose')}</Text>
            <Pressable accessibilityRole="button" disabled={saving || busy || locating} onPress={() => { if (!moving.current && !saving && !locating) onUseLocation(); }} style={{minHeight:44,justifyContent:'center',alignItems:'center'}}>
              <Text style={styles.closeText}>{label(locating ? 'market_locating' : 'market_use_location')}</Text>
            </Pressable>
            {locationState !== 'idle' && !locating ? <Text accessibilityLiveRegion="polite" style={{fontSize:11,color:'#555',textAlign:'center'}}>{label(locationState === 'denied' ? 'market_location_denied' : locationState === 'unsupported' ? 'market_location_unsupported' : locationState === 'found' ? 'market_location_found' : 'market_location_unavailable')}</Text> : null}
          </View> : null}
          <View style={styles.actions}>
            {data.status === 'error' && onRetry ? <Pressable accessibilityRole="button" onPress={onRetry} style={styles.close}><Text style={styles.closeText}>{label('market_retry')}</Text></Pressable> : null}
            <Pressable accessibilityRole="button" disabled={saving} accessibilityState={{ disabled: saving }} onPress={dismiss} style={styles.close}>
              <Text style={styles.closeText}>{label(onConfirm ? 'market_cancel' : 'market_close')}</Text>
            </Pressable>
            {onConfirm ? (
              <Pressable accessibilityRole="button" accessibilityState={{ disabled: !canConfirm }}
                disabled={!canConfirm} onPress={canConfirm ? () => { if (!moving.current) onConfirm?.(); } : undefined}
                style={[styles.confirm, !canConfirm && styles.confirmDisabled]}>
                <Text style={styles.confirmText}>{label(saving ? 'market_saving' : 'market_confirm')}</Text>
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
  panel: { backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 16, padding: 14, width: '100%', maxWidth: 300, maxHeight: '85%' },
  title: { fontSize: 17, fontWeight: '600', color: '#222', marginBottom: 4, textAlign: 'center' },
  message: { fontSize: 14, color: '#555', marginBottom: 20 },
  loading: { alignItems: 'center', paddingTop: 8, gap: 8 },
  wheel: { marginBottom: 6, overflow: 'hidden' },
  list: { flex: 1 },
  countryRow: { height: MARKET_ROW_HEIGHT, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8, borderRadius: 8 },
  centerBand: { position: 'absolute', left: 0, right: 0, height: MARKET_ROW_HEIGHT, borderRadius: 8, backgroundColor: 'rgba(191,0,142,0.08)' },
  countryName: { fontSize: 15, color: '#222', textAlign: 'center' },
  countryNameSelected: { color: '#222', fontWeight: '600' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, alignItems: 'center' },
  confirm: { minHeight: 44, minWidth: 88, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#BF008E', alignItems: 'center', justifyContent: 'center' },
  confirmDisabled: { opacity: 0.4 },
  confirmText: { fontSize: 15, fontWeight: '600', color: '#fff' },
  close: { alignSelf: 'flex-end', minHeight: 44, minWidth: 64, justifyContent: 'center', alignItems: 'center' },
  closeText: { fontSize: 15, fontWeight: '600', color: '#BF008E' },
});
