import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { surfaceHeight } from '../render/coastal-grid';
import { buildPierSites, pierPoint, PIER, type XZ } from '../world/pier-plan';
import { walkSupport, type Support } from '../world/pier-surface';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { distToSegment, isNoLanding, toGamePlaces, type Places } from '../world/places';
import { makeHarbor, ShelterShape } from '../world/harbor';
import { PROTOTYPE_MODEL } from '../tide';
import { stepWalk, WALK } from '../play/walk';
import { buildIjakLayout, isDryPoint, segmentLength, type IjakPoint } from './layout';
import { Raycaster, Vector3 } from 'three';
import { DRAFT } from '../play/boat';
import { IjakScene } from '../render/ijak-scene';
import { SoijakScene } from '../render/soijak-scene';
import { buildSoijakLayout } from '../soijak/layout';
import { buildLoopSpots, seatWalk } from './spots';
import { RESIDENTS, residentTarget } from './residents';
import { makeTargets } from '../village/hints';

const meta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8')) as HeightfieldMeta;
const raw = readFileSync('public/terrain/ijak.u16');
const hf = new Heightfield(meta, decodeU16(new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), meta.hmin, meta.hmax));
const gp = toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8')) as Places, meta.scale);
const hAt = (x: number, z: number) => hf.heightAt(x, z);
const harbor = makeHarbor(gp, hAt);
const surface = (x: number, z: number) => Math.max(surfaceHeight(hAt, hf.size, hf.size / (hf.n - 1), x, z), harbor.raisedAt(x, z));
const high = PROTOTYPE_MODEL.z0 + PROTOTYPE_MODEL.terms.reduce((sum, c) => sum + Math.abs(c.amp), 0);
const blocked = (x: number, z: number) => isNoLanding(gp.noLanding, x, z) || harbor.keepOut(x, z);
const sites = buildPierSites(gp.piers, surface, harbor.heightAt, {
  limit: meta.size * .47, highWater: high, blockedGround: blocked, harborPathBlocked: harbor.boatPathBlocked,
});
const site = sites.find(p => p.id === 'ijak-pier')!;
const layout = buildIjakLayout(site, surface, high, blocked, harbor.walkGate, harbor.heightAt)!;

/** 게임의 지지면 판정과 보행 속도·수심 판정을 이용해 실제 경로의 초기 걸음부터 확인한다. */
function travel(path: readonly XZ[], initSupport: Support, water: number): Support {
  const walker = { ...path[0], yaw: 0 };
  let support = initSupport;
  for (let k = 1; k < path.length; k++) {
    const end = path[k];
    let d = segmentLength(walker, end);
    for (let i = 0; d > 1e-5 && i < 20000; i++) {
      const old = { x: walker.x, z: walker.z };
      const v: [number, number] = [(end.x - walker.x) / d, (end.z - walker.z) / d];
      let next: Support | null = support;
      const r = stepWalk(walker, v, Math.min(.05, d / WALK.speed), (x, z) => {
        if (x === old.x && z === old.z) return water - support.y;
        next = walkSupport(sites, surface, support, old, { x, z });
        return next ? water - next.y : Infinity;
      });
      if (!r.moved || !next || harbor.walkGate(old.x, old.z, walker.x, walker.z) !== 'ok') throw new Error(`blocked at ${old.x},${old.z} to ${end.x},${end.z}`);
      support = next;
      if (water - support.y > WALK.wadeDepth) throw new Error('dry route was not dry');
      d = segmentLength(walker, end);
    }
    expect(d).toBeLessThan(1e-5);
  }
  return support;
}

const spots = buildLoopSpots(layout, sites, surface, high, blocked, harbor.heightAt);
const soSite = sites.find(s => s.id === 'soijak-pier')!;
const so = buildSoijakLayout(soSite, surface, high, blocked, harbor.walkGate, harbor.heightAt)!;
const soScene = new SoijakScene(so, surface, { highWater: high, blocked, gate: harbor.walkGate, waterGround: harbor.heightAt });
// Only replace the 2D sketch texture drawing. Ray tests use the actual zone meshes.
const ink = {fillRect(){},strokeRect(){},beginPath(){},lineTo(){},moveTo(){},closePath(){},fill(){},stroke(){},quadraticCurveTo(){},fillText(){}};
vi.stubGlobal('document', { createElement: () => ({ getContext: () => ink }) });
const scene = new IjakScene(layout, surface, undefined, { residents: false });
vi.unstubAllGlobals();
scene.group.updateMatrixWorld(true);
afterAll(() => { scene.dispose(); soScene.dispose(); });

