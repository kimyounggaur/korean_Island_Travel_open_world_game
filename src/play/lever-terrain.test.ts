/** 실제 배포 지형과 PlaySession으로 레버 접근을 정지된 물때에서 재현한다. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_REGION, pickTidePlaces } from '../data/regions';
import { StampBook } from '../journal/stamps';
import { PROTOTYPE_MODEL, nextExtreme, type TideModel } from '../tide';
import type { TideFile } from '../tide/tide-file';
import { BOAT_T } from '../ui/texts';
import { makeHarbor } from '../world/harbor';
import { Heightfield, decodeU16, type HeightfieldMeta } from '../world/heightfield';
import { isNoLanding, toGamePlaces, type Places } from '../world/places';
import { DRAFT, DRY_DEPTH, stepBoat } from './boat';
import { GameClock } from './clock';
import { formatKnots, Lever, type LeverStep } from './lever';
import { BOAT_LIMIT_FRAC, PlaySession, type PlayEvents } from './session';
import { WALK } from './walk';

const dt = 1 / 60;
const terrainPath = `public/terrain/${DEFAULT_REGION.terrain}`;
const meta = JSON.parse(readFileSync(terrainPath + '.json', 'utf8')) as HeightfieldMeta;
const raw = readFileSync(terrainPath + '.u16');
const field = new Heightfield(meta, decodeU16(new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), meta.hmin, meta.hmax));
const places = toGamePlaces(JSON.parse(readFileSync(terrainPath + '.places.json', 'utf8')) as Places, meta.scale);
const harbor = makeHarbor(places, (x, z) => field.heightAt(x, z));
const { bar: foundBar, road } = pickTidePlaces(meta.sandbars, DEFAULT_REGION);
if (!foundBar) throw new Error('풀등을 찾을 수 없습니다.');
const bar = foundBar;
const tideFile = existsSync('src/data/tide.json') ? JSON.parse(readFileSync('src/data/tide.json', 'utf8')) as TideFile : undefined;
const tideModel = tideFile?.model ?? PROTOTYPE_MODEL;
const low = nextExtreme(tideModel, 1.13, 'low');
if (low === null) throw new Error('저조 시각을 찾을 수 없습니다.');

function session(model = tideModel, t = low!) {
  const alerts: string[] = [];
  const events: PlayEvents = {
    toast: (m) => { alerts.push(m); }, tone: () => undefined,
    warn: () => undefined, missed: () => undefined,
  };
  const s = new PlaySession({
    model, clock: new GameClock(t, 0, tideFile?.clockOffset ?? 7 - 1.13),
    heightAt: harbor.heightAt, size: field.size, bar, road,
    noLanding: (x, z) => isNoLanding(places.noLanding, x, z) || harbor.keepOut(x, z),
    gate: harbor.empty ? undefined : (x0, z0, x1, z1) => harbor.walkGate(x0, z0, x1, z1),
    pathBlocked: harbor.empty ? undefined : (x0, z0, x1, z1, lv) => harbor.boatPathBlocked(x0, z0, x1, z1, lv),
    structureNear: harbor.empty ? undefined : (x, z, r) => harbor.near(x, z, r),
    stamps: new StampBook(), events,
  });
  s.refresh();
  return { s, alerts };
}

const degrees = Array.from({ length: 24 }, (_, i) => i * 15);
const compared = [60, 75, 90, 105, 120, 135, 225, 240];
const limit = field.size * BOAT_LIMIT_FRAC;
const radial = (angle: number, r: number) => ({
  x: bar.x + Math.cos(angle * Math.PI / 180) * r,
  z: bar.z + Math.sin(angle * Math.PI / 180) * r,
});
const inBounds = ({ x, z }: { x: number; z: number }) => Math.max(Math.abs(x), Math.abs(z)) <= limit;
const radius = (s: PlaySession) => Math.hypot(s.boat.x - bar.x, s.boat.z - bar.z);

type Zone = {
  angle: number;
  dryEdge: number;
  inner: number;
  outer: number;
  width: number;
  clear120: boolean;
};

/** 풀등에 이어진 첫 마른 땅과 첫 떠 있는 배의 경계를 0.5 m 간격으로 찾는다. */
function findZones(s: PlaySession): Zone[] {
  const zones: Zone[] = [];
  if (s.depthAt(bar.x, bar.z) >= DRY_DEPTH) return zones;
  for (const angle of degrees) {
    let dryEdge = NaN;
    let inner = NaN;
    let outer = NaN;
    let clear120 = true;
    let foundDry = false;
    for (let r = 0; r <= field.size * 1.5; r += 0.5) {
      const p = radial(angle, r);
      if (!inBounds(p)) break;
      const depth = s.depthAt(p.x, p.z);
      if (!foundDry && depth < DRY_DEPTH) foundDry = true;
      if (!foundDry) continue;
      if (depth < DRY_DEPTH) dryEdge = r;
      if (depth < DRAFT) continue;
      inner = r;
      break;
    }
    if (!Number.isFinite(inner)) continue;
    for (let r = inner; r <= field.size * 1.5; r += 0.5) {
      const p = radial(angle, r);
      if (!inBounds(p)) break;
      s.reset({ ...p, h: Math.atan2(bar.x - p.x, bar.z - p.z) });
      if (s.depthAt(p.x, p.z) < DRAFT || s.evalAct() !== 'land') break;
      outer = r;
    }
    if (!Number.isFinite(outer)) continue;
    for (let r = outer; r <= outer + 120; r += 0.5) {
      const p = radial(angle, r);
      if (!inBounds(p) || s.depthAt(p.x, p.z) < DRAFT) {
        clear120 = false;
        break;
      }
    }
    zones.push({ angle, dryEdge, inner, outer, width: outer - inner, clear120 });
  }
  return zones;
}

