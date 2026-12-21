import { SOYA_T_TEXT } from '../ui/texts';
/** SY-12: foreign island records are owned by their existing modules.
 * This module reads/validates references; it never creates those records,
 * advances visits, writes stamps, touches the world clock, or stores photos.
 */
import { greetingCaption, greetingEvents, validateGreeting, type GreetingDraft,
  type GreetingTimbre } from '../ijak/greeting';
import { isTag } from '../ijak/memory';
import type { GameAudio } from '../audio/audio';
import { decodeSoya, resolveDisplay, type SoyaDisplayRef, type SoyaPage, type SoyaSample } from './book';
export type { SoyaDisplayRef } from './book';

export interface ExchangeSupport {
  daeijak: boolean;
  soijak: boolean;
  seungbong: boolean;
  deokjeok: boolean;
}

/** Only Daeijak's greeting reader exists in the verified baseline.
 * Do not advertise the remaining consumers without their explicit adapters.
 */
export const CURRENT_EXCHANGE_SUPPORT: Readonly<ExchangeSupport> = Object.freeze({
  daeijak: true, soijak: false, seungbong: false, deokjeok: false,
});

export type ExchangeAction = 'greeting' | 'postcard' | 'nature' | 'desk' | 'footprint';
export function exchangeActions(support: Readonly<ExchangeSupport>): ExchangeAction[] {
  return [
    ...(support.daeijak ? ['greeting' as const] : []),
    ...(support.soijak ? ['postcard' as const] : []),
    ...(support.seungbong ? ['nature' as const] : []),
    ...(support.deokjeok ? ['desk' as const, 'footprint' as const] : []),
  ];
}

const record = (raw: unknown): Record<string, unknown> | null =>
  !!raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
const isCounter = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isPageId = (v: unknown): v is string => typeof v === 'string' && /^sy[1-9]\d*$/.test(v);
const isSampleId = (v: unknown): v is string => typeof v === 'string' && /^s[1-9]\d*$/.test(v);
const sameDraft = (a: GreetingDraft, b: GreetingDraft): boolean =>
  a.keys.length === b.keys.length && a.keys.every((n, i) => n === b.keys[i] && a.gapsMs[i] === b.gapsMs[i]);

export interface GreetingOffer {
  generation: number;
  revision: number;
  title: string;
  caption: string;
  timbre: GreetingTimbre;
  draft: GreetingDraft;
}

export function greetingOffer(rawIjakMemory: unknown): GreetingOffer | null {
  const raw = record(rawIjakMemory);
  if (!raw || raw.schema !== 1 || !isCounter(raw.generation) || !isCounter(raw.version)) return null;
  const greeting = validateGreeting(raw.greeting);
  if (!greeting) return null;
  // The existing greeting format contains no user-supplied song title or
  // instrument. Read the original notes with an existing, neutral timbre.
  return {
    generation: raw.generation, revision: greeting.revision,
    title: SOYA_T_TEXT.exchange_001, caption: greetingCaption(greeting), timbre: 'wood',
    draft: { keys: [...greeting.keys], gapsMs: [...greeting.gapsMs] },
  };
}
type GreetingAudio = Pick<GameAudio, 'playGreeting' | 'cancelGreeting'>;
export type GreetingPlayResult = 'played' | 'changed' | 'missing' | 'silent';

/** Call only after a play button is pressed, with a fresh source read.
 * An old selection cannot replay a new/deleted greeting under the old label.
 */
export function playGreetingOffer(offer: GreetingOffer, currentRaw: unknown, audio: GreetingAudio): GreetingPlayResult {
  audio.cancelGreeting();
  const current = greetingOffer(currentRaw);
  if (!current) return 'missing';
  if (offer.generation !== current.generation || offer.revision !== current.revision ||
      !sameDraft(offer.draft, current.draft)) return 'changed';
  try {
    const events = greetingEvents(current.draft, current.timbre);
    return audio.playGreeting(events, current.timbre) ? 'played' : 'silent';
  } catch {
    audio.cancelGreeting();
    return 'silent';
  }
}

