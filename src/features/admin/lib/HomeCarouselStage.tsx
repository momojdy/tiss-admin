import React, { type ReactNode } from 'react';
import { View } from 'react-native';
import { CAROUSEL_EXPANDED_H } from './homeCarouselContract';

/** One invariant layout footprint: animated children cannot resize the banner or feed below. */
export function HomeCarouselStage({ carousel, teaser }: { carousel: ReactNode; teaser: ReactNode }) {
  return (
    <View testID="home-carousel-stage" style={{ height: CAROUSEL_EXPANDED_H, flexShrink: 0, marginTop: 6, overflow: 'hidden', position: 'relative' }}>
      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>{carousel}</View>
      <View testID="home-carousel-teaser-slot" pointerEvents="box-none" style={{ position: 'absolute', bottom: 0, left: 0, right: 0 }}>{teaser}</View>
    </View>
  );
}
