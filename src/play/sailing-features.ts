/** Build grants, region support and user switches deliberately have separate lifetimes. */
export interface SailingFeatures {
  seamarkAvailable: boolean;
  craftAvailable: boolean;
  mooringAvailable: boolean;
  residentsAvailable?: boolean;
}

export function sailingFeatures(env: Record<string, unknown>, search: string, regionId: string): SailingFeatures {
  const previews = new URLSearchParams(search).getAll('preview');
  const preview = previews.length === 1 && env.VITE_SAILING_PREVIEW !== '0' ? previews[0] : '';
  const ijak = regionId === 'ijak';
  return {
    seamarkAvailable: ijak && (env.VITE_SEAMARK === '1' || env.VITE_SEAWAY_INK === '1' || ['seamark', 'seaway', 'seaway-all', 'seaway-ink'].includes(preview)),
    craftAvailable: ijak && (env.VITE_SEAMANSHIP === '1' || preview === 'craft'),
    mooringAvailable: (ijak || regionId === 'practice') && (env.VITE_HAND_MOORING === '1' || preview === 'mooring'),
  };
}
