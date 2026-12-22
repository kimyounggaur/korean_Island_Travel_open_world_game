/**
 * Geometry shared by pier rendering, navigation and boarding. All lengths use
 * game metres; the caller has already applied Places.scale.
 */
import { bearingDir, headingFromBearing, type Pier } from './places';
import type { BridgeSafety } from './deokjeok-bridge';

export type XZ = { x: number; z: number };
export type Pose = XZ & { h: number };
export type Side = -1 | 1;
export type HeightAt = (x: number, z: number) => number;
export type HarborPathBlocked = (x0: number, z0: number, x1: number, z1: number, water: number) => boolean;
export interface PierRamp {
  length: number;
  farLeftY: number;
  farRightY: number;
  farCenterY: number;
  /** Ground waypoints in local pier coordinates to the verified inland area. */
  inlandPath: { s: number; t: number }[];
}
export interface Berth {
  pierId: string;
  side: Side;
  boat: Pose;
  foot: XZ;
  ladder: boolean;
  exit: Pose[];
  dockBottom: number;
  maxBottom: number;
  minWater: number;
  maxWater: number;
  enabled: boolean;
  blockedReason: 'blocked' | 'noPath' | null;
}
export interface PierSite {
  id: string;
  name: string;
  root: XZ;
  len: number;
  heading: number;
  forward: XZ;
  right: XZ;
  cardId: string | null;
  ramp: PierRamp | null;
  /** A game-only elevated connection from an interior deck seam to dry ground.
   * Separate from the measured/derived pier line and from the seabed. */
  access?: BridgeSafety;
  berths: Berth[];
  tidePost?: { s: number; t: number };
}

export const PIER = {
  DECK_Y: 5.1, DECK_HALF: 1.5, RAMP_HALF: 1.0, PERSON_R: 0.28,
  BERTH_OFFSET: 3.4, BERTH_BACK: 3.0,
  FOOT_OFFSET: 0.6, BOAT_HALF_LEN: 3.2, BOAT_HALF_WIDTH: 1.35,
  CLEARANCE: 0.15, DECK_ABOVE_WATER: 0.523, MIN_DEPTH: 0.95,
  APPROACH_R: 55, APPROACH_RELEASE: 65, ACTION_R: 8,
  ALONG_TOL: 0.75, ACROSS_TOL: 0.35, HEADING_TOL: Math.PI / 15,
  MAX_SPEED: 0.8, BOARD_R: 1.25, EXIT_LENGTH: 12,
  MAX_DIRECT_GAP: 1, MAX_LADDER_GAP: 2.5, MIN_GAP: -0.1,
  RAMP_MAX_SLOPE: 0.12, RAMP_MAX_CROSS: 0.10, RAMP_STEP: 0.12,
} as const;

export interface PierBuildOptions {
  limit?: number;
  blockedGround?: (x: number, z: number) => boolean;
  harborPathBlocked?: HarborPathBlocked;
  /** Maximum water at which the inland transition must remain dry. */
  highWater?: number;
}

const EPS = 1e-6;
const DOT = (a: XZ, b: XZ) => a.x * b.x + a.z * b.z;

export function pierPoint(site: PierSite, s: number, t: number): XZ {
  return { x: site.root.x + s * site.forward.x + t * site.right.x,
    z: site.root.z + s * site.forward.z + t * site.right.z };
}
export function pierLocal(site: PierSite, x: number, z: number): { s: number; t: number } {
  const p = { x: x - site.root.x, z: z - site.root.z };
  return { s: DOT(p, site.forward), t: DOT(p, site.right) };
}

/** Last metre has independent heights on its two land-side corners.
 * If the terrain is nonplanar, the final panel is split at the centre seam;
 * each half uses the near-right to far-left diagonal. Both render and walk use it. */