type CaseName = 'A' | 'A2' | 'B' | 'B2' | 'C' | 'D' | 'D2' | 'E' | 'F';
type ApproachMetrics = {
  angle: number;
  name: CaseName;
  bumps: number;
  shallowWarnings: number;
  entry: number | null;
  firstLand: number | null;
  landAfterEntry: number | null;
  travel: number;
  travelDistance: number;
  switches: { seconds: number; distanceFromBoundary: number; step: LeverStep; speed: number }[];
  speed: number;
  lastAct: string | null;
  step: LeverStep;
  fastAtEntry: boolean;
};
function approach(zone: Zone, name: CaseName): { s: PlaySession; lever: Lever; result: ApproachMetrics } {
  const { s, alerts } = session();
  const start = radial(zone.angle, zone.outer + 120);
  s.reset({ ...start, h: Math.atan2(bar.x - start.x, bar.z - start.z) });
  const lever = new Lever();
  lever.set(['D', 'D2', 'E', 'F'].includes(name) ? 3 : 2);
  let bumps = 0;
  let entry: number | null = null;
  let firstLand: number | null = null;
  let fastAtEntry = false;
  let time = 0;
  const threshold = name === 'B2' ? 5 : name === 'D2' ? 11 : 0;
  const neutralAtDistance = ['A', 'B', 'B2', 'D', 'D2'].includes(name);
  const neutralAtBounce = ['A2', 'C', 'E'].includes(name);
  const distance = () => radius(s) - zone.outer;
  const switches: ApproachMetrics['switches'] = [];
  let travelDistance = 0;
  const changeStep = (step: LeverStep, seconds: number) => {
    if (lever.set(step)) switches.push({ seconds, distanceFromBoundary: distance(), step, speed: s.boat.v });
  };
  for (let n = 0; n < 3000; n++) {
    const dist = distance();
    if ((name === 'A' || name === 'A2') && lever.step === 2 && dist <= 30) changeStep(1, n * dt);
    if (neutralAtDistance && dist <= threshold) changeStep(0, n * dt);
    // 반동의 실제 반환값은 같은 걸음·같은 지형으로 별도 복제한 배에서 관측한다.
    // 시험에서만 복제하며 실제 세션의 위치나 속도를 변경하지 않는다.
    const copy = { ...s.boat };
    const before = { x: copy.x, z: copy.z };
    const input = { x: 0, y: lever.y() };
    const { bounced } = stepBoat(copy, input, dt, s.depthAt, limit);
    s.update(dt, input, 0);
    if (copy.x !== s.boat.x || copy.z !== s.boat.z || copy.v !== s.boat.v) {
      throw new Error('배 계산과 세션의 이동 결과가 다릅니다.');
    }
    travelDistance += Math.hypot(s.boat.x - before.x, s.boat.z - before.z);
    time = (n + 1) * dt;
    if (bounced) {
      bumps++;
      if (neutralAtBounce) changeStep(0, time);
    }
    if (entry === null && distance() <= 0) {
      entry = time;
      fastAtEntry = s.tooFastToLand();
    }
    if (entry !== null && firstLand === null && s.evalAct() === 'land') {
      firstLand = time;
      if (name !== 'F') break;
    }
  }
  return {
    s, lever,
    result: {
      angle: zone.angle, name, bumps, shallowWarnings: alerts.filter((m) => m === BOAT_T.shallow || m === BOAT_T.breakwater).length,
      entry, firstLand, landAfterEntry: entry !== null && firstLand !== null ? firstLand - entry : null,
      travel: time, travelDistance, switches, speed: s.boat.v, lastAct: s.evalAct(), step: lever.step, fastAtEntry,
    },
  };
}

