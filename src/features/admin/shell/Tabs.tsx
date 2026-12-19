import {useWantissLanguage} from '../lib/wantissLanguage';
import { Pressable, ScrollView } from 'react-native';
import { TABS } from '../state/db';
import { secLv } from '../state/access';
import { Txt } from '../ui/Txt';
import { useTheme } from '../theme/ThemeContext';
import { TAB_OF, TAB_SCREENS, useNav } from './Nav';

/** Top tabs. A tab the signed-in person has no access to is not shown. */
export function Tabs() {
  const { screen, go } = useNav();
  const {t}=useWantissLanguage();
  const copyKeys=['nav.overview','nav.operations','nav.ecosystem','nav.content','nav.finance','nav.analytics','nav.people'] as const;
  const { c } = useTheme();
  const active = TAB_OF[screen];
  return (
    <ScrollView style={{ marginTop: 14, marginBottom: 14, marginLeft: -2, marginRight: -12 }} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 0, gap: 2, paddingBottom: 0 }}>
      {TABS.map((tab, i) => (secLv(i) > 0 ? (
        <Pressable key={tab} onPress={() => go(TAB_SCREENS[i])} accessibilityRole="tab" accessibilityState={{ selected: i === active }}
          style={{ paddingHorizontal: 11, paddingVertical: 7, borderRadius: 99, backgroundColor: i === active ? c.ink : 'transparent' }}>
          <Txt size={11.8} weight={500} color={i === active ? c.on : c.ink}>{t(copyKeys[i]!)}</Txt>
        </Pressable>
      ) : null))}
    </ScrollView>
  );
}
