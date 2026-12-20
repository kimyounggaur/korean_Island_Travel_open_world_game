import { IJAK_CORE_T } from '../ui/texts';
/** Five original notes and their played rhythm. Units are actual elapsed milliseconds. */
export const NOTE_KEYS = [1, 2, 3, 4, 5] as const;
export type NoteKey = typeof NOTE_KEYS[number];
export type GreetingPhase = 'waiting' | 'away' | 'answered';
export type GreetingTimbre = 'wood' | 'accordion';

export interface GreetingDraft {
  keys: NoteKey[];
  gapsMs: number[];
}
export interface Greeting extends GreetingDraft {
  revision: number;
  phase: GreetingPhase;
}

export const NOTE_LABELS: Readonly<Record<NoteKey, string>> = {
  1: IJAK_CORE_T.do, 2: IJAK_CORE_T.re, 3: IJAK_CORE_T.mi, 4: IJAK_CORE_T.sol, 5: IJAK_CORE_T.la,
};
export const NOTE_FREQS: Readonly<Record<NoteKey, number>> = {
  1: 523.25, 2: 587.33, 3: 659.26, 4: 783.99, 5: 880,
};
export const GREETING = {
  minGapMs: 90,
  maxGapMs: 1500,
  maxNotes: 5,
  leadMs: 50,
  tailMs: 300,
} as const;

export function isNoteKey(n: unknown): n is NoteKey {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5;
}

export function validateDraft(raw: unknown): GreetingDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.keys) || r.keys.length < 1 || r.keys.length > GREETING.maxNotes ||
      !Array.isArray(r.gapsMs) || r.gapsMs.length !== r.keys.length) return null;
  const keys: NoteKey[] = [], gapsMs: number[] = [];
  for (let i = 0; i < r.keys.length; i++) {
    const k: unknown = r.keys[i], gap: unknown = r.gapsMs[i];
    if (!isNoteKey(k) || typeof gap !== 'number' || !Number.isInteger(gap) ||
        (i === 0 ? gap !== 0 : gap < GREETING.minGapMs || gap > GREETING.maxGapMs)) return null;
    keys.push(k);
    gapsMs.push(gap);
  }
  return { keys, gapsMs };
}

export function validateGreeting(raw: unknown): Greeting | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const draft = validateDraft(raw);
  if (!draft || typeof r.revision !== 'number' || !Number.isSafeInteger(r.revision) || r.revision < 1 ||
      (r.phase !== 'waiting' && r.phase !== 'away' && r.phase !== 'answered')) return null;
  return { ...draft, revision: r.revision, phase: r.phase };
}

/** In-progress input is independent of the stored greeting. The clock is injected by caller. */
export class GreetingRecorder {
  private keys: NoteKey[] = [];
  private gapsMs: number[] = [];
  private lastHit: number | null = null;
  private clipped = false;

  get draft(): GreetingDraft {
    return { keys: [...this.keys], gapsMs: [...this.gapsMs] };
  }

  get longGap(): boolean { return this.clipped; }

  hit(key: number, nowMs: number): boolean {
    if (!isNoteKey(key) || !Number.isFinite(nowMs) || this.keys.length >= GREETING.maxNotes) return false;
    let gap = 0;
    if (this.lastHit !== null) {
      const rawGap = nowMs - this.lastHit;
      if (!Number.isFinite(rawGap) || rawGap < GREETING.minGapMs) return false;
      if (rawGap > GREETING.maxGapMs) this.clipped = true;
      gap = Math.min(GREETING.maxGapMs, Math.round(rawGap));
    }
    this.keys.push(key);
    this.gapsMs.push(gap);
    this.lastHit = nowMs;
    return true;
  }

  clear(): void {
    this.keys = [];
    this.gapsMs = [];
    this.lastHit = null;
    this.clipped = false;
  }
}

export interface GreetingEvent {
  key: NoteKey;
  startMs: number;
  freq: number;
  durationMs: number;
}

/** The same timing drives sound and the numbered/patterned wood tiles, at either octave. */
export function greetingEvents(draft: GreetingDraft, timbre: GreetingTimbre): GreetingEvent[] {
  const valid = validateDraft(draft);
  if (!valid) return [];
  let startMs = 0;
  return valid.keys.map((key, i) => {
    startMs += valid.gapsMs[i];
    const nextGap = valid.gapsMs[i + 1];
    const tail = nextGap === undefined
      ? GREETING.tailMs
      : Math.max(60, Math.min(timbre === 'wood' ? 240 : 300, nextGap - 15));
    return {
      key, startMs, durationMs: tail,
      freq: NOTE_FREQS[key] / (timbre === 'accordion' ? 2 : 1),
    };
  });
}

export function greetingDuration(events: readonly GreetingEvent[]): number {
  if (!events.length) return 0;
  const last = events[events.length - 1];
  return last.startMs + last.durationMs;
}

export function greetingActiveIndex(events: readonly GreetingEvent[], elapsedMs: number): number | null {
  const i = events.findIndex(n => elapsedMs >= n.startMs && elapsedMs < n.startMs + n.durationMs);
  return i < 0 ? null : i;
}

export function greetingCaption(draft: GreetingDraft): string {
  return draft.keys.map((k, i) => (i && draft.gapsMs[i] >= 800 ? IJAK_CORE_T.pause : '') + NOTE_LABELS[k]).join(', ');
}
