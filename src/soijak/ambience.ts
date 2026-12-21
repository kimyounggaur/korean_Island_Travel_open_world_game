/** Real-time timeline is shared by independent audio and accessible visual replies. */
export const SOIJAK_PHRASE_SECONDS = 6;
export const SOIJAK_PHRASE = [
  { note: 'C4', freq: 261.625565, start: 0, duration: .55, timbre: 'piano' },
  { note: 'E4', freq: 329.627557, start: .75, duration: .95, timbre: 'piano' },
  { note: 'D5', freq: 587.329536, start: 3, duration: .65, timbre: 'flute' },
  { note: 'G5', freq: 783.990872, start: 3.75, duration: 1.5, timbre: 'flute' },
] as const;
export function soijakVisualStep(elapsed: number, reduced = false): number {
  if (reduced) return SOIJAK_PHRASE.length;
  if (!Number.isFinite(elapsed) || elapsed < 0) return 0;
  return SOIJAK_PHRASE.filter(note => elapsed >= note.start).length;
}

export interface AmbienceFrame {
  /** Real elapsed seconds (raw), not simulated sea time. */
  dt: number;
  /** The player is in the studio's local walking area. */
  local: boolean;
  blocked: boolean;
  speaking: boolean;
  /** Enabled and a running, user-unlocked context. */
  audible: boolean;
}

/** A quiet pair of notes, at most twice per residence. No saved timers or queued replay. */
export class SoijakAmbience {
  private dwell = 0;
  private sinceAttempt = 45;
  private count = 0;
  reset(): void { this.dwell = 0; this.sinceAttempt = 45; this.count = 0; }
  /** Stops accumulation, while preserving the residence cap and cooldown. */
  pause(): void { this.dwell = 0; }
  tick(f: AmbienceFrame): boolean {
    const valid = Number.isFinite(f.dt) && f.dt > 0 && f.dt <= .25;
    if (valid) this.sinceAttempt = Math.min(45, this.sinceAttempt + f.dt);
    if (!f.local) {
      this.count = 0;
      this.dwell = 0;
      return false;
    }
    if (!valid || f.blocked || f.speaking || !f.audible) {
      this.dwell = 0;
      return false;
    }
    this.dwell += f.dt;
    if (this.count < 2 && this.dwell + 1e-9 >= 3 && this.sinceAttempt + 1e-9 >= 45) {
      this.count++;
      this.dwell = 0;
      this.sinceAttempt = 0;
      return true;
    }
    return false;
  }
}

/** Local material values only; never changes the sea's shared fog or lighting. */
export type LocalWeather = 'clear' | 'mist' | 'wind';
export function soijakLight(hour: number, weather: LocalWeather, elapsed: number, reduced = false) {
  const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
  const ramp = (a: number, b: number) => Math.min(1, Math.max(0, (h - a) / (b - a)));
  const night = h < 4 || h >= 20;
  const windowEmission = night ? .8 : h < 7 ? .8 * (1 - ramp(4, 7)) : .8 * ramp(17, 20);
  const paperBrightness = (h >= 12 && h < 17 ? .82 : night ? .64 : .92) * (weather === 'mist' ? .94 : 1);
  const t = Number.isFinite(elapsed) ? elapsed : 0;
  const paperEdge = reduced ? 0 : (weather === 'wind' ? .03 : .01) * Math.sin(t * 1.7);
  return { windowEmission, paperBrightness, paperEdge };
}
