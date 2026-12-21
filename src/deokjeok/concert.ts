/**
 * 덕적도 창작 공연 〈두 장의 천〉. D-10 설계서의 실제 초 시간표만 사용한다.
 * 바다 시각 배속/물때/날씨/테마/기기 날짜에는 의존하지 않는다.
 */
import { NOTE_FREQS } from '../ijak/greeting';
import { DEOKJEOK_CONCERT_T as T } from '../ui/deokjeok-texts';

export const SEASONS = ['base', 'spring', 'summer', 'autumn', 'winter'] as const;
export type DeokjeokSeason = typeof SEASONS[number];
export const SEASON_DETAILS = {
  base: { ...T.base, keepsakes: [] },
  spring: { ...T.spring, keepsakes: ['flowerVase', 'springPot'] },
  summer: { ...T.summer, keepsakes: ['boatCard'] },
  autumn: { ...T.autumn, keepsakes: ['autumnFrame'] },
  winter: { ...T.winter, keepsakes: ['starLamp'] },
} as const;

export const CONCERT = {
  bpm: 80, beatMs: 750, measureMs: 3000, durationMs: 12000, distance: 12,
  title: T.title,
} as const;
export const CONCERT_MOTIFS = ['default', 'pine', 'pebble', 'reed'] as const;
export type ConcertMotif = typeof CONCERT_MOTIFS[number];
export function isConcertMotif(value: unknown): value is ConcertMotif {
  return CONCERT_MOTIFS.some(m => m === value);
}
export function isDeokjeokSeason(value: unknown): value is DeokjeokSeason {
  return SEASONS.some(s => s === value);
}
export type ConcertOffer = 'evening' | 'rehearsal';
/** 18~19시는 준비. 낮 리허설과 정규 공연 모두 선택해서 듣는다. */
export function concertOffer(hour: number): ConcertOffer | null {
  if (!Number.isFinite(hour)) return null;
  const h = ((hour % 24) + 24) % 24;
  if (h >= 19 && h < 21) return 'evening';
  if (h >= 6 && h < 19) return 'rehearsal';
  return null;
}

/** Each set is limited to the third measure; used for sound and accessible cues. */
export const STAMP_TIMES: Readonly<Record<ConcertMotif, readonly number[]>> = {
  default: [6000, 7500],
  pine: [6000, 6750, 7500],
  pebble: [6000, 6375, 7500],
  reed: [6000, 7125, 8250],
};

export interface ConcertEvent {
  kind: 'note' | 'stamp';
  startMs: number;
  durationMs: number;
  freq: number;
}

/** 4/4 × 4마디. 모든 악기는 원래 도장·나무 음판 음색을 이용한 합성음이다. */
export function concertEvents(motif: ConcertMotif = 'default'): ConcertEvent[] {
  const note = (key: 1 | 2 | 3 | 4 | 5, startMs: number, durationMs = 520): ConcertEvent =>
    ({ kind: 'note', startMs, durationMs, freq: NOTE_FREQS[key] });
  const hits = STAMP_TIMES[motif] ?? STAMP_TIMES.default;
  return [
    note(1, 0), note(3, 750), note(4, 1500),
    note(2, 3000), note(3, 3750), note(5, 4500), note(4, 5250),
    ...hits.map((startMs, i): ConcertEvent =>
      ({ kind: 'stamp', startMs, durationMs: 180, freq: i % 2 === 0 ? 240 : 310 })),
    note(3, 9000), note(2, 9750), note(1, 10500, 1450),
  ];
}

export interface ConcertContext {
  distance: number;
  blocked?: boolean;
  hidden?: boolean;
  radio?: boolean;
  shooting?: boolean;
  travel?: boolean;
  warning?: boolean;
}
export interface ConcertSnapshot {
  playing: boolean;
  elapsedMs: number;
  /** 1-based when running; 0 before the first performance. */
  measure: number;
  beat: number;
  /** Stamp index (0-based), cumulative within third measure. */
  hits: readonly number[];
  motif: ConcertMotif;
}
export function concertPermitted(c: ConcertContext): boolean {
  return Number.isFinite(c.distance) && c.distance >= 0 && c.distance < CONCERT.distance &&
    !c.blocked && !c.hidden && !c.radio && !c.shooting && !c.travel && !c.warning;
}

/**
 * No timer, audio queue, or DOM ownership: controller advances it by real monotonic time.
 * A hidden tab, warning or scene change must call update with its cause, or cancel immediately.
 */
export class ConcertTimeline {
  private startMs: number | null = null;
  private lastMs = 0;
  private playedMs = 0;
  private motif: ConcertMotif = 'default';

  start(nowMs: number, motif: ConcertMotif = 'default', context?: ConcertContext): boolean {
    if (this.startMs !== null || !Number.isFinite(nowMs) || !isConcertMotif(motif) ||
        (context && !concertPermitted(context))) return false;
    this.startMs = this.lastMs = nowMs;
    this.playedMs = 0;
    this.motif = motif; // fixed for this performance, even if the player changes flags
    return true;
  }

  /** Cancel does not replay or resume old notes; all visual cues disappear. */
  cancel(): void {
    this.startMs = null;
    this.playedMs = 0;
  }

  snapshot(nowMs: number): ConcertSnapshot {
    if (this.startMs !== null && (!Number.isFinite(nowMs) || nowMs < this.lastMs)) this.cancel();
    const playing = this.startMs !== null;
    const elapsedMs = playing
      ? Math.min(CONCERT.durationMs, Math.max(0, nowMs - this.startMs!)) : this.playedMs;
    const running = playing && elapsedMs < CONCERT.durationMs;
    if (playing) {
      this.lastMs = nowMs;
      this.playedMs = elapsedMs;
      if (!running) this.startMs = null;
    }
    const measure = running ? Math.floor(elapsedMs / CONCERT.measureMs) + 1 : elapsedMs === CONCERT.durationMs ? 4 : 0;
    const beat = running ? Math.floor((elapsedMs % CONCERT.measureMs) / CONCERT.beatMs) + 1 : measure ? 4 : 0;
    const hits = running && measure === 3 ? STAMP_TIMES[this.motif].flatMap((t, i) => elapsedMs >= t ? [i] : []) : [];
    return { playing: running, elapsedMs, measure, beat, hits, motif: this.motif };
  }

  update(nowMs: number, context: ConcertContext): ConcertSnapshot {
    if (!concertPermitted(context)) this.cancel();
    return this.snapshot(nowMs);
  }
}