export function rampY(site: PierSite, s: number, t: number): number {
  const ramp = site.ramp;
  if (!ramp) return PIER.DECK_Y;
  const d = Math.max(0, Math.min(ramp.length, -s));
  const middle = ramp.length - 1;
  const near = PIER.DECK_Y + (ramp.farCenterY - PIER.DECK_Y) * middle / ramp.length;
  if (d <= middle) return PIER.DECK_Y + (near - PIER.DECK_Y) * d / middle;
  // A centre seam follows the scanned terrain edge instead of leaving the
  // middle plank below the actual terrain at a nonplanar shore.
  const across = Math.max(-1, Math.min(1, t / PIER.RAMP_HALF));
  const u = across < 0 ? across + 1 : across;
  const left = across < 0 ? ramp.farLeftY : ramp.farCenterY;
  const right = across < 0 ? ramp.farCenterY : ramp.farRightY;
  const v = d - middle;
  if (u + v <= 1) return near + (left - near) * v;
  return near * (1 - v) + left * (1 - u) + right * (u + v - 1);
}

const candidates: Record<string, number> = { 'ijak-pier': 3, 'soijak-pier': 6, 'seungbong-pier': 11, 'practice-pier': 12 };
const cardIds: Record<string, string> = { 'ijak-pier': 'daeijak', 'soijak-pier': 'soijak', 'seungbong-pier': 'seungbong' };

function findRamp(site: PierSite, surface: HeightAt, opts: PierBuildOptions): PierRamp | null {
  const sample = (s: number, t: number) => {
    const p = pierPoint(site, s, t);
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) > (opts.limit ?? Infinity) || opts.blockedGround?.(p.x, p.z)) return NaN;
    return surface(p.x, p.z);
  };
  const ds = Array.from({ length: 49 }, (_, i) => 2 + i * .25);
  const preferred = candidates[site.id];
  if (preferred !== undefined) {
    ds.splice(ds.indexOf(preferred), 1);
    ds.unshift(preferred);
  }
  const dryY = (opts.highWater ?? 4.0) + .1;
  for (const d of ds) {
    const groundL = sample(-d, -1), groundR = sample(-d, 1), groundC = sample(-d, 0);
    if (![groundL, groundR, groundC].every(Number.isFinite) ||
        Math.min(groundL, groundR, groundC) < dryY ||
        Math.abs(groundL - groundR) / 2 > PIER.RAMP_MAX_CROSS ||
        Math.abs((groundL + groundR) / 2 - groundC) > PIER.RAMP_STEP) continue;
    // A scanned shore edge can have a high spot between corner samples.
    // Fit a slope-limited lip above those samples, with no ground join step
    // greater than 0.12 m. This preserves the terrain and avoids a plank
    // slicing into it. Flat edges need no lift.
    let yl = Math.max(groundL, groundC - PIER.RAMP_MAX_CROSS, groundR - 2 * PIER.RAMP_MAX_CROSS);
    let yr = Math.max(groundR, groundC - PIER.RAMP_MAX_CROSS, groundL - 2 * PIER.RAMP_MAX_CROSS);
    let yc = Math.max(groundC, yl - PIER.RAMP_MAX_CROSS, yr - PIER.RAMP_MAX_CROSS);
    yl = Math.max(yl, yc - PIER.RAMP_MAX_CROSS);
    yr = Math.max(yr, yc - PIER.RAMP_MAX_CROSS);
    const edgeY = (t: number) => t < 0 ? yl + (yc - yl) * (t + 1) : yc + (yr - yc) * t;
    let lift = 0;
    for (let t = -1; t <= 1 + EPS; t += .25) lift = Math.max(lift, sample(-d, t) - edgeY(t));
    if (!Number.isFinite(lift)) continue;
    yl += lift; yr += lift; yc += lift;
    if (Math.max(yl - groundL, yr - groundR, yc - groundC) > PIER.RAMP_STEP ||
        Math.abs(yc - PIER.DECK_Y) / d > PIER.RAMP_MAX_SLOPE) continue;
    const ramp: PierRamp = { length: d, farLeftY: yl, farRightY: yr, farCenterY: yc, inlandPath: [] };
    const trial = { ...site, ramp };
    const near = rampY(trial, -(d - 1), 0);
    if (Math.max(Math.abs(yl - near), Math.abs(yr - near)) > PIER.RAMP_MAX_SLOPE + EPS) continue;
    let valid = true;
    for (let along = 0; along <= d + EPS && valid; along += .25) {
      for (let across = -1; across <= 1 + EPS; across += .25) {
        const h = sample(-along, across), y = rampY(trial, -along, across);
        if (!Number.isFinite(h) || h > y + .03 || (along >= d - EPS && Math.abs(h - y) > PIER.RAMP_STEP)) {
          valid = false; break;
        }
      }
    }
    // The corridor can bend around an existing building. Search a short
    // inland path with a clear 1.44 m width rather than moving valid assets.
    if (valid) {
      const path = inlandCorridor(trial, sample, dryY);
      if (path) return { ...ramp, inlandPath: path };
    }
  }
  return null;
}

