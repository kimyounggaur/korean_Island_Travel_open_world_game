/** 사진을 복제하지 않고 항해록의 현재 객체와 두 액자의 참조를 해석한다. */
import type { Journal, PhotoView } from '../journal/journal';
import type { PhotoRecord } from '../journal/store';
import { defaultDisplay, IJAK_BUOY, isTag, type FrameRef, type IjakDisplay, type TideSlot } from './memory';
export { defaultDisplay };

const draftTags = new WeakMap<PhotoRecord, string>();
/** 사진 하나의 기기 내부 표식. 개인·기기 식별과 무관하다. */
export function newDisplayTag(): string {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
export function pinPhoto(photo: PhotoView): FrameRef {
  let tag = isTag(photo.displayTag) ? photo.displayTag : draftTags.get(photo);
  if (!tag) { tag = newDisplayTag(); draftTags.set(photo, tag); }
  return { kind: 'pinned', id: photo.id, tag };
}
export function proposedTagMatches(photo: PhotoView, tag: string): boolean {
  return photo.displayTag ? photo.displayTag === tag : draftTags.get(photo) === tag;
}

export function availablePhotos(journal: Journal, includeUndersea = false): PhotoView[] {
  const all = [...journal.album,...(includeUndersea?(journal.underseaPhotos??[]):[])];
  for (const id of journal.pairedIds) {
    const p = journal.pair(id);
    if (p.low) all.push(p.low);
    if (p.high) all.push(p.high);
  }
  return all.sort((a, b) => b.seq - a.seq);
}
export function pairDisplay(): IjakDisplay {
  return { left: { kind: 'slot', vp: IJAK_BUOY, slot: 'high' }, right: { kind: 'slot', vp: IJAK_BUOY, slot: 'low' } };
}
export function hasPair(journal: Journal): boolean {
  const p = journal.pair(IJAK_BUOY);
  return !!(p.high && p.low);
}
export function makeDisplay(photo: PhotoView | null): IjakDisplay {
  if (!photo) return defaultDisplay();
  if (photo.vp === IJAK_BUOY && (photo.slot === 'high' || photo.slot === 'low')) {
    const result = defaultDisplay();
    result[photo.slot === 'high' ? 'left' : 'right'] = { kind: 'slot', vp: IJAK_BUOY, slot: photo.slot };
    return result;
  }
  return { left: pinPhoto(photo), right: { kind: 'sketch', tide: 'low' } };
}
export function isPairedDisplay(display: IjakDisplay): boolean {
  const { left, right } = display;
  return left.kind === 'slot' && right.kind === 'slot' && left.vp === IJAK_BUOY && right.vp === IJAK_BUOY && left.slot !== right.slot;
}
export type ResolvedFrame = { kind: 'photo'; photo: PhotoView } | { kind: 'sketch'; tide: TideSlot };
export interface ResolvedDisplay { left: ResolvedFrame; right: ResolvedFrame }
function resolveFrame(journal: Journal, ref: FrameRef, fallback: TideSlot): ResolvedFrame {
  if (ref.kind === 'sketch') return ref;
  if (ref.kind === 'slot') {
    const photo = journal.pair(ref.vp)[ref.slot];
    return photo ? { kind: 'photo', photo } : { kind: 'sketch', tide: ref.slot };
  }
  const photo = availablePhotos(journal,true).find(p => p.id === ref.id && proposedTagMatches(p, ref.tag));
  return photo ? { kind: 'photo', photo } : { kind: 'sketch', tide: fallback };
}
export function resolveDisplay(journal: Journal, display = journal.ijakMemory.display): ResolvedDisplay {
  return { left: resolveFrame(journal, display.left, 'high'), right: resolveFrame(journal, display.right, 'low') };
}
/** 고정 사진은 삭제되면 그림으로 확정한다. 물때 슬롯은 다음 관측 때 다시 연결될 수 있다. */
export function normalizeDisplay(journal: Journal, display: IjakDisplay): IjakDisplay {
  const resolved = resolveDisplay(journal, display);
  return {
    left: display.left.kind === 'pinned' && resolved.left.kind === 'sketch' ? resolved.left : display.left,
    right: display.right.kind === 'pinned' && resolved.right.kind === 'sketch' ? resolved.right : display.right,
  };
}
/** 지금 정리될 가장 오래된 일반 사진이 전시 중인지 확인한다. */
export function exhibitWillLosePhoto(journal: Journal): boolean {
  const oldest = journal.album.at(-1);
  if (!oldest) return false;
  return Object.values(journal.ijakMemory.display).some(ref => ref.kind === 'pinned' && ref.id === oldest.id && ref.tag === oldest.displayTag);
}