const paths = [
  ...layout.routes, ...so.routes,
  ...sites.map(s => ({ points: [s.root, ...s.ramp!.inlandPath.map(p => pierPoint(s, p.s, p.t))], width: 2 * PIER.RAMP_HALF })),
];
function clearance(p: XZ, edge = false) {
  return Math.min(...paths.flatMap(({ points, width }) => points.slice(1).map((q, i) =>
    distToSegment(p.x, p.z, points[i].x, points[i].z, q.x, q.z) - (edge ? width / 2 : 0))));
}

function slope(x: number, z: number, d = .5) {
  return Math.hypot(surface(x + d, z) - surface(x - d, z), surface(x, z + d) - surface(x, z - d)) / (2 * d);
}

// Use the actual, rotated zone groups and furniture centres from IjakScene.makeZone.
function props(zone: string, ...offsets: [number, number][]) {
  const group = scene.group.getObjectByName('zone-' + zone)!;
  return offsets.map(([x, z]) => group.localToWorld(new Vector3(x, 0, z)));
}
const furniture = [
  ...props('plaza', [3.5, -.3], [-.8, -3.5], [.8, -3.5], [2.45, -1.75], [-3.5, 1.65], [-3.5, -.7], [-1.56, -3.76], [1.56, -3.76]),
  ...props('music', [0, -1.52], [2.2, .4]),
  ...['largeBeach', 'smallBeach'].flatMap(id => props(id, [2, 0], [0, -2.15], [1.17, -2.15], [-1.17, -2.15])),
];

