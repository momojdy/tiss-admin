import React, {useEffect, useRef, useState} from 'react';
import {AccessibilityInfo, Animated, View, type StyleProp, type ViewStyle} from 'react-native';

export function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let current = true;
    let changed = false;
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      changed = true;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (current && !changed) setReduced(value);
    }).catch(() => {});
    return () => {
      current = false;
      listener.remove();
    };
  }, []);
  return reduced;
}

export function UnreadDot({color, style, blink = false, label}: {
  color: string;
  style: StyleProp<ViewStyle>;
  blink?: boolean;
  label?: string;
}) {
  if (blink) return <BlinkingDot color={color} style={style} label={label}/>;
  return <View accessibilityLabel={label} accessible={!!label} style={[style, {backgroundColor: color}]}/>;
}

function BlinkingDot({color, style, label}: {
  color: string;
  style: StyleProp<ViewStyle>;
  label?: string;
}) {
  const reduced = useReducedMotion();
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) return;
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(opacity, {toValue: .25, duration: 420, useNativeDriver: true, isInteraction: false}),
      Animated.timing(opacity, {toValue: 1, duration: 420, useNativeDriver: true, isInteraction: false}),
    ]));
    pulse.start();
    return () => {
      pulse.stop();
      opacity.setValue(1);
    };
  }, [reduced, opacity]);
  return <Animated.View accessibilityLabel={label} accessible={!!label} style={[style, {backgroundColor: color, opacity}]}/>;
}
