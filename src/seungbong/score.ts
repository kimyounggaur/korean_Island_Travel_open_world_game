/** B-7 and B-9: exact original four-bar score, independent of audio availability.
 * A note reserved for a future audio time is NOT an earned answer.
 */
import type { Season } from './memory';
export type BellBeat = 13 | 14 | 15;
export type Instrument = 'marimba' | 'handbell' | 'pluck';
export interface ScoreNote {
  beat: number;
  time: number;
  midi: number;
  gain: number;
  instrument: Instrument;
  /** Delay relative to the current frame/audio clock in seconds. */
  delay: number;
  /** The one optional response can be cancelled independently of marimba notes. */
  response: boolean;
}
export const BEAT_SECONDS = .625;
export const SCORE_SECONDS = 10;
export const BELL_BEATS = [13, 14, 15] as const;
export const MARIMBA_SCORE: readonly ScoreNote[] = [
  [0,48,.103],[.025,64,.121],[1,67,.118],[1.5,69,.089],[2.5,62,.102],
  [4,53,.106],[4.025,60,.120],[5.5,64,.111],[6,67,.090],[7,62,.083],
  [8,55,.092],[8.02,59,.075],[8.5,62,.091],[9,67,.092],[10,64,.076],[10.5,62,.069],
].map(([beat,midi,gain]) => ({ beat,time: beat*BEAT_SECONDS,midi,gain,instrument:'marimba',delay:0,response:false }));
export const bellNote = (beat: BellBeat, delay = 0): ScoreNote => ({
  beat, time: beat * BEAT_SECONDS, midi: 72, gain: .085, instrument: 'handbell', delay, response: true,
});
export function scoreForSeason(season: Season = 'base'): ScoreNote[] {
  return MARIMBA_SCORE.map(note => {
    const n = {...note};
    if (season === 'spring' && n.midi >= 64) n.gain *= .87;
    else if (season === 'summer' && n.beat < 8 && n.midi >= 64) n.instrument = 'handbell';
    else if (season === 'autumn' && n.midi < 60) n.instrument = 'pluck';
    else if (season === 'winter' && n.midi >= 64 && (n.beat === 1 || n.beat === 6 || n.beat === 9)) n.instrument = 'handbell';
    return n;
  });
}
export interface ScoreState {
  valid: boolean;
  still: boolean;
  moving: boolean;
  assist: boolean;
}
export interface ScoreOptions {
  season?: Season;
  /** For previously answered replay; the stored bell can never earn another answer. */
  fixedBellBeat?: BellBeat;
  /** Non-awarding resident performance: residents supply the second beat. */
  concert?: boolean;
}
export interface ScoreFrame {
  elapsed: number;
  notes: ScoreNote[];
  /** Actual timeline strikes, distinct from the scheduled lookahead. */
  strikes: ScoreNote[];
  bellBeat: BellBeat | null;
  cancelBell: boolean;
  done: boolean;
  raised: boolean;
  rest: boolean;
  stopped: boolean;
}
const EPS = 1e-9;
export class ReplyScore {
  private clock = 0;
  private cursor = 0;
  private visualCursor = 0;
  private opportunity = 0;
  private pending: BellBeat | null = null;
  private resolved: BellBeat | null = null;
  private ended = false;
  private interrupted = false;
  private eligible = false;
  private first = true;
  private readonly score: readonly ScoreNote[];
  private readonly fixed: BellBeat | null;
  constructor(options: ScoreOptions = {}) {
    this.score = scoreForSeason(options.season ?? 'base');
    this.fixed = options.fixedBellBeat ?? (options.concert ? 13 : null);
  }
  get elapsed(): number { return this.clock; }
  get bellBeat(): BellBeat | null { return this.resolved; }
  get done(): boolean { return this.ended; }
  get stopped(): boolean { return this.interrupted; }
  private frame(notes: ScoreNote[] = [], bellBeat: BellBeat | null = null, cancelBell = false, strikes: ScoreNote[] = []): ScoreFrame {
    return {
      elapsed: this.clock, notes, strikes, bellBeat, cancelBell, done: this.ended,
      raised: !this.ended && this.clock >= 6.875 && this.clock < 8.125,
      rest: !this.ended && this.clock >= 7.5 && this.clock < 8.125, stopped: this.interrupted,
    };
  }
  stop(): ScoreFrame {
    const cancel = this.pending !== null;
    this.pending = null; this.ended = true; this.interrupted = true;
    return this.frame([], null, cancel);
  }
  /**
   * Advance in real seconds, from interactive frames. Marimba lookahead .1s;
   * bell exactly one candidate per opportunity, ≤.05s lookahead. Frame skips
   * are discarded instead of replaying elapsed hits. The caller must cancel
   * an interrupted scene's complete audio channel.
   */
  advance(dt: number, state: ScoreState): ScoreFrame {
    if (this.ended) return this.frame();
    if (!state.valid || !Number.isFinite(dt) || dt < 0 || dt > .25) return this.stop();
    const before = this.clock;
    this.clock = Math.min(12, before + dt);
    const canAnswer = this.fixed !== null || (!state.moving && (state.still || state.assist));
    // At the deadline use the input snapshot prior to crossing, and do not
    // keep a reservation when movement has resumed since.
    const wasEligible = this.first ? canAnswer : this.eligible;
    this.eligible = canAnswer; this.first = false;
    const notes: ScoreNote[] = [];
    while (this.cursor < this.score.length && this.score[this.cursor].time <= this.clock + .1 + EPS) {
      const n = this.score[this.cursor++];
      // An initial frame can be one refresh after the start; old notes are dropped.
      if (n.time >= this.clock - .08 - EPS) notes.push({...n,delay:Math.max(0,n.time-this.clock)});
    }
    const strikes: ScoreNote[] = [];
    while (this.visualCursor < this.score.length && this.score[this.visualCursor].time <= this.clock + EPS) {
      strikes.push({...this.score[this.visualCursor++],delay:0});
    }
    let cancelBell = false;
    let bellBeat: BellBeat | null = null;
    if (this.pending !== null && !canAnswer) {
      cancelBell = true; this.pending = null;
    }
    if (this.pending !== null && this.clock + EPS >= this.pending * BEAT_SECONDS) {
      this.resolved = this.pending; bellBeat = this.pending; this.pending = null;
    }
    const opportunities: readonly BellBeat[] = this.fixed !== null ? [this.fixed] : BELL_BEATS;
    while (this.resolved === null && this.pending === null && this.opportunity < opportunities.length) {
      const beat = opportunities[this.opportunity];
      const target = beat * BEAT_SECONDS;
      if (this.clock + EPS < target - .05) break;
      ++this.opportunity;
      if (before > target - .05 + EPS ||
          !canAnswer || !wasEligible) continue;
      if (this.clock + EPS >= target) {
        // A slow frame can contain both the reservation deadline and the beat.
        // Eligibility was observed before the deadline, so the musical event
        // still exists on the shared timeline. A severely late audio hit is
        // skipped, not piled onto the next frame.
        this.resolved = beat; bellBeat = beat;
        if (this.clock - target <= .08 + EPS) notes.push(bellNote(beat));
        break;
      }
      this.pending = beat;
      notes.push(bellNote(beat, target - this.clock));
    }
    if (bellBeat !== null) strikes.push(bellNote(bellBeat));
    if (this.clock >= 12 - EPS) this.ended = true;
    return this.frame(notes, bellBeat, cancelBell, strikes);
  }
}
