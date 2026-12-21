import { level, rate, type TideModel } from '../tide';
import {
  PIER, type PierSite, type Berth, type Pose, type XZ, type HeightAt, type HarborPathBlocked,
  pierLocal, pierBoatCollision, maxBoatBottom, harborHullBlocked, boatAxes,
} from '../world/pier-plan';
import type { Support } from '../world/pier-surface';

export type Reason = 'approach' | 'ready' | 'slow' | 'align' | 'shallow' | 'height' | 'blocked' | 'noPath' | 'wait' | 'locked';
export interface Assessment {
  berth: Berth;
  reason: Reason;
  minDepth: number;
  heightGap: number;
  action: 'land' | 'board' | null;
  nextWindow: [number, number] | null;
}
export interface BoatCheckOptions {
  limit?: number;
  harborPathBlocked?: HarborPathBlocked;
  need?: number;
  allowShallowerEscape?: boolean;
  preferred?: Berth;
  /** Optional whole-hull structure checks, independent of pier/harbour lists. */
  bridgeBlocked?: (from: Pose, to: Pose, water: number) => boolean;
}
export const angleDifference = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export const berthHeightGap = (water: number) => PIER.DECK_Y - (water + PIER.DECK_ABOVE_WATER);
const EPS = 1e-6;

export function berthReady(berth: Berth, water: number): boolean {
  return berth.enabled && Number.isFinite(water) && water + EPS >= Math.max(berth.minWater,
    PIER.DECK_Y - PIER.DECK_ABOVE_WATER - (berth.ladder ? PIER.MAX_LADDER_GAP : PIER.MAX_DIRECT_GAP)) && water - EPS <= berth.maxWater;
}
function staticReason(berth: Berth, water: number): Reason {
  if (!berth.enabled) return berth.blockedReason ?? 'blocked';
  if (!Number.isFinite(water)) return 'shallow';
  if (water < berth.maxBottom + PIER.MIN_DEPTH - EPS) return 'shallow';
  const y = berthHeightGap(water);
  if (y < PIER.MIN_GAP - EPS || y > (berth.ladder ? PIER.MAX_LADDER_GAP : PIER.MAX_DIRECT_GAP) + EPS) return 'height';
  return 'ready';
}
function assessment(berth: Berth, reason: Reason, water: number, action: 'land' | 'board'): Assessment {
  return { berth, reason, minDepth: water - berth.dockBottom, heightGap: berthHeightGap(water),
    action: reason === 'ready' ? action : null, nextWindow: null };
}

export interface SweptBoatResult { pose: Pose; blocked: boolean }
export function sweptBoat(
  sites: readonly PierSite[], from: Pose, to: Pose, water: number, navHeight: HeightAt, opts: BoatCheckOptions = {},
): SweptBoatResult {
  const need = opts.need ?? .7;
  if (![from.x, from.z, from.h, to.x, to.z, to.h, water].every(Number.isFinite)) return { pose: from, blocked: true };
  const geometryOnly = need === -Infinity;
  const turn = angleDifference(to.h, from.h);
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  const steps = Math.max(1, Math.ceil(distance / .25), Math.ceil(Math.abs(turn) / (Math.PI / 60)));
  let last = from;
  const minDepth = (p: Pose): number => {
    if (geometryOnly) {
      const [b, q] = boatAxes(p.h);
      // The broad rectangle suffices for a structure-only path; check all
      // corners against the region and finite terrain plus the centre.
      for (const s of [-PIER.BOAT_HALF_LEN, PIER.BOAT_HALF_LEN]) for (const t of [-PIER.BOAT_HALF_WIDTH, PIER.BOAT_HALF_WIDTH]) {
        const x = p.x + b.x * s + q.x * t, z = p.z + b.z * s + q.z * t;
        if (Math.abs(x) > (opts.limit ?? Infinity) || Math.abs(z) > (opts.limit ?? Infinity) ||
            !Number.isFinite(navHeight(x, z))) return -Infinity;
      }
      return Number.isFinite(navHeight(p.x, p.z)) ? 0 : -Infinity;
    }
    const approximate = water - maxBoatBottom(p, navHeight, opts.limit);
    return Math.abs(approximate - need) <= .15 ? water - maxBoatBottom(p, navHeight, opts.limit, true) : approximate;
  };
  let previousDepth = minDepth(from);
  const hullR = Math.hypot(PIER.BOAT_HALF_LEN, PIER.BOAT_HALF_WIDTH);
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    const p = { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k, h: from.h + turn * k };
    const middle = { x: (last.x + p.x) / 2, z: (last.z + p.z) / 2, h: (last.h + p.h) / 2 };
    // Inflating the midpoint hull by half the translation and angular corner
    // travel encloses both endpoints and every intermediate pose.
    const pad = distance / steps / 2 + hullR * Math.abs(turn) / steps / 2;
    if (pierBoatCollision(sites, middle, pad) || harborHullBlocked(last, p, water, opts.harborPathBlocked) || opts.bridgeBlocked?.(last, p, water)) {
      return { pose: last, blocked: true };
    }
    const depth = minDepth(p);
    if (!Number.isFinite(depth) || (depth < need - EPS &&
        !(opts.allowShallowerEscape && depth >= previousDepth - EPS && depth >= minDepth(middle) - EPS))) {
      return { pose: last, blocked: true };
    }
    previousDepth = depth;
    last = p;
  }
  return { pose: last, blocked: false };
}