/** Search a short, wide continuation from the ramp to at least two metres further inland.
 * A straight centreline is preferred by the queue order. A sideward detour
 * around a solid object is allowed only after all clearance samples pass. */
function inlandCorridor(site: PierSite, sample: (s: number, t: number) => number, dryY: number): PierRamp['inlandPath'] | null {
  const d = site.ramp!.length;
  for (const t of [-.72, -.48, -.24, 0, .24, .48, .72]) {
    const h = sample(-d, t);
    if (!Number.isFinite(h) || h < dryY || Math.abs(h - rampY(site, -d, t)) > PIER.RAMP_STEP) return null;
  }
  const width = 29, mid = 14;  // 7 m either side
  const n = 9;                // 2 m inland
  const seen = new Uint8Array(n * width);
  const open: { i: number; j: number; parent: number }[] = [{ i: 0, j: mid, parent: -1 }];
  const clear = (i: number, j: number): boolean => {
    const c = sample(-d - i * .25, (j - mid) * .5);
    if (!Number.isFinite(c) || c < dryY) return false;
    for (const r of [.36, .72]) for (let a = 0; a < 8; a++) {
      const s = -d - i * .25 + r * Math.cos(a * Math.PI / 4);
      const t = (j - mid) * .5 + r * Math.sin(a * Math.PI / 4);
      if (s > -d + EPS && Math.abs(t) <= .72) continue; // checked ramp
      const h = sample(s, t);
      if (!Number.isFinite(h) || h < dryY || Math.abs(h - c) > .85 * r + .1) return false;
    }
    return true;
  };
  if (!clear(0, mid)) return null;
  seen[mid] = 1;
  for (let k = 0; k < open.length; k++) {
    const { i, j } = open[k];
    if (i === n - 1) {
      const path: PierRamp['inlandPath'] = [];
      for (let now = k; now >= 0; now = open[now].parent) {
        path.push({ s: -d - open[now].i * .25, t: (open[now].j - mid) * .5 });
      }
      return path.reverse();
    }
    for (const [di, dj] of [[1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 0]]) {
      const u = i + di, v = j + dj;
      if (k === 0 && (di !== 1 || dj !== 0)) continue;
      if (u < 0 || u >= n || v < 0 || v >= width || seen[u * width + v]) continue;
      const step = Math.hypot(di * .25, dj * .5);
      const h0 = sample(-d - i * .25, (j - mid) * .5);
      const h1 = sample(-d - u * .25, (v - mid) * .5);
      if (Math.abs(h1 - h0) > 1.2 * step || !clear(u, v)) continue;
      // Check the swept middle disk as well between the half-metre lateral samples.
      if (!clear(i + di * .5, j + dj * .5)) continue;
      seen[u * width + v] = 1;
      open.push({ i: u, j: v, parent: k });
    }
  }
  return null;
}

type Footprint = { site: PierSite; s0: number; s1: number; t0: number; t1: number };
function footprints(site: PierSite): Footprint[] {
  const deck: Footprint = { site, s0: 0, s1: site.len, t0: -PIER.DECK_HALF, t1: PIER.DECK_HALF };
  const result = [deck];
  if (site.ramp) result.push({ site, s0: -site.ramp.length, s1: 0, t0: -PIER.RAMP_HALF, t1: PIER.RAMP_HALF });
  if (site.tidePost) {
    const { s, t } = site.tidePost;
    result.push({ site, s0: s - .1, s1: s + .1, t0: t - .1, t1: t + .1 });
  }
  // All potentially playable berth sides receive the same solid safety envelope.
  // It is harmlessly conservative if a side's decorative model is switched off.
  for (const side of [-1, 1] as const) for (const back of [1.85, 3, 4.1]) {
    const edge = PIER.DECK_HALF, outer = edge + (back === 3 ? .16 : .20);
    result.push({ site, s0: site.len - back - .34, s1: site.len - back + .34,
      t0: side < 0 ? -outer : edge, t1: side < 0 ? -edge : outer });
  }
  return result;
}

