import { level, nextCrossing, type TideModel } from '../tide';
import { nextBerthWindow } from '../play/berthing';
import type { PierSite } from '../world/pier-plan';

export type Today =
  | { kind: 'now'; at?: number; until?: number }
  | { kind: 'later'; at: number; until?: number }
  | { kind: 'none' };

export function barToday(model: TideModel, t: number, crest: number | null | undefined): Today {
  if (!Number.isFinite(t) || crest === null || crest === undefined || !Number.isFinite(crest)) return { kind: 'none' };
  if (level(model, t) < crest) return { kind: 'now' };
  // Same crossing and next-minute check as the tide-card exposure line.
  const emerge = nextCrossing(model, t, crest, false);
  if (emerge !== null && level(model, emerge + 1/60) < crest) return { kind: 'later', at: emerge };
  return { kind: 'none' };
}

const NORMAL_SECONDS = 65;
const SLOW_SECONDS = 85;
const MINUTE = 1/60;
const LANDING_MARGIN = 5*MINUTE;
const EPS = 1e-8;
type Span = readonly [number, number];

/** The projected range covers both measured crossing speeds and the existing landing margin. */
export function departureWindow(origin: Span, destination: Span, comp: number): [number, number] | null {
  if (!Number.isFinite(comp) || comp <= 0 || !origin.every(Number.isFinite) || !destination.every(Number.isFinite)) return null;
  const start = Math.max(origin[0], destination[0] - NORMAL_SECONDS * comp / 3600);
  const end = Math.min(origin[1], destination[1] - SLOW_SECONDS * comp / 3600 - LANDING_MARGIN);
  return end + EPS >= start ? [start, end] : null;
}

/** Iterate the real berth windows on the same horizon the game's berth forecast uses.
 * Pair windows for one seat at each pier; do not bridge a closure between seats.
 */
export function compassToday(model: TideModel, t: number, comp: number, origin?: PierSite | null, destination?: PierSite | null): Today {
  if (!Number.isFinite(t) || !Number.isFinite(comp) || comp <= 0 || origin?.id !== 'ijak-pier' || destination?.id !== 'soijak-pier') return { kind: 'none' };
  const normal = NORMAL_SECONDS * comp / 3600;
  const horizon = t + 16*24;
  const found: { span: [number, number] | null } = { span: null };
  // Query slightly before t (and before estimated arrival) so rounding an
  // already-open window does not turn "now" into a one-minute wait.
  const consider = (result: [number, number]) => {
    if (result[1] + EPS < t || result[0] > horizon) return;
    const earliest = Math.max(t, result[0]);
    const best = found.span;
    if (!best || earliest < Math.max(t, best[0]) - EPS ||
        (Math.abs(earliest - Math.max(t,best[0])) <= EPS && result[1] > best[1])) found.span = result;
  };
  for (const from of origin.berths.filter(b => b.enabled)) {
    for (const to of destination.berths.filter(b => b.enabled)) {
      let originAt = t - MINUTE;
      while (originAt <= horizon) {
        const ow = nextBerthWindow(from, model, originAt);
        if (!ow || ow[0] > horizon || (found.span && ow[0] > Math.max(t,found.span[0]))) break;
        let destinationAt = Math.max(t, ow[0]) + normal - MINUTE;
        while (destinationAt <= ow[1] + normal + MINUTE) {
          const dw = nextBerthWindow(to, model, destinationAt);
          if (!dw || dw[0] - normal > ow[1] + EPS) break;
          const match = departureWindow(ow, dw, comp);
          if (match) consider(match);
          if (match && match[1] >= t) break;
          destinationAt = Math.max(destinationAt + MINUTE, dw[1] + MINUTE);
        }
        if (found.span && Math.max(t,found.span[0]) <= ow[1]) break;
        originAt = Math.max(originAt + MINUTE, ow[1] + MINUTE);
      }
    }
  }
  const best = found.span;
  if (!best) return { kind: 'none' };
  // Keep the actual game-time range; the UI formats the clock with its local offset.
  const [at, until] = best;
  return at <= t + EPS ? { kind: 'now', at, until } : { kind: 'later', at, until };
}
