/**
 * Practice weather; only game time and game distances are used. DA-2 / DA-3 / DA-6.
 * No tide, movement, clock, settings, random API or real-world navigation data is consulted.
 */
export type SeaFogPhase = 'clear' | 'dawn' | 'route';

export interface SeaFogInput {
  enabled: boolean;
  time: number;
  clockOffset: number;
  /** Walking retains the existing local island mist; the tidal-flat fog is deferred. */
  boating: boolean;
  routeVisibility?: number | null;
  routeStrength?: number;
}

export interface SeaFogSample {
  active: boolean;
  phase: SeaFogPhase;
  /** Fade of the chosen fog event, 0..1. */
  strength: number;
  /** Peak visibility in game m; the actual far plane is blended with the region's normal distance. */
  visibility: number;
}

export interface FogRange {
  near: number;
  far: number;
}

const CLEAR: SeaFogSample = Object.freeze({
  active: false, phase: 'clear', strength: 0, visibility: Infinity,
});

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
function smooth(x: number): number {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
}

/** One stable daily peak, using the in-game day number, including the existing clock offset. */
export function dailyDawnVisibility(gameDay: number): number {
  let x = (Math.floor(gameDay) | 0) ^ 0x356f9b41;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  x = (x ^ (x >>> 15)) >>> 0;
  return 450 + (350 * x) / 0xffffffff;
}

/** 03:30–04:00 gathering, 04:00–06:30 settled, 06:30–07:30 clearing. */
export function dawnFogStrength(hour: number): number {
  if (!Number.isFinite(hour)) return 0;
  const h = ((hour % 24) + 24) % 24;
  if (h < 3.5 || h >= 7.5) return 0;
  if (h < 4) return smooth((h - 3.5) / 0.5);
  if (h <= 6.5) return 1;
  return smooth(7.5 - h);
}

/** Forecast from a safe seat, even when the walker is not in the offshore rendering mode. */
export function dawnFogClearTarget(time: number, clockOffset: number, enabled: boolean): number | null {
  const t = time + clockOffset;
  if (!enabled || dawnFogStrength(t) <= 0) return null;
  const target = Math.floor(t / 24) * 24 + 7.5 - clockOffset;
  return Number.isFinite(target) && target > time ? target : null;
}

/** A route may temporarily override the dawn event, without editing the clock or stored settings. */
export function sampleSeaFog(input: SeaFogInput): SeaFogSample {
  if (!input.enabled || !input.boating || !Number.isFinite(input.time + input.clockOffset)) return CLEAR;
  const t = input.time + input.clockOffset;
  const strength = dawnFogStrength(t);
  const dawn: SeaFogSample = strength > 0
    ? { active: true, phase: 'dawn', strength, visibility: dailyDawnVisibility(Math.floor(t / 24)) }
    : CLEAR;
  if (input.routeVisibility == null || !Number.isFinite(input.routeVisibility)) return dawn;
  const routeStrength = Number.isFinite(input.routeStrength) ? clamp01(input.routeStrength!) : 1;
  if (!routeStrength) return dawn;
  const route: SeaFogSample = {
    active: true, phase: 'route', strength: routeStrength,
    visibility: Math.min(250, Math.max(120, input.routeVisibility)),
  };
  // Avoid making an existing dawn fog clearer as a practice leg fades in. Select
  // the stronger of the two fog events (the canonical 0.56×3000 clear range is
  // used only to compare events; rendering resolves its own normal distances).
  const nominalFar = 1680;
  const fogFar = (fog: SeaFogSample): number => fog.active
    ? nominalFar + (fog.visibility - nominalFar) * fog.strength
    : nominalFar;
  return fogFar(route) <= fogFar(dawn) ? route : dawn;
}

/** Old village multiplier is preserved exactly; overlapping events never widen its range. */
export function resolveSeaFogRange(size: number, islandFactor: number, fog: SeaFogSample = CLEAR): FogRange {
  const f = Math.max(0.75, Math.min(1, islandFactor));
  const clearNear = size * 0.15, clearFar = size * 0.56;
  const island = { near: clearNear * f, far: clearFar * f };
  if (!fog.active || fog.strength <= 0) return island;
  const strength = clamp01(fog.strength);
  const seaNear = clearNear + (Math.min(clearNear, fog.visibility * 0.06) - clearNear) * strength;
  const seaFar = clearFar + (Math.min(clearFar, fog.visibility) - clearFar) * strength;
  return { near: Math.min(island.near, seaNear), far: Math.min(island.far, seaFar) };
}

/** Match the visibility fade of water and terrain for world-anchored name labels. */
export function seaFogLabelOpacity(distance: number, near: number, far: number, strength: number): number {
  if (strength <= 0 || !Number.isFinite(distance) || far <= near) return 1;
  // World labels previously remained visible even beyond the ordinary fog
  // range. Begin by fading those smoothly rather than flicking off all at once.
  return 1 - smooth(strength / .25) * smooth((distance - near) / (far - near));
}

/** Hide the artificial distant horizon first, and haze the sky most at sea level. */
export function seaFogSky(sample: SeaFogSample): { haze: number; horizon: number } {
  if (!sample.active || sample.strength <= 0) return { haze: 0, horizon: 1 };
  // Canonical visual strengths match the proposed 450 / 250 / 120 m studies.
  const v = sample.visibility;
  const peak = v > 450 ? 0.50 - 0.12 * clamp01((v - 450) / 350)
    : v > 250 ? 0.80 - 0.30 * (v - 250) / 200
    : 0.97 - 0.17 * clamp01((v - 120) / 130);
  return { haze: peak * sample.strength, horizon: 1 - smooth(sample.strength / 0.48) };
}
