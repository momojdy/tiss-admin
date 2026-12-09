import type {Feature, Mode} from './contract';

type MenuDefault = readonly [background: string, icon: string, text: string, opacity?: number];
const defaults: Partial<Record<Feature, Record<Mode, MenuDefault>>> = {
  general: {light:['#FFF6FC','#BF008E','#212121',.94],dark:['#FFF6FC','#BF008E','#212121',.94]},
  marketplace: {light:['#FFF6FC','#BF008E','#212121',.94],dark:['#FFF6FC','#BF008E','#212121',.94]},
  goodies: {light:['#FFE1C6','#71340D','#71340D',.94],dark:['#552812','#FFF1E5','#FFF1E5',.94]},
  gatherz: {light:['#EEE2FF','#392450','#392450',.94],dark:['#261A3D','#F3E8FF','#F3E8FF',.94]},
  artslits: {light:['#F4F0E8','#00635E','#222522'],dark:['#142021','#81C9C0','#F0E9DD']},
  habita: {light:['#F3E8D0','#3B2F2F','#3B2F2F',.96],dark:['#292020','#F3E8D0','#F3E8D0',.96]},
  konsoliss: {light:['#FFFBD4','#A90E02','#2B1210'],dark:['#241A18','#FF5B4A','#FFFBD4']},
  bidz: {light:['#F7F2EC','#005C57','#005C57'],dark:['#172B28','#B7DDD0','#B7DDD0']},
  rideza: {light:['#FFFFFF','#10151C','#10151C'],dark:['#1C242F','#F3F5F8','#F3F5F8']},
  services: {light:['#FCFBFF','#7046C7','#2B2056'],dark:['#211A31','#B59AF6','#EEE9FA']},
};

const handles: Partial<Record<Feature, readonly [string,string]>> = {
  goodies:['#D69B71','#B97446'], gatherz:['#BCA5D9','#806B9E'],
  rideza:['#8E959D','#8E959D'], services:['#AA92D5','#AA92D5'],
};

export function defaultMenu(feature: Feature, mode: Mode) {
  const inherited = defaults[feature]?.[mode] ?? defaults.general![mode];
  const [menuBackground,menuIcon,menuText,menuOpacity=1] = inherited;
  const accent = handles[feature]?.[mode==='light'?0:1] ?? menuIcon;
  return {menuBackground,menuIcon,menuText,menuOpacity,accent};
}
