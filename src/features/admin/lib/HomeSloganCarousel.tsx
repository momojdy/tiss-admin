import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Text, View, type TextStyle } from 'react-native';

const PAGE_H = 47;
const PADDING = [3, 0, 0];
const INTERVAL = 3800;
const DURATION = 800;

/** A single native loop holds each slogan, then slides to the next. The
 * duplicate first page makes the native wrap visually identical. */
export function HomeSloganCarousel({ slogans, sloganStyle }: {
  slogans: readonly [string, string, string];
  sloganStyle: TextStyle;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const translateY = useMemo(() => progress.interpolate({
    inputRange: [0, INTERVAL - DURATION, INTERVAL,
      2 * INTERVAL - DURATION, 2 * INTERVAL,
      3 * INTERVAL - DURATION, 3 * INTERVAL],
    outputRange: [0, 0, -PAGE_H, -PAGE_H, -2 * PAGE_H, -2 * PAGE_H, -3 * PAGE_H],
    extrapolate: 'clamp',
  }), [progress]);
  useEffect(() => {
    progress.setValue(0);
    const animation = Animated.loop(Animated.timing(progress, {
      toValue: 3 * INTERVAL,
      duration: 3 * INTERVAL,
      easing: Easing.linear,
      useNativeDriver: true,
      isInteraction: false,
    }));
    animation.start();
    return () => animation.stop();
  }, [progress]);
  return (
    <View style={{ width: '100%', height: PAGE_H, overflow: 'hidden' }}>
      <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: PAGE_H * 4,
        transform: [{ translateY: translateY }] }}>
        {[0, 1, 2, 0].map((index, slot) => (
          <View key={slot} style={{ height: PAGE_H, justifyContent: 'center', paddingLeft: PADDING[index] }}>
            <Text numberOfLines={1} style={sloganStyle}>{slogans[index]}</Text>
          </View>
        ))}
      </Animated.View>
    </View>
  );
}