function walkAndBoard(s: PlaySession): void {
  expect(s.doAct()).toBe('land');
  expect(s.mode).toBe('walk');
  const original = { ...s.pl };
  // 실제로 닻을 내린 배 쪽을 보며 걷는다. 물가에 닿을 때까지 최대 20초.
  for (let i = 0; i < 1200; i++) {
    const yaw = Math.atan2(s.boat.x - s.pl.x, s.boat.z - s.pl.z);
    s.update(dt, { x: 0, y: 1 }, yaw - s.pl.yaw);
    if (Math.hypot(s.pl.x - original.x, s.pl.z - original.z) >= 0.1 && s.evalAct() === 'board') break;
  }
  expect(Math.hypot(s.pl.x - original.x, s.pl.z - original.z)).toBeGreaterThanOrEqual(0.1);
  expect(s.evalAct()).toBe('board');
  expect(s.doAct()).toBe('board');
  expect(s.mode).toBe('boat');
  expect(s.boat.v).toBe(0);
}

describe('풀등 실제 지형 · 레버 접근', () => {
  const zones = findZones(session().s);
  function majorZone(): Zone {
    const first = zones.find((z) => z.clear120 && z.width >= 9);
    if (!first) throw new Error('폭 9 m 이상이며 120 m 접근 해로가 있는 하선 구역 없음');
    return first;
  }

  it('물높이에 따른 하선 구역을 기록하고 8방향을 빠짐없이 찾는다', () => {
    const { s } = session();
    const otherLevels: TideModel[] = [
      { z0: bar.crest - 1, terms: [] },
      { z0: bar.crest - 0.3, terms: [] },
    ];
    const other = otherLevels.map((m) => ({ lv: m.z0, count: findZones(session(m, 0).s).length }));
    console.info('L4 geometry', JSON.stringify({ time: low, lv: s.lv, zones, other }));
    expect(majorZone().width).toBeGreaterThanOrEqual(9);
    expect(compared.filter((a) => zones.some((z) => z.angle === a && z.clear120))).toEqual(compared);
    expect(other[0].count).toBeLessThanOrEqual(zones.length);
    expect(other[1].count).toBe(0);
  }, 120_000);

  it('8방향의 A~F와 추가 전환 시나리오를 같은 입력 조건으로 검증한다', () => {
    const rows: ApproachMetrics[] = [];
    for (const angle of compared) {
      const z = zones.find((q) => q.angle === angle && q.clear120);
      if (!z) throw new Error(`비교 방향 ${angle}°에서 해로를 찾지 못했습니다.`);
      for (const name of ['A', 'A2', 'B', 'B2', 'C', 'D', 'D2', 'E', 'F'] as const) rows.push(approach(z, name).result);
    }
    console.info('L4 approaches', JSON.stringify(rows));
    expect(rows.length).toBe(72);
    for (const r of rows) {
      expect(r.entry, JSON.stringify(r)).not.toBeNull();
      expect(r.landAfterEntry, JSON.stringify(r)).not.toBeNull();
      expect(r.lastAct, JSON.stringify(r)).toBe('land');
      expect(Math.abs(r.speed), JSON.stringify(r)).toBeLessThan(WALK.landSpeed);
      if (r.name === 'A') {
        expect(r.bumps).toBe(0);
        expect(r.landAfterEntry!).toBeLessThanOrEqual(2);
        expect(r.landAfterEntry!).toBeCloseTo(0.23, 1);
        expect(r.switches.map((x) => x.step)).toEqual([1, 0]);
        expect(r.switches[0].distanceFromBoundary).toBeGreaterThanOrEqual(29.9);
        expect(r.switches[0].distanceFromBoundary).toBeLessThanOrEqual(30);
        expect(r.switches[1].distanceFromBoundary).toBeGreaterThanOrEqual(-0.1);
        expect(r.switches[1].distanceFromBoundary).toBeLessThanOrEqual(0);
      }
      if (r.name === 'A2' || r.name === 'C' || r.name === 'E') {
        expect(r.bumps).toBe(1);
        expect(r.step).toBe(0);
      }
      if (r.name === 'A2') expect(r.fastAtEntry).toBe(true);
      if (r.name === 'B') expect(r.landAfterEntry!).toBeCloseTo(1.48, 1);
      if (r.name === 'B2' || r.name === 'D2') {
        expect(r.bumps).toBe(0);
        expect(r.landAfterEntry!).toBeLessThanOrEqual(0.1);
      }
      if (r.name === 'F') {
        expect(r.travel).toBe(50);
        expect(r.bumps).toBeGreaterThan(0);
        expect(r.shallowWarnings).toBeGreaterThan(0);
        expect(r.step).toBe(3);
      }
    }
  }, 120_000);

  it('첫 접근 가능 방향에서 정상 감속 후 하선·보행·재승선이 된다', () => {
    const { s, lever, result } = approach(majorZone(), 'A');
    expect(result.bumps).toBe(0);
    expect(result.landAfterEntry!).toBeLessThanOrEqual(2);
    expect(lever.step).toBe(0);
    walkAndBoard(s);
    expect(lever.step).toBe(0);
  });


  it('같은 실제 하선 지형에서 같은 4.3 kn 표시라도 하선 여부는 원래 속도로 판단한다', () => {
    const { s } = session();
    const zone = majorZone();
    const point = radial(zone.angle, (zone.inner + zone.outer) / 2);
    s.reset({ ...point, h: Math.atan2(bar.x - point.x, bar.z - point.z) });
    s.boat.v = 2.19;
    expect(formatKnots(s.boat.v)).toBe('4.3');
    expect(s.evalAct()).toBe('land');
    expect(s.tooFastToLand()).toBe(false);
    s.boat.v = 2.20;
    expect(formatKnots(s.boat.v)).toBe('4.3');
    expect(s.evalAct()).toBeNull();
    expect(s.tooFastToLand()).toBe(true);
  });

  it('같은 해로에서 기본 전진 입력을 놓아도 하선·보행·재승선이 된다', () => {
    const zone = majorZone();
    const { s } = session();
    const start = radial(zone.angle, zone.outer + 120);
    s.reset({ ...start, h: Math.atan2(bar.x - start.x, bar.z - start.z) });
    let released = false;
    for (let n = 0; n < 3000; n++) {
      if (radius(s) <= zone.outer + 11) released = true;
      s.update(dt, { x: 0, y: released ? 0 : 1 }, 0);
      if (released && s.evalAct() === 'land') break;
    }
    expect(released).toBe(true);
    walkAndBoard(s);
  });
});
