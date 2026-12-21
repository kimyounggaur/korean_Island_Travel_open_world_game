/** Global discovery and guide availability, separate from proven runtime access in a region. */
export interface SoijakFeatures {
  readonly remaster: boolean;
  readonly promenade: boolean;
  readonly editor: boolean;
  readonly mail: boolean;
  readonly music: boolean;
}
export function soijakFeatures(env: Record<string, unknown>): SoijakFeatures {
  const remaster = env.VITE_SOIJAK_REMASTER !== '0';
  return {
    remaster,
    promenade: remaster && env.VITE_SOIJAK_PROMENADE !== '0',
    editor: remaster && env.VITE_SOIJAK_EDITOR !== '0',
    mail: remaster && env.VITE_SOIJAK_MAIL !== '0',
    music: remaster && env.VITE_SOIJAK_MUSIC !== '0',
  };
}
export const SOIJAK_FEATURES = soijakFeatures(import.meta.env);

/** Only public, fictional activity keywords; never take user-entered or saved artwork text. */
export function soijakCardAliases(features: SoijakFeatures): string[] {
  if (!features.remaster) return [];
  return ['소이작도 화실 민서 민트 지붕 그림대', ...(features.editor ? ['접이식 엽서 책갈피'] : []), ...(features.mail ? ['빨간 우체통 편지'] : [])];
}
export function soijakSpotAliases(id: string, features: SoijakFeatures): string[] {
  if (!features.remaster) return [];
  if (id === 'soijak-lookout') return ['풀등전망대 두 물때'];
  if (id === 'buoy-keunpulan') return ['큰풀안 관측 부표 두 시선'];
  return [];
}