/** Candidates must be on the matching side and inside that berth's 8m area.
 * A two-metre hysteresis keeps a previously shown valid candidate stable. */
export function assessBerth(
  sites: readonly PierSite[], boat: Pose & { v: number }, water: number, navHeight: HeightAt, opts: BoatCheckOptions = {},
): Assessment | null {
  const nearby = sites.flatMap(site => {
    const { s, t } = pierLocal(site, boat.x, boat.z);
    return site.berths.filter(berth => berth.side * t > 0).map(berth => ({
      site, berth, s, t, dist: Math.hypot(boat.x - berth.boat.x, boat.z - berth.boat.z),
    })).filter(o => o.dist <= PIER.ACTION_R);
  }).sort((a, b) => a.dist - b.dist);
  if (!nearby.length) return null;
  const prev = nearby.find(o => opts.preferred?.pierId === o.berth.pierId && opts.preferred?.side === o.berth.side);
  const c = prev && prev.dist <= nearby[0].dist + 2 ? prev : nearby[0];
  const { site, berth, s, t } = c;
  let reason = staticReason(berth, water);
  if (reason === 'ready') {
    if (Math.abs(boat.v) > PIER.MAX_SPEED + EPS) reason = 'slow';
    else if (Math.abs(s - (site.len - PIER.BERTH_BACK)) > PIER.ALONG_TOL + EPS ||
        Math.abs(t - berth.side * PIER.BERTH_OFFSET) > PIER.ACROSS_TOL + EPS ||
        Math.abs(angleDifference(boat.h, berth.boat.h)) > PIER.HEADING_TOL + EPS) reason = 'align';
    else {
      const correction = sweptBoat(sites, boat, berth.boat, water, navHeight, { ...opts, need: PIER.MIN_DEPTH, allowShallowerEscape: false });
      if (correction.blocked) reason = 'blocked';
    }
  }
  return assessment(berth, reason, water, 'land');
}

/** Show guidance in the wider harbour area, without taking over the existing beach action.
 * The side of the closest candidate is preserved until the 65m release threshold. */
export function approachBerth(
  sites: readonly PierSite[], boat: XZ, water: number, preferred?: Berth,
): Assessment | null {
  const all = sites.flatMap(site => {
    const { s, t } = pierLocal(site, boat.x, boat.z);
    const distFromPier = Math.hypot(t, s - Math.max(0, Math.min(site.len, s)));
    return site.berths.map(berth => ({ berth, distFromPier,
      dist: Math.hypot(boat.x - berth.boat.x, boat.z - berth.boat.z) }));
  }).sort((a, b) => a.dist - b.dist);
  const prev = all.find(a => preferred?.pierId === a.berth.pierId && preferred.side === a.berth.side);
  const nearest = all.find(a => a.distFromPier <= PIER.APPROACH_R);
  const chosen = prev && prev.distFromPier <= PIER.APPROACH_RELEASE &&
    (!nearest || prev.dist <= nearest.dist + 2) ? prev : nearest;
  if (!chosen) return null;
  const status = staticReason(chosen.berth, water);
  return assessment(chosen.berth, status === 'ready' ? 'approach' : status, water, 'land');
}

