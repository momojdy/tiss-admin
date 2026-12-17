import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useHomeCarouselGesture } from '../../lib/useHomeCarouselGesture';
import { Animated, Easing, View } from 'react-native';
import { CATEGORY_BRANDS, carouselEntries, carouselFlags, CAROUSEL_SETTLE_MS, CAROUSEL_EASING, CAROUSEL_COLUMNS, CAROUSEL_ROW_H, CAROUSEL_INDICATOR_H, CAROUSEL_COLLAPSED_H, CAROUSEL_EXPANDED_CONTENT_H, CAROUSEL_EXPANDED_H, type CategoryBrand } from '../../lib/homeCarouselContract';

// Port of MainDragCarousel from the customer app (src/screens/Main/mainHomeScreen.tsx) at its 390 point width:
// five categories in one row; dragging sideways slides them away and opens the full 20-category grid.
export const CATEGORY_ITEMS = CATEGORY_BRANDS;
const MAGENTA = '#BF008E';
const WIDTH = 390;
const COLUMNS = CAROUSEL_COLUMNS;
export const ROW_H = CAROUSEL_ROW_H;
const INDICATOR_H = CAROUSEL_INDICATOR_H;
export const TEASER_H = 156;
const COLLAPSED_H = CAROUSEL_COLLAPSED_H;
const EXPANDED_CONTENT_H = CAROUSEL_EXPANDED_CONTENT_H;
const EXPANDED_H = CAROUSEL_EXPANDED_H;
const EASE_OUT_CUBIC = Easing.bezier(...CAROUSEL_EASING);

/** `p` is shared with the teaser cards: 0 = collapsed row, 1 = full grid. */
export function CategoryCarousel({ p, renderItem, onDragActive, backgroundColor }: { p: Animated.Value; renderItem: (item: CategoryBrand,allowPress:()=>boolean) => ReactNode; onDragActive: (active: boolean) => void; backgroundColor: string }) {
  const ew = WIDTH / COLUMNS;
  const value = useRef(0);
  const dragCb = useRef(onDragActive);
  dragCb.current = onDragActive;
  const [flags, setFlags] = useState({ zoneFull: false, collapsedOn: true, expandedOn: false });

  useEffect(() => {
    const sync = (v: number) => {
      value.current = v;
      const next = carouselFlags(v);
      setFlags((prev) => (prev.zoneFull === next.zoneFull && prev.collapsedOn === next.collapsedOn && prev.expandedOn === next.expandedOn ? prev : next));
    };
    const id = p.addListener(({ value: v }) => sync(v));
    p.stopAnimation(value=>{sync(value);if(value>0&&value<1)Animated.timing(p,{toValue:value>=.5?1:0,duration:CAROUSEL_SETTLE_MS,easing:EASE_OUT_CUBIC,useNativeDriver:false}).start();});
    return () => { p.removeListener(id); dragCb.current(false); };
  }, [p]);

  const settle = (target: number) => {
    p.stopAnimation();
    Animated.timing(p, { toValue: target, duration: CAROUSEL_SETTLE_MS, easing: EASE_OUT_CUBIC, useNativeDriver: false }).start();
  };

  const gesture=useHomeCarouselGesture(p,WIDTH,()=>value.current,onDragActive,settle);

  const entries = useMemo(()=>carouselEntries(WIDTH),[]);

  const height = p.interpolate({ inputRange: [0, 1], outputRange: [COLLAPSED_H, EXPANDED_H] });
  const indY = p.interpolate({ inputRange: [0, 1], outputRange: [ROW_H, EXPANDED_CONTENT_H] });
  const indOpacity = p.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 0.25, 1] });
  const lineColor = p.interpolate({ inputRange: [0, 1], outputRange: [MAGENTA, '#E0E0E0'] });
  const dotColor = p.interpolate({ inputRange: [0, 1], outputRange: ['#E0E0E0', MAGENTA] });

  return (
    <View style={{ backgroundColor }}>
      <Animated.View testID="home-category-carousel" style={{ width: WIDTH, height, overflow: 'hidden' }}>
        <View ref={gesture.surfaceRef} {...gesture.panHandlers} onTouchStart={gesture.touchStart} style={{ position: 'absolute', left: 0, top: 0, width: WIDTH, height: flags.zoneFull ? EXPANDED_CONTENT_H : ROW_H }}>
          {entries.map((entry) => {
            const translateX = p.interpolate({ inputRange: [0, 1], outputRange: [entry.x0, entry.x1] });
            const translateY = p.interpolate({ inputRange: [0, 1], outputRange: [0, entry.y1] });
            let opacity: Animated.AnimatedInterpolation<number> | number;
            let active = true;
            if (entry.kind === 'collapsed') { opacity = p.interpolate({ inputRange: [0, 0.5], outputRange: [1, 0], extrapolate: 'clamp' }); active = flags.collapsedOn; }
            else if (entry.kind === 'stays') opacity = 1;
            else { opacity = p.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }); active = flags.expandedOn; }
            return (
              <Animated.View key={entry.key} pointerEvents={active ? 'box-none' : 'none'} accessibilityElementsHidden={!active} importantForAccessibility={active?'auto':'no-hide-descendants'} style={{ position: 'absolute', left: 0, top: 0, width: ew, height: ROW_H, opacity, transform: [{ translateX }, { translateY }] }}>
                {renderItem(entry.item,gesture.allowPress)}
              </Animated.View>
            );
          })}
        </View>
        <Animated.View testID="home-category-indicator" pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: INDICATOR_H, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', opacity: indOpacity, transform: [{ translateY: indY }] }}>
          <Animated.View style={{ width: 14, height: 4, marginHorizontal: 2, borderRadius: 2, backgroundColor: lineColor }} />
          <Animated.View style={{ width: 6, height: 6, marginHorizontal: 2, borderRadius: 3, backgroundColor: dotColor }} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}