/** Cancels scheduled voices immediately on warnings, reset, hidden tab, panel close. */
export function cancelExchangeAudio(audio: GreetingAudio): void {
  audio.cancelGreeting();
}

/** Soijak selects only an explicit pinned photo; actual writes belong to the
 * postcard editor. Existing untagged photos must be upgraded by that owner.
 */
export interface PinnedPhotoRef { kind: 'pinned'; id: string; tag: string }
export interface AlbumIdentity { id: string; displayTag?: string }
export function photoPin(photo: AlbumIdentity): PinnedPhotoRef | null {
  return /^p\d+$/.test(photo.id) && isTag(photo.displayTag)
    ? { kind: 'pinned', id: photo.id, tag: photo.displayTag } : null;
}
export function resolvePinnedPhoto<T extends AlbumIdentity>(photos: readonly T[], ref: PinnedPhotoRef): T | null {
  if (!/^p\d+$/.test(ref.id) || !isTag(ref.tag)) return null;
  const matches = photos.filter(photo => photo.id === ref.id && photo.displayTag === ref.tag);
  return matches.length === 1 ? matches[0] : null;
}

/** Reference contract for future Deokjeok consumers. No reverse pointers in
 * the Soya book, and no effect on the primary pavilion stamp or greeting.
 */
type ReadSource = { status: 'unread' } | { status: 'loaded'; raw: unknown };
export type RefResolution =
  | { status: 'unread' | 'missing' | 'unsupported' | 'changed' }
  | { status: 'found'; page: SoyaPage; sample: SoyaSample };

export function decodeSoyaRef(raw: unknown): SoyaDisplayRef | null {
  const ref = record(raw);
  if (!ref || ref.kind !== 'soya-page' || !isCounter(ref.generation) || !isCounter(ref.epoch) ||
      !isPageId(ref.pageId) || !isSampleId(ref.sampleId) || !isCounter(ref.frameRev) || ref.frameRev < 1) return null;
  return { kind: 'soya-page', generation: ref.generation, epoch: ref.epoch,
    pageId: ref.pageId, sampleId: ref.sampleId, frameRev: ref.frameRev };
}

export function resolveSoyaRef(source: ReadSource, ref: SoyaDisplayRef): RefResolution {
  if (source.status === 'unread') return { status: 'unread' };
  if (!decodeSoyaRef(ref)) return { status: 'missing' };
  const book = record(source.raw);
  if (!book) return { status: 'missing' };
  if (book.key !== 'soya:memory:v1' || book.schema !== 1) return { status: 'unsupported' };
  if (book.generation !== ref.generation || book.epoch !== ref.epoch || !Array.isArray(book.pages)) return { status: 'missing' };
  const pages = book.pages.map(record).filter(p => p !== null && p.pageId === ref.pageId);
  if (pages.length !== 1) return { status: 'missing' };
  const page = pages[0]!;
  if (page.frameRev !== ref.frameRev) return { status: 'changed' };
  if (!Array.isArray(page.samples)) return { status: 'missing' };
  const samples = page.samples.map(record).filter(s => s !== null && s.sampleId === ref.sampleId);
  if (samples.length !== 1) return { status: 'missing' };
  // Decode using the book's canonical validator; an invalid sample or
  // foreign generation cannot leak through a read-only reference lookup.
  const decoded = decodeSoya(book, ref.generation);
  const resolved = resolveDisplay(decoded.memory, ref);
  return resolved ? {status:'found',page:structuredClone(resolved.page),sample:structuredClone(resolved.sample)}
    : {status:'missing'};
}

/** An actual three-toed track only. A paper trace or directly observed bird
 * does not grant a supplementary footprint stamp on the Deokjeok flag.
 */
export function canUseFootprint(resolution: RefResolution): boolean {
  if (resolution.status !== 'found') return false;
  const s = resolution.sample, p = s.pointPx;
  return s.subject === 'shorebird' && s.evidence === 'track' && s.action === 'three-toes' &&
    (s.spot === 'F' || s.spot === 'B' || s.spot === 'path') &&
    Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && p[0] >= 0 && p[0] <= 959 &&
    Number.isInteger(p[1]) && p[1] >= 0 && p[1] <= 719;
}
