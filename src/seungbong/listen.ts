import { SEUNGBONG_LISTEN_T } from "../ui/texts";
import type { SoundFocus, SoundSite, Weather, SoundRecipe } from './memory';
export type { SoundFocus, SoundSite, Weather, SoundRecipe } from './memory';

export type TideClass = 'low' | 'mid' | 'high';
export type VecXZ = { x: number; z: number };
export const FOCUS_LABELS: Readonly<Record<SoundFocus, string>> = {
  sea: SEUNGBONG_LISTEN_T.listen_001, pine: SEUNGBONG_LISTEN_T.listen_002, pebble: SEUNGBONG_LISTEN_T.listen_003,
  wetStep: SEUNGBONG_LISTEN_T.listen_004, breaker: SEUNGBONG_LISTEN_T.listen_005, chime: SEUNGBONG_LISTEN_T.listen_006, cricket: SEUNGBONG_LISTEN_T.listen_007,
};
export const focusLabel = (focus: SoundFocus): string => FOCUS_LABELS[focus];
export const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const unit = (v: VecXZ): VecXZ | null => {
  const length = Math.hypot(v.x, v.z);
  return Number.isFinite(length) && length >= .001 ? { x: v.x / length, z: v.z / length } : null;
};
export function tideClass(level: number): TideClass {
  return level <= -.90 ? 'low' : level >= 1.50 ? 'high' : 'mid';
}
export function mixGains(seaPct: number): { seaGain: number; airGain: number } {
  const p = clamp(seaPct, 0, 100) / 100;
  return { seaGain: Math.sqrt(.15 + .70 * p), airGain: Math.sqrt(.85 - .70 * p) };
}
export function targetMix(forward: VecXZ, seaDirection: VecXZ): number {
  const f = unit(forward), s = unit(seaDirection);
  return f && s ? clamp((1 + f.x * s.x + f.z * s.z) / 2) : .5;
}
export class ListenMix {
  private live = .5;
  private forward: VecXZ | null = null;
  private manualPct: number | null = null;
  get seaPct(): number { return this.manualPct ?? Math.round(100 * this.live); }
  get manual(): boolean { return this.manualPct !== null; }
  update(dt: number, forward: VecXZ, seaDirection: VecXZ): number {
    const f = unit(forward);
    if (f) this.forward = f;
    if (this.manualPct !== null) return this.manualPct;
    const q = this.forward ? targetMix(this.forward, seaDirection) : .5;
    this.live += (q - this.live) * (1 - Math.exp(-clamp(dt, 0, 2) / .18));
    return this.seaPct;
  }
  /** Slider step is 5%, with explicit 0/50/100 shortcuts. */
  setManual(pct: number): number {
    this.manualPct = Math.round(clamp(pct, 0, 100) / 5) * 5;
    this.live = this.manualPct / 100;
    return this.manualPct;
  }
  useView(): void { this.manualPct = null; }
  reset(): void { this.live = .5; this.forward = null; this.manualPct = null; }
}
/** Stationarity requires a controllable, unobstructed frame: wall collision is not resting. */
export class Stillness {
  private seconds = 0;
  update(dt: number, speed: number, moveIntent: boolean, valid: boolean): number {
    if (!valid || moveIntent || !Number.isFinite(speed) || speed < 0 || speed >= .12 ||
      !Number.isFinite(dt) || dt <= 0 || dt > .25) this.seconds = 0;
    else this.seconds = Math.min(10, this.seconds + dt);
    return this.seconds + 1e-10;
  }
  reset(): void { this.seconds = 0; }
}
export function availableFocus(site: SoundSite, weather: Weather, minuteOfDay: number, tide: TideClass, beachOpen = false): SoundFocus[] {
  switch (site) {
    case 'N': return weather === 'wind' ? ['sea', 'pine', 'pebble', 'chime'] : ['sea', 'pine', 'pebble'];
    case 'F': return ['pine'];
    case 'W': return weather === 'wind' ? ['chime'] : [];
    case 'S': return minuteOfDay >= 18 * 60 && minuteOfDay < 22 * 60 ? ['cricket'] : [];
    case 'P': return !beachOpen ? [] : tide === 'low' ? ['wetStep', 'sea'] : tide === 'high' ? ['breaker', 'sea'] : ['sea'];
    default: return [];
  }
}
export function recommendedFocus(site: SoundSite, seaPct: number, available: readonly SoundFocus[]): SoundFocus | null {
  const suggested: SoundFocus | undefined = site === 'N' ? (seaPct <= 35 ? 'pine' : seaPct >= 65 ? 'pebble' : 'sea') : available[0];
  return suggested && available.includes(suggested) ? suggested : available[0] ?? null;
}
/** Automatic recommendations must dwell for 0.4 seconds; a direct selection wins until invalid. */
export class FocusChoice {
  private chosen: SoundFocus | null = null;
  private explicit = false;
  private candidate: SoundFocus | null = null;
  private seconds = 0;
  get focus(): SoundFocus | null { return this.chosen; }
  choose(focus: SoundFocus, available: readonly SoundFocus[]): boolean {
    if (!available.includes(focus)) return false;
    this.chosen = focus; this.explicit = true; this.seconds = 0; this.candidate = null;
    return true;
  }
  update(dt: number, site: SoundSite, seaPct: number, available: readonly SoundFocus[]): SoundFocus | null {
    if (this.chosen && !available.includes(this.chosen)) { this.chosen = null; this.explicit = false; }
    if (this.explicit) return this.chosen;
    const candidate = recommendedFocus(site, seaPct, available);
    if (!this.chosen) { this.chosen = candidate; this.candidate = null; this.seconds = 0; return this.chosen; }
    if (candidate === this.chosen) { this.candidate = null; this.seconds = 0; return this.chosen; }
    if (candidate !== this.candidate) { this.candidate = candidate; this.seconds = 0; }
    this.seconds += clamp(dt, 0, .25);
    if (this.seconds + 1e-10 >= .4) { this.chosen = candidate; this.candidate = null; this.seconds = 0; }
    return this.chosen;
  }
  reset(): void { this.chosen = null; this.explicit = false; this.candidate = null; this.seconds = 0; }
}
const uint32 = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
const inSites = ['N','F','W','S','P'] as const;
const weatherCodes = ['clear','mist','wind'] as const;
export function isSoundRecipe(value: unknown): value is SoundRecipe {
  if (!value || typeof value !== 'object') return false;
  const r = value as SoundRecipe;
  return r.audioVersion === 1 && uint32(r.seed) && inSites.includes(r.site) &&
    Object.prototype.hasOwnProperty.call(FOCUS_LABELS, r.focus) &&
    Number.isInteger(r.seaPct) && r.seaPct >= 0 && r.seaPct <= 100 &&
    Number.isInteger(r.levelMm) && Math.abs(r.levelMm) <= 100000 &&
    ['low','mid','high'].includes(r.tide) &&
    Number.isInteger(r.minuteOfDay) && r.minuteOfDay >= 0 && r.minuteOfDay < 1440 &&
    weatherCodes.includes(r.weather) &&
    availableFocus(r.site, r.weather, r.minuteOfDay, r.tide, true).includes(r.focus);
}
export interface RecipeInput {
  site: SoundSite;
  focus: SoundFocus;
  seaPct: number;
  level: number;
  minuteOfDay: number;
  weather: Weather;
  seed?: number;
}
function freshSeed(): number {
  try { return globalThis.crypto.getRandomValues(new Uint32Array(1))[0]; }
  catch { return Math.floor(Math.random() * 0x100000000); }
}
/** Freeze once, at the physical action's valid instant. classify before rounding mm. */
export function makeRecipe(input: RecipeInput): SoundRecipe | null {
  if (!Number.isFinite(input.level) || !Number.isFinite(input.minuteOfDay) || !Number.isFinite(input.seaPct)) return null;
  const recipe: SoundRecipe = {
    audioVersion: 1, seed: input.seed ?? freshSeed(), site: input.site, focus: input.focus,
    seaPct: Math.round(input.seaPct), tide: tideClass(input.level), levelMm: Math.round(input.level * 1000),
    minuteOfDay: Math.floor(input.minuteOfDay), weather: input.weather,
  };
  return isSoundRecipe(recipe) ? recipe : null;
}
