import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { surfaceHeight } from '../render/coastal-grid';
import { buildPierSites, pierPoint, PIER, type XZ } from '../world/pier-plan';
import { walkSupport, type Support } from '../world/pier-surface';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { isNoLanding, toGamePlaces, type Places } from '../world/places';
import { makeHarbor } from '../world/harbor';
import { PROTOTYPE_MODEL, level } from '../tide';
import { stepWalk, WALK } from '../play/walk';
import { buildIjakLayout, isDryPoint, routeGrade, segmentLength } from './layout';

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

describe('대이작도 리마스터: 현재 게임 지형과 산책로', () => {
  it('원래 장소 자료의 축척과 실제 경사로 끝점을 사용한다', () => {
    expect(site.len).toBe(30);
    const end = site.ramp!.inlandPath.at(-1)!;
    expect(layout.rampEnd).toEqual({ ...pierPoint(site, end.s, end.t), y: surface(layout.rampEnd.x, layout.rampEnd.z) });
    expect(Object.keys(layout.zones).sort()).toEqual(['bridge', 'forest', 'largeBeach', 'lookout', 'music', 'plaza', 'smallBeach', 'village']);
    expect(layout.routes).toHaveLength(10);
    expect(layout.bridgeWalkable).toBe(false);
    expect(layout.routes.find(r => r.id === 'plaza-music')?.length).toBeGreaterThan(50);
  });

  it('각 구역을 잇는 폭과 좌우 건조 지면을 두 높이 자료와 기존 항구 판정에서 검사한다', () => {
    for (const route of layout.routes) {
      expect(routeGrade(route.points, route.width, surface, high, blocked, harbor.walkGate, harbor.heightAt)).toBeCloseTo(route.maxGrade, 8);
      expect(route.maxGrade).toBeLessThan(.36);
      expect(routeGrade([...route.points].reverse(), route.width, surface, high, blocked, harbor.walkGate, harbor.heightAt)).toBeCloseTo(route.maxGrade, 8);
    }
    for (const z of Object.values(layout.zones)) {
      expect(isDryPoint(z.x, z.z, surface, high, blocked, harbor.heightAt)).toBe(true);
    }
    expect(gp.piers.some(p => p.id.includes('keunpulan'))).toBe(false);
  });

  it.each([0, 3, 6, 9])('게임 시각 %s에서 실제 양방향 보행이 가능한 산책로다', t => {
    const water = level(PROTOTYPE_MODEL, t);
    for (const route of layout.routes) {
      const a = route.points[0], b = route.points.at(-1)!;
      expect(travel(route.points, { kind: 'ground', y: a.y }, water).kind).toBe('ground');
      expect(travel([...route.points].reverse(), { kind: 'ground', y: b.y }, water).kind).toBe('ground');
    }
  });

  it('정상 접안 선석 양쪽에서 경사로와 마당을 오가는 지지면을 확인한다', () => {
    const ramp = site.ramp!;
    const inland = ramp.inlandPath.map(p => pierPoint(site, p.s, p.t));
    const way = layout.routes.find(r => r.id === 'ramp-plaza')!.points;
    for (const berth of site.berths.filter(b => b.enabled)) {
      const prefix = [berth.foot, pierPoint(site, site.len - PIER.BERTH_BACK, 0), pierPoint(site, 0, 0), ...inland];
      // 중복되는 내륙 끝점은 한 번만 포함한다.
      const path = [...prefix, ...way.slice(1)];
      const end = path.at(-1)!;
      expect(travel(path, { kind: 'deck', y: PIER.DECK_Y, pierId: site.id }, high).kind).toBe('ground');
      expect(travel([...path].reverse(), { kind: 'ground', y: surface(end.x, end.z) }, high).kind).toBe('deck');
    }
  });

  it('다른 부두와 닫힌 경사로, 침수·차단된 길에는 새 활동을 열지 않는다', () => {
    expect(buildIjakLayout(sites[1], surface, high, blocked, harbor.walkGate, harbor.heightAt)).toBeNull();
    expect(buildIjakLayout({ ...site, ramp: null }, surface, high, blocked, harbor.walkGate, harbor.heightAt)).toBeNull();
    expect(buildIjakLayout(site, surface, 100, blocked, harbor.walkGate, harbor.heightAt)).toBeNull();
    expect(buildIjakLayout(site, surface, high, () => true, harbor.walkGate, harbor.heightAt)).toBeNull();
    expect(buildIjakLayout(site, surface, high, blocked, () => 'wall', harbor.heightAt)).toBeNull();
    expect(buildIjakLayout(site, surface, high, blocked, harbor.walkGate, () => high - 1)).toBeNull();
  });

  it('통로의 중앙선과 반대 방향 통행도 각각 빠뜨리지 않는다', () => {
    const points = [{ x: 0, z: 0 }, { x: 0, z: 4 }];
    const hole = (x: number, z: number) => Math.abs(x) < .1 && Math.abs(z - 2) < .1 ? 0 : 10;
    expect(routeGrade(points, 1.44, () => 10, high, () => false, () => 'ok', hole)).toBe(Infinity);
    expect(routeGrade(points, 1.44, () => 10, high, () => false,
      (_x0, z0, _x1, z1) => z0 > z1 ? 'wall' : 'ok')).toBe(Infinity);
  });

  it('확장 구역 일부가 차단되면 연결된 구역만 유지한다', () => {
    const cut = (x: number, z: number) => blocked(x, z) || z > -210 || x > -260;
    const remaining = buildIjakLayout(site, surface, high, cut, harbor.walkGate, harbor.heightAt)!;
    expect(remaining.zones.plaza).toBeDefined();
    expect(remaining.zones.music).toBeDefined();
    expect(remaining.zones.bridge).toBeUndefined();
    expect(remaining.zones.smallBeach).toBeUndefined();
    expect(remaining.zones.largeBeach).toBeUndefined();
    for (const r of remaining.routes) {
      if (r.from !== 'ramp') expect(remaining.zones[r.from]).toBeDefined();
      if (r.to !== 'ramp') expect(remaining.zones[r.to]).toBeDefined();
    }
  });
});