function localBoxContains(b: Footprint, s: number, t: number, margin = 0): boolean {
  return s >= b.s0 - margin && s <= b.s1 + margin && t >= b.t0 - margin && t <= b.t1 + margin;
}
export function pierContains(sites: readonly PierSite[], x: number, z: number, margin = 0): boolean {
  return sites.some(site => {
    const { s, t } = pierLocal(site, x, z);
    return footprints(site).some(b => localBoxContains(b, s, t, margin)) ||
      !!site.access && site.access.check({x,z,h:0},0,{halfLength:.01,halfWidth:.01,top:1,motion:0},margin)!=='clear';
  });
}
/** For beach landing candidate paths: no water-depth check and no teleport across a pier. */
export function segmentPierBlocked(sites: readonly PierSite[], from: XZ, to: XZ, margin = 0): boolean {
  for (const site of sites) {
    const h = Math.atan2(to.x-from.x,to.z-from.z);
    if (site.access && site.access.sweep({...from,h},{...to,h},0,{halfLength:.01+margin,halfWidth:.01+margin,top:1,motion:0}) !== 'clear') return true;
    const a = pierLocal(site, from.x, from.z), r = pierLocal(site, to.x, to.z);
    for (const b of footprints(site)) {
      let low = 0, high = 1;
      const clip = (v: number, d: number, mn: number, mx: number): boolean => {
        if (Math.abs(d) < EPS) return v >= mn && v <= mx;
        const u = (mn - v) / d, w = (mx - v) / d;
        low = Math.max(low, Math.min(u, w));
        high = Math.min(high, Math.max(u, w));
        return low <= high;
      };
      if (clip(a.s, r.s - a.s, b.s0 - margin, b.s1 + margin) &&
          clip(a.t, r.t - a.t, b.t0 - margin, b.t1 + margin)) return true;
    }
  }
  return false;
}

export function boatAxes(h: number): readonly [XZ, XZ] {
  const b = { x: Math.sin(h), z: Math.cos(h) };
  return [b, { x: -b.z, z: b.x }];
}
export function boatPoints(pose: Pose, dense = false): XZ[] {
  const [b, q] = boatAxes(pose.h);
  const out: XZ[] = [];
  const ss = dense ? Array.from({ length: 27 }, (_, i) => -PIER.BOAT_HALF_LEN + 2 * PIER.BOAT_HALF_LEN * i / 26) : [-3.2, -1.6, 0, 1.6, 3.2];
  const ts = dense ? Array.from({ length: 12 }, (_, i) => -PIER.BOAT_HALF_WIDTH + 2 * PIER.BOAT_HALF_WIDTH * i / 11) : [-1.35, 0, 1.35];
  for (const s of ss) for (const t of ts) out.push({ x: pose.x + b.x * s + q.x * t, z: pose.z + b.z * s + q.z * t });
  return out;
}

export function maxBoatBottom(pose: Pose, height: HeightAt, limit = Infinity, dense = false): number {
  let max = -Infinity;
  for (const p of boatPoints(pose, dense)) {
    if (Math.abs(p.x) > limit || Math.abs(p.z) > limit) return Infinity;
    const y = height(p.x, p.z);
    if (!Number.isFinite(y)) return Infinity;
    max = Math.max(max, y);
  }
  return max;
}

/** SAT on all four axes, inflating the obstacles by required clearance.
 * A swept test can supply a further angular/translation allowance. */
