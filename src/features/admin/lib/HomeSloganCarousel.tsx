import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Text, View, type TextStyle } from 'react-native';

const PAGE_H = 47;
const PADDING = [3, 0, 0];
const INTERVAL = 3800;
const DURATION = 800;

/**
 * Stable native-driven strip. The fourth page duplicates the first, so
 * resetting the position at the wrap cannot flash a different slogan.
 */
export function HomeSloganCarousel({ slogans, sloganStyle }: {
  slogans: readonly [string, string, string];
  sloganStyle: TextStyle;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let active = true;
    let page = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    progress.setValue(0);
    const advance = () => {
      if (!active) return;
      Animated.timing(progress, {
        toValue: page + 1, duration: DURATION, easing: Easing.linear, useNativeDriver: true,
      }).start(({ finished }) => {
        if (!active || !finished) return;
        page += 1;
        if (page === 3) {
          progress.setValue(0);
          page = 0;
        }
        timer = setTimeout(advance, INTERVAL - DURATION);
      });
    };
    timer = setTimeout(advance, INTERVAL);
    return () => {
      active = false;
      if (timer !== undefined) clearTimeout(timer);
      progress.stopAnimation();
    };
  }, [progress]);
  return (
    <View style={{ width: '100%', height: PAGE_H, overflow: 'hidden' }}>
      <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: PAGE_H * 4,
        transform: [{ translateY: progress.interpolate({ inputRange: [0, 3], outputRange: [0, -PAGE_H * 3] }) }] }}>
        {[0, 1, 2, 0].map((index, slot) => (
          <View key={slot} style={{ height: PAGE_H, justifyContent: 'center', paddingLeft: PADDING[index] }}>
            <Text numberOfLines={1} style={sloganStyle}>{slogans[index]}</Text>
          </View>
        ))}
      </Animated.View>
    </View>
  );
}
