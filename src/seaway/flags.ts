/** Feature grants are regional, cumulative, and never written to device settings. */
export interface SeawayFlags {
  pick: boolean;
  guide: boolean;
  close: boolean;
}

export function seawayFlags(env: Record<string, unknown>, search: string, regionId: string): SeawayFlags {
  const previews = new URLSearchParams(search).getAll('preview');
  const preview = previews.length === 1 ? previews[0] : '';
  const previewPick = ['seaway-pick', 'seaway', 'seaway-all'].includes(preview);
  const previewGuide = ['seaway', 'seaway-all'].includes(preview);
  const pick = regionId === 'ijak' && (env.VITE_SEAWAY_PICK === '1' || previewPick);
  const guide = pick && (env.VITE_SEAWAY_GUIDE === '1' || previewGuide);
  const close = guide && (env.VITE_SEAWAY_CLOSE === '1' || preview === 'seaway-all');
  return { pick, guide, close };
}