describe('loop 1 surveyed placements', () => {
  it('requires both dry surfaces for every implemented point, at maximum water', () => {
    expect(high).toBeCloseTo(4.03, 6);
    for (const p of [...Object.values(spots.seats), ...Object.values(spots.eyes),
      ...Object.values(spots.residents), ...Object.values(spots.boards)]) {
      expect(p.valid, JSON.stringify(p)).toBe(true);
      expect(p.y).toBeCloseTo(surface(p.x, p.z), 8);
      expect(isDryPoint(p.x, p.z, surface, high, blocked, harbor.heightAt)).toBe(true);
    }
    expect(spots.eyes.plaza.y).toBeCloseTo(13.017, 3);
    expect(spots.eyes.largeBeach.y).toBeCloseTo(16.20646, 5);
    expect(spots.seats.plaza.y).toBeCloseTo(13.640, 3);
    expect(spots.seats.largeBeach.y).toBeCloseTo(17.165, 3);
  });

  it('resolves six existing visit targets without applying the dry-ground rule to the buoy', () => {
    const targets = makeTargets(layout, gp.viewpoints);
    expect(targets.size).toBe(6);
    for (const id of ['lookout', 'largeBeach', 'music'] as const) {
      expect(targets.get(id)).toMatchObject({ x: layout.zones[id]!.x, z: layout.zones[id]!.z, mode: 'walk' });
    }
    for (const id of ['soijak-lookout', 'seungbong-beach', 'buoy-keunpulan'] as const) {
      const point = gp.viewpoints.find(v => v.id === id)!;
      expect(targets.get(id)).toMatchObject({ x: point.x, z: point.z, mode: id === 'buoy-keunpulan' ? 'boat' : 'walk' });
    }
  });

  it('keeps simultaneously occupied tide stations away from scheduled residents', () => {
    for (const phase of ['high', 'flood', 'ebb', 'low'] as const) for (const hour of [4, 7, 12, 17, 20]) {
      const actors = RESIDENTS.map(({ id }) => residentTarget(layout, spots.residents, surface, id, hour, phase, 0, true)!)
        .filter(p => p.visible);
      for (const a of actors) {
        if (typeof a.station !== 'string' || a.station === 'forest') continue;
        for (const b of actors) if (a !== b) expect(segmentLength(a, b)).toBeGreaterThanOrEqual(1.2);
      }
      for (const a of actors) expect(segmentLength(a, spots.boards.daeijak)).toBeGreaterThanOrEqual(1.2);
    }
  });

  it('checks original conflicts and local slope of the proposed Soijak alternatives', () => {
    expect(slope(-640.2, -284.2)).toBeCloseTo(.249, 3);
    expect(slope(-640.2, -284.4)).toBeCloseTo(.198, 3);
    expect(clearance({ x: -640.2, z: -284.4 })).toBeLessThan(2);
    expect(slope(-646.45, -287.2)).toBeCloseTo(.128, 3);
    expect(slope(-646.45, -287.2, .05)).toBeGreaterThan(.2);
    expect(Math.min(...gp.shelters!.map(s => new ShelterShape(s).dist(-646.45, -287.2)))).toBeLessThan(1.2);
    for (const p of [{ x: -391.9, z: -233 }, { x: -446.7, z: -248.1 }, { x: -425, z: -98 }]) {
      expect(Math.min(...furniture.map(q => segmentLength(p, q)))).toBeLessThan(1.2);
    }
    expect(clearance({ x: -261.6, z: -120.9 }, true)).toBeCloseTo(0, 6);
  });

  it('keeps each resident within 40 cm in height, clear of trails, other residents and fixtures', () => {
    const { plaza, music, smallBeach, largeBeach } = layout.zones;
    const { doyun, sol, chorong, haneul, haneulFallback } = spots.residents;
    for (const [p, zone] of [[doyun, plaza], [sol, plaza], [chorong, music], [haneul, largeBeach!], [haneulFallback, smallBeach!]] as const) {
      expect(Math.abs(p.y - zone.y)).toBeLessThanOrEqual(.4);
      expect(segmentLength(p, zone)).toBeLessThan(zone.radius);
      expect(clearance(p, true)).toBeGreaterThan(PIER.PERSON_R);
      for (const q of [...furniture, ...Object.values(spots.residents), ...Object.values(spots.boards)]) {
        if (p !== q) expect(segmentLength(p, q)).toBeGreaterThanOrEqual(1.2);
      }
    }
    expect(segmentLength(sol, furniture[0])).toBeCloseTo(1.243, 3);
  });

  it('keeps the boards by each harbor on dry, level posts clear of buildings, paths and props', () => {
    const shelters = gp.shelters!.map(s => new ShelterShape(s));
    const objects = Object.values(soScene.placementReport).flatMap(p => p ? [p.pos, p.action] : []);
    for (const b of Object.values(spots.boards)) {
      expect(clearance(b)).toBeGreaterThanOrEqual(2);
      for (const q of [...objects, ...furniture]) expect(segmentLength(b, q)).toBeGreaterThanOrEqual(1.2);
      for (const t of [-.78, -.62, 0, .62, .78]) {
        const rear = Math.abs(t) === .62 ? -.095 : 0;
        const x = b.x + t * Math.cos(b.yaw) + rear * Math.sin(b.yaw);
        const z = b.z - t * Math.sin(b.yaw) + rear * Math.cos(b.yaw);
        expect(clearance({ x, z }, true)).toBeGreaterThan(PIER.PERSON_R + .06);
        if (Math.abs(t) > .62) continue;
        for (const s of shelters) expect(s.dist(x, z)).toBeGreaterThanOrEqual(1.2);
        expect(Math.abs(surface(x, z) - b.y)).toBeLessThan(.25);
        expect(isDryPoint(x, z, surface, high, blocked, harbor.heightAt)).toBe(true);
        for (const d of [.5, .25, .05]) expect(slope(x, z, d)).toBeLessThanOrEqual(.22);
      }
    }
  });

  it('has an unobstructed round trip to each reading position', () => {
    const seung = sites.find(p => p.id === 'seungbong-pier')!;
    const end = seung.ramp!.inlandPath.at(-1)!;
    const approach = {
      daeijak: [layout.zones.plaza],
      soijak: [so.rampEnd, { x: -642, z: -286 }],
      seungbong: [pierPoint(seung, end.s, end.t)],
    };
    for (const b of Object.values(spots.boards)) {
      const front = { x: b.x + 1.8 * Math.sin(b.yaw), z: b.z + 1.8 * Math.cos(b.yaw) };
      const path = [...approach[b.id], front];
      if (b.id === 'soijak') {
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1], q = path[i];
          expect(soScene.walkGate(a.x, a.z, q.x, q.z)).toBe('ok');
          expect(soScene.walkGate(q.x, q.z, a.x, a.z)).toBe('ok');
        }
      }
      for (const way of [path, [...path].reverse()]) {
        expect(travel(way, { kind: 'ground', y: surface(way[0].x, way[0].z) }, high).kind).toBe('ground');
      }
    }
  });

  it.each(['plaza', 'largeBeach'] as const)('walks both ways from both enabled berths to %s', seat => {
    expect(site.berths.filter(b => b.enabled)).toHaveLength(2);
    for (const berth of site.berths) {
      const path = seatWalk(layout, site, seat, berth)!;
      expect(path[0]).toEqual(berth.foot);
      expect(segmentLength(path.at(-1)!, spots.seats[seat])).toBeCloseTo(0, 8);
      expect(spots.distance(seat, berth)).toBeCloseTo(seat === 'plaza' ? 70.7623 : 252.05337, 3);
      expect(travel(path, { kind: 'deck', pierId: site.id, y: PIER.DECK_Y }, high).kind).toBe('ground');
      expect(travel([...path].reverse(), { kind: 'ground', y: spots.seats[seat].y }, high)).toMatchObject({ kind: 'deck', pierId: site.id });
    }
    expect(spots.distance(seat, soSite.berths[0])).toBeNull();
    expect(spots.distance(seat, { ...site.berths[0], enabled: false })).toBeNull();
    expect(seatWalk({ ...layout, routes: [] }, site, seat, site.berths[0])).toBeNull();
  });

  it('isolates an invalid location and preserves unaffected islands and fallback choices', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const bad = (q: XZ, y: number) => buildLoopSpots(layout, sites, surface, high, blocked,
        (x, z) => x === q.x && z === q.z ? y : harbor.heightAt(x, z));
      const flooded = bad(spots.residents.haneul, high);
      expect(flooded.residents.haneul.valid).toBe(false);
      expect(flooded.residents.haneulFallback.valid).toBe(true);
      expect(flooded.boards).toEqual(spots.boards);
      const unsafe = bad(spots.eyes.largeBeach, NaN);
      expect(unsafe.seats.largeBeach.valid).toBe(false);
      expect(unsafe.distance('largeBeach', site.berths[0])).toBeNull();
      expect(unsafe.seats.plaza.valid).toBe(true);
      const missing = bad(spots.boards.soijak, Infinity);
      expect(missing.boards.soijak.valid).toBe(false);
      expect(missing.boards.daeijak.valid && missing.boards.seungbong.valid).toBe(true);
      expect(missing.residents).toEqual(spots.residents);
      expect(warn).toHaveBeenCalled();
    } finally { warn.mockRestore(); }
  });
});

