import { useFonts } from 'expo-font';
import { Montserrat_400Regular_Italic } from '@expo-google-fonts/montserrat';
import type { TextStyle } from 'react-native';

// Restore the original dedicated homepage's slogan typography only.
// The bundled italic face already contains its weight and slant.
export function useHomeSloganStyle(): TextStyle {
  const [loaded] = useFonts({ Montserrat_400Regular_Italic });
  return {
    fontFamily: loaded ? 'Montserrat_400Regular_Italic' : 'System',
    fontSize: 15,
    fontStyle: loaded ? 'normal' : 'italic',
    fontWeight: '400',
    color: '#000',
    letterSpacing: 0,
  };
}