export function pierBoatCollision(sites: readonly PierSite[], pose: Pose, extraMargin = 0): boolean {
  const [b, q] = boatAxes(pose.h);
  for (const site of sites) {
    // No boats under the game-only connection. Include the enlarged form
    // envelope and swept-pad, independent of the underlying terrain.
    if (site.access && site.access.check(pose,0,{halfLength:4.15,halfWidth:2.05,top:3.8,motion:1},extraMargin)!=='clear') return true;
    const local = pierLocal(site, pose.x, pose.z);
    if (local.s < -(site.ramp?.length ?? 0) - 5 - extraMargin || local.s > site.len + 5 + extraMargin || Math.abs(local.t) > 7 + extraMargin) continue;
    for (const box of footprints(site)) {
      const center = pierPoint(site, (box.s0 + box.s1) / 2, (box.t0 + box.t1) / 2);
      const delta = { x: pose.x - center.x, z: pose.z - center.z };
      const halfS = (box.s1 - box.s0) / 2 + PIER.CLEARANCE + extraMargin;
      const halfT = (box.t1 - box.t0) / 2 + PIER.CLEARANCE + extraMargin;
      const separated = [site.forward, site.right, b, q].some(axis => {
        const bound = halfS * Math.abs(DOT(site.forward, axis)) + halfT * Math.abs(DOT(site.right, axis));
        const hull = PIER.BOAT_HALF_LEN * Math.abs(DOT(b, axis)) + PIER.BOAT_HALF_WIDTH * Math.abs(DOT(q, axis));
        return Math.abs(DOT(delta, axis)) >= bound + hull + EPS;
      });
      if (!separated) return true;
    }
  }
  return false;
}

/** Pair hull samples between successive poses to also catch existing harbor geometry. */
export function harborHullBlocked(from: Pose, to: Pose, water: number, blocked?: HarborPathBlocked): boolean {
  if (!blocked) return false;
  const a = boatPoints(from), b = boatPoints(to);
  return a.some((p, i) => blocked(p.x, p.z, b[i].x, b[i].z, water));
}

export function buildPierSites(
  piers: readonly Pier[], terrainSurface: HeightAt, navHeight: HeightAt, opts: PierBuildOptions = {},
): PierSite[] {
  const sites = piers.map(p => {
    const [x, z] = bearingDir(p.dirDeg);
    const site: PierSite = { id: p.id, name: p.name, root: { x: p.x, z: p.z }, len: p.len,
      heading: headingFromBearing(p.dirDeg), forward: { x, z }, right: { x: -z, z: x },
      cardId: cardIds[p.id] ?? null, ramp: null, berths: [] };
    site.ramp = p.len >= 6 ? findRamp(site, terrainSurface, opts) : null;
    if (site.ramp) for (const t of [2, -2]) {
      const point = pierPoint(site, 1, t), y = terrainSurface(point.x, point.z);
      if (y > -4.85 && y < 4.8 && !opts.blockedGround?.(point.x, point.z)) {
        site.tidePost = { s: 1, t };
        break;
      }
    }
    return site;
  });
  for (const site of sites) for (const side of [-1, 1] as const) {
    const along = site.len - PIER.BERTH_BACK;
    const boat = { ...pierPoint(site, along, side * PIER.BERTH_OFFSET), h: site.heading };
    const foot = pierPoint(site, along, side * PIER.FOOT_OFFSET);
    const exit = Array.from({ length: 49 }, (_, i): Pose => ({
      ...pierPoint(site, along + i * .25, side * PIER.BERTH_OFFSET), h: site.heading,
    }));
    // Check all fine samples once. At runtime only compare tide against the
    // cached height limits unless the player is actively aligning the hull.
    const dockBottom = maxBoatBottom(boat, navHeight, opts.limit, true);
    const maxBottom = Math.max(...exit.map(pose => maxBoatBottom(pose, navHeight, opts.limit, true)));
    const minWater = Math.max(maxBottom + PIER.MIN_DEPTH, PIER.DECK_Y - PIER.DECK_ABOVE_WATER - PIER.MAX_LADDER_GAP);
    const maxWater = PIER.DECK_Y - PIER.DECK_ABOVE_WATER - PIER.MIN_GAP;
    const highWater = Math.min(maxWater, opts.highWater ?? 4.03);
    const collides = exit.some((pose, i) => pierBoatCollision(sites, pose) ||
      (i > 0 && harborHullBlocked(exit[i - 1], pose, highWater, opts.harborPathBlocked)));
    const blockedReason = !site.ramp ? 'noPath' : (collides || !Number.isFinite(maxBottom) || minWater > highWater) ? 'blocked' : null;
    site.berths.push({ pierId: site.id, side, boat, foot, ladder: true, exit, dockBottom, maxBottom,
      minWater, maxWater, enabled: !blockedReason, blockedReason });
  }
  return sites;
}
