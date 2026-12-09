import type {Palette} from '../featurePalette/featurePalette/contract';

// Content-editor preview keeps its isolated design defaults.
export function useFeaturePalette(_feature: string, _dark: boolean): Palette {
  return {};
}
