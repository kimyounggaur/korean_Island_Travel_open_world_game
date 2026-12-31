/** Feature grants are regional, cumulative, and never written to device settings. */
export interface SeawayFlags {
  pick: boolean;
  guide: boolean;
  close: boolean;
  ink: boolean;
}

export function seawayFlags(env: Record<string, unknown>, search: string, regionId: string | null): SeawayFlags {
  const allowPreview = env.PROD !== true || env.VITE_ALLOW_PREVIEW === '1';
  const previews = allowPreview ? new URLSearchParams(search).getAll('preview') : [];
  const preview = previews.length === 1 ? previews[0] : '';
  const ink = (regionId === 'ijak' || regionId === 'deokjeok') &&
    (env.VITE_SEAWAY_INK === '1' || preview === 'seaway-ink');
  // Earlier stages are Ijak-only; M-6 grants their dependencies in both supported seas.
  if (regionId !== 'ijak') return { pick: ink, guide: ink, close: ink, ink };
  const previewPick = ['seaway-pick', 'seaway', 'seaway-all'].includes(preview);
  const previewGuide = ['seaway', 'seaway-all'].includes(preview);
  const pick = ink || env.VITE_SEAWAY_PICK === '1' || previewPick;
  const guide = pick && (ink || env.VITE_SEAWAY_GUIDE === '1' || previewGuide);
  const close = guide && (ink || env.VITE_SEAWAY_CLOSE === '1' || preview === 'seaway-all');
  return { pick, guide, close, ink };
}