function checkSight(eye: IjakPoint, target: IjakPoint) {
  const start = new Vector3(eye.x, eye.y + 1.25, eye.z);
  const dir = new Vector3(target.x, target.y, target.z).sub(start);
  const steps = Math.ceil(dir.length() / .2);
  let clearance = Infinity;
  for (let i = 1; i < steps; i++) {
    const p = start.clone().addScaledVector(dir, i / steps);
    clearance = Math.min(clearance, p.y - surface(p.x, p.z));
  }
  expect(clearance, JSON.stringify(target)).toBeGreaterThan(0);
  const ray = new Raycaster(start, dir.clone().normalize(), 0, dir.length());
  expect(ray.intersectObject(scene.group, true), JSON.stringify(target)).toHaveLength(0);
}

it('checks terrain separately from local scene meshes along the rest views', () => {
  checkSight(spots.eyes.plaza, { ...pierPoint(site, site.len, 0), y: PIER.DECK_Y });
  for (const berth of site.berths) for (const water of [3.4, 1, -4]) {
    checkSight(spots.eyes.plaza, { ...berth.boat, y: Math.max(water, berth.dockBottom + DRAFT) });
  }
  const bar = meta.sandbars!.find(b => b.id === 'pul-deung')!;
  for (const offset of [-10, 0, 10]) checkSight(spots.eyes.largeBeach, { x: bar.x + offset, z: bar.z, y: bar.crest });
});
