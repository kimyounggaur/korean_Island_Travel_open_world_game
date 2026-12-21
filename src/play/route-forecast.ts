import { level, type TideModel } from '../tide';
import type { Berth, PierSite } from '../world/pier-plan';
import { berthReady, fiveMinuteReady, nextBerthWindow } from './berthing';

/** Forecasts are examples measured on one route. They never change travel or boarding permissions. */
export interface RouteRequest {
  model: TideModel;
  t: number;
  comp: number;
  from: Berth;
  destination: PierSite;
  origin: PierSite;
  clearExit(berth: Berth, water: number): boolean;
}
export interface ReturnReading {
  stay: number;
  reboardAt: number;
  homeAt: number;
  reboard: boolean;
  home: boolean;
}
export interface TripReading {
  arrival: number;
  land: boolean;
  short: ReturnReading;
  long: ReturnReading;
}
export interface RouteReading {
  depart: boolean;
  normal: TripReading;
  slower: TripReading;
}

export function measuredPassage(from: string, to: string): boolean {
  return (from === 'ijak-pier' && to === 'soijak-pier') || (from === 'soijak-pier' && to === 'ijak-pier');
}

/** Evaluate on demand. Do not use the end of a later tide window to allow an earlier stay. */
export function routeForecast(q: RouteRequest): RouteReading | null {
  const { t, comp, model, from, destination, origin, clearExit } = q;
  if (!Number.isFinite(t) || !Number.isFinite(comp) || comp <= 0 || from.pierId !== origin.id ||
      !measuredPassage(origin.id, destination.id)) return null;
  const ready = (b: Berth, at: number) => {
    const water = level(model, at);
    return berthReady(b, water) && clearExit(b, water);
  };
  const landing = (b: Berth, at: number) => fiveMinuteReady(b, model, at) && ready(b, at);
  const passage = (seconds: number): TripReading => {
    const leg = seconds * comp / 3600;
    const arrival = t + leg;
    const berths = destination.berths.filter(b => landing(b, arrival))
      .map(b => ({ b, window: nextBerthWindow(b, model, arrival) }));
    const stayReading = (stay: number): ReturnReading => {
      const reboardAt = arrival + stay * comp / 3600;
      const homeAt = reboardAt + leg;
      // nextBerthWindow rounds the first valid minute up. Actual arrival was checked above.
      const firstMinute = Math.ceil((arrival - 1e-6) * 60) / 60;
      const reboard = berths.some(({b, window}) =>
        window && window[0] <= firstMinute && window[1] + 1e-9 >= reboardAt && ready(b, reboardAt));
      const home = reboard && origin.berths.some(b => landing(b, homeAt));
      return { stay, reboardAt, homeAt, reboard, home };
    };
    return { arrival, land: !!berths.length, short: stayReading(15), long: stayReading(60) };
  };
  return { depart: ready(from, t), normal: passage(65), slower: passage(85) };
}
