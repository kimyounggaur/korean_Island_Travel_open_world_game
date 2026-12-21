import type { RouteDeps } from '../ijak/route-hints';
import { assessReturn, berthReady, nextBerthWindow } from '../play/berthing';
import { routeForecast, type ReturnReading } from '../play/route-forecast';
import { level } from '../tide';
import type { Berth, PierSite } from '../world/pier-plan';
import { sideName } from './pier-hud';
import { ROUTE_T as T } from './texts';

interface ForecastLine { label?: string; text: string }
export function compareTrips(normal: boolean, slower: boolean): string {
  return normal ? (slower ? T.good : T.normalOnly) : (slower ? T.slowerOnly : T.retry);
}

/** This helper reads one fixed game time, never the temporary observation clock. */
export function forecastCopy({play, clock, model, sites}: Omit<RouteDeps, 'onRead'>, target: PierSite): ForecastLine[] {
  const { t, comp, clockOffset } = clock;
  const lines: ForecastLine[] = [{text: T.now(clock.clockText(), comp)}];
  if (clock.skipping || !Number.isFinite(t) || !Number.isFinite(comp) || !(comp > 0)) return [...lines, { text:T.retry }];
  const time = (at: number): string => {
    const days = Math.floor((at + clockOffset) / 24) - Math.floor((t + clockOffset) / 24);
    const text = clock.clockText(at + 1e-9);
    return days > 0 ? T.day(days,text) : text;
  };
  const windows = (berths: readonly Berth[]) => {
    const available = berths.flatMap(b => {
      const slot = nextBerthWindow(b, model, t);
      return slot ? [T.window(sideName(b.side),time(slot[0]),time(slot[1]))] : [];
    });
    return available.join('\n') || T.noWindow;
  };
  const from = play.mooring?.berth;
  const origin = from && sites.find(s => s.id === from.pierId);
  const water = level(model, t);
  const clearExit = (b: Berth, w: number) => play.clearDeparture(b, w);
  const mayLeave = !!from && berthReady(from,water) && clearExit(from,water);
  if (from && origin) {
    const ladder = assessReturn(origin,from,play.pl,play.walkSupport,water).action === 'board';
    lines.push({ label:T.here, text: (mayLeave ? (ladder ? T.ready : T.toLadder) : T.departLater) + '\n' + windows([from]) });
  } else lines.push({ label:T.here, text: play.mode === 'boat' ? T.afloat : T.beach });
  // A boat somewhere at sea has no known route length. Never infer it from its hidden coordinates.
  const trip = from && origin && mayLeave && routeForecast({ model,t,comp,from,origin,destination:target,clearExit });
  if (!trip || !trip.depart) {
    lines.push({label:target.name, text:windows(target.berths) + '\n' + T.unknown});
    return lines;
  }
  const { normal, slower } = trip;
  lines.push({ label:T.there, text:T.arrive(time(normal.arrival),time(slower.arrival)) +
    ' ' + compareTrips(normal.land, slower.land) });
  if (!normal.land && !slower.land) {
    lines.push({label:target.name, text:windows(target.berths) + '\n' + T.unknown});
    return lines;
  }
  const showTimes = (r: ReturnReading, delayed: boolean) =>
    r.reboard ? T.reboard(time(r.reboardAt),r.home ? time(r.homeAt) : null,delayed) : '';
  const compare = (key: 'short' | 'long') => {
    const a = normal[key], b = slower[key];
    const summary = (key === 'short' ? T.short : T.long) + ' · ' + compareTrips(a.home,b.home);
    return [summary,showTimes(a,false),showTimes(b,true)].filter(Boolean).join('\n');
  };
  lines.push({ label:T.return, text:[compare('short'),compare('long')].join('\n\n') });
  const stops = [normal.short,normal.long,slower.short,slower.long];
  if (stops.some(r => r.reboard && !r.home)) lines.push({text:T.returnCaution});
  if ([normal,slower].some(leg => leg.land && (!leg.short.reboard || !leg.long.reboard))) {
    lines.push({text:T.stopCaution});
  }
  lines.push({text:T.caution});
  return lines;
}