export function assessReturn(site: PierSite, berth: Berth, person: XZ, support: Support, water: number): Assessment {
  const local = pierLocal(site, person.x, person.z);
  if (support.kind !== 'deck' || support.pierId !== berth.pierId || local.t * berth.side <= 0 ||
      Math.hypot(person.x - berth.foot.x, person.z - berth.foot.z) > PIER.BOARD_R) {
    return assessment(berth, 'align', water, 'board');
  }
  return assessment(berth, staticReason(berth, water), water, 'board');
}

/** Shared with the voyage card. Keep the same conservative between-sample allowance as an actual landing. */
export function fiveMinuteReady(berth: Berth, model: TideModel, t: number): boolean {
  // 30초 간격. 수위 변화율의 상계로 두 검사 시각 사이에서도 여유를 확보한다.
  const step = 1 / 120;
  const pad = model.terms.reduce((v, c) => v + Math.abs(c.amp * c.speed) * Math.PI / 180, 0) * step / 2;
  for (let i = 0; i <= 10; i++) {
    const w = level(model, t + i * step);
    if (!berthReady(berth, w - pad) || !berthReady(berth, w + pad)) return false;
  }
  return true;
}

const minute = 1 / 60;
/** Conservative minute-rounded windows. Include local extrema within intervals,
 * refine each boundary by bisection, and never claim a sub-minute-only window. */
export function nextBerthWindow(berth: Berth, model: TideModel, t: number): [number, number] | null {
  if (!berth.enabled || !Number.isFinite(t)) return null;
  const ready = (time: number) => berthReady(berth, level(model, time));
  const bisect = (a: number, b: number, startReady: boolean) => {
    for (let i = 0; i < 20; i++) {
      const m = (a + b) / 2;
      if (ready(m) === startReady) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  const rounded = (a: number, b: number): [number, number] | null => {
    const start = Math.ceil((a - EPS) * 60) / 60;
    const end = Math.floor((b + EPS) * 60) / 60;
    return end >= start && ready(start) && ready(end) ? [start, end] : null;
  };
  let prevT = t, prevReady = ready(t), open = prevReady ? t : null;
  for (let i = 1; i <= 16 * 24 * 12; i++) {
    const end = t + i / 12;
    const samples: number[] = [];
    if (rate(model, prevT) * rate(model, end) < 0) {
      let a = prevT, b = end;
      const positive = rate(model, a) > 0;
      for (let j = 0; j < 16; j++) {
        const m = (a + b) / 2;
        if ((rate(model, m) > 0) === positive) a = m;
        else b = m;
      }
      samples.push((a + b) / 2);
    }
    // The two threshold values may both be crossed in an interval; sampling
    // at one-minute spacing as well as extrema catches narrow usable windows.
    for (let k = 1; k <= 4; k++) samples.push(end - (5 - k) * minute);
    samples.push(end);
    for (const now of samples.sort((a, b) => a - b)) {
      const ok = ready(now);
      if (ok !== prevReady) {
        const cross = bisect(prevT, now, prevReady);
        if (ok) open = cross;
        else if (open !== null) {
          const w = rounded(open, cross);
          if (w) return w;
          open = null;
        }
      }
      prevT = now;
      prevReady = ok;
    }
  }
  return open !== null ? rounded(open, prevT) : null;
}

/** A landing requires at least five future game minutes of valid dock + exit. */
export function berthLandingWindow(berth: Berth, model: TideModel, t: number): boolean {
  return Array.from({ length: 11 }, (_, i) => berthReady(berth, level(model, t + i / 120))).every(Boolean);
}
