/** A paired underwater photograph records the stable measurement pose, not a
 * general map pin or an ordinary high/low viewpoint. Coordinates are game m. */
export interface PairMark {
  id: string; region: string; x: number; z: number; bottom: number; heading: number; clock: string;
}
export type UnderseaPhase = 'submerged' | 'exposed';
export interface UnderseaPhotoMeta { phase: UnderseaPhase; mark: PairMark }
export const UNDERSEA_PAIR_LIMIT = 3;
export const UNDERSEA_FIRST_STAMP = 'undersea-first';
export const UNDERSEA_PAIR_STAMP = 'undersea-pair';
export const pairMarkEligible = (m: PairMark): boolean => m.region === 'ijak' &&
  typeof m.id==='string' && m.id.length>0 && m.id.length<=120 &&
  [m.x,m.z,m.bottom,m.heading].every(Number.isFinite) && /^([01]\d|2[0-3]):[0-5]\d$/.test(m.clock) &&
  Math.hypot(m.x+425,m.z-350)<=420 && m.bottom>=-3.7 && m.bottom<=4.03;
export const samePairPose = (a:PairMark,b:PairMark):boolean => a.id===b.id && a.region===b.region &&
  a.x===b.x && a.z===b.z && a.bottom===b.bottom && a.heading===b.heading;
export function validUnderseaMeta(meta:UnderseaPhotoMeta|undefined):meta is UnderseaPhotoMeta {
  return !!meta && !!meta.mark && (meta.phase==='submerged'||meta.phase==='exposed') && pairMarkEligible(meta.mark);
}
export function sameUnderseaMeta(a:UnderseaPhotoMeta|undefined,b:UnderseaPhotoMeta|undefined):boolean {
  if(!a&&!b)return true;
  return validUnderseaMeta(a)&&validUnderseaMeta(b)&&a.phase===b.phase&&samePairPose(a.mark,b.mark)&&a.mark.clock===b.mark.clock;
}
export function validPairLevel(meta:UnderseaPhotoMeta, level:number):boolean {
  const depth=level-meta.mark.bottom;
  return Number.isFinite(depth) && (meta.phase==='submerged'?depth>=1.5-1e-9&&depth<=8+1e-9:depth<=-.3+1e-9);
}
