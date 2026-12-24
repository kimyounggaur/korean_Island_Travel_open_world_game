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
import { isDryPoint, routeGrade, segmentLength } from '../ijak/layout';
import { buildSoijakLayout } from './layout';
import { ACTIVE_VILLAGE_ROUTE, villageRouteViewpoints } from '../village/routes';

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
const site = sites.find(p => p.id === 'soijak-pier')!;
const layout = buildSoijakLayout(site, surface, high, blocked, harbor.walkGate, harbor.heightAt)!;

function travel(path: readonly XZ[], init: Support, water: (t: number) => number): Support {
  let support = init, ticks = 0;
  const walker = { ...path[0], yaw: 0 };
  for (const end of path.slice(1)) {
    let d = segmentLength(walker, end);
    for (let i = 0; d > 1e-5 && i < 20000; i++) {
      const old = { x: walker.x, z: walker.z };
      let next: Support | null = support;
      const lv = water(ticks++ * .05);
      const r = stepWalk(walker, [(end.x - old.x) / d, (end.z - old.z) / d], Math.min(.05, d / WALK.speed), (x, z) => {
        if (x === old.x && z === old.z) return lv - support.y;
        next = walkSupport(sites, surface, support, old, { x, z }, layout.promenade);
        return next ? lv - next.y : Infinity;
      });
      if (!r.moved || !next || harbor.walkGate(old.x, old.z, walker.x, walker.z) !== 'ok') throw new Error('route blocked at ' + JSON.stringify(old));
      support = next;
      expect(lv - support.y).toBeLessThanOrEqual(WALK.wadeDepth);
      d = segmentLength(walker, end);
    }
    expect(d).toBeLessThan(1e-5);
  }
  return support;
}

describe('S-1 소이작도 실측 게임 좌표와 보행면', () => {
  it('앵커·입구·일곱 동선·폭과 실제 경사값이 일치한다', () => {
    expect(site.berths.filter(b => b.enabled)).toHaveLength(2);
    expect(Object.keys(layout.zones).sort()).toEqual(['flowers', 'harbor', 'plaza', 'rest', 'studio', 'turn']);
    expect(layout.routes).toHaveLength(7);
    const loop = layout.routes.filter(r => r.from !== 'ramp');
    expect(loop.reduce((s, r) => s + r.length, 0)).toBeCloseTo(35.6325, 3);
    expect(layout.routes[0].width).toBe(1.44);
    expect(layout.rampEnd.x).toBeCloseTo(-642.781, 3);
    expect(layout.rampEnd.z).toBeCloseTo(-288.638, 3);
    expect(isDryPoint(layout.rampEnd.x, layout.rampEnd.z, surface, high, blocked, harbor.heightAt)).toBe(true);
    for (const r of layout.routes) {
      expect(r.maxGrade).toBeLessThan(.25);
      expect(routeGrade(r.points, r.width, surface, high, blocked, harbor.walkGate, harbor.heightAt)).toBeCloseTo(r.maxGrade, 8);
      expect(routeGrade([...r.points].reverse(), r.width, surface, high, blocked, harbor.walkGate, harbor.heightAt)).toBeCloseTo(r.maxGrade, 8);
    }
    expect(routeGrade(layout.routes[0].points, 2, surface, high, blocked, harbor.walkGate, harbor.heightAt)).toBe(Infinity);
  });

  it.each([-high, 0, high])('수위 %s에서 양쪽 접안 발판부터 항구 순환·복귀가 가능하다', water => {
    for (const berth of site.berths.filter(b => b.enabled)) {
      const inland = site.ramp!.inlandPath.map(p => pierPoint(site, p.s, p.t));
      const path = [berth.foot, pierPoint(site, site.len - PIER.BERTH_BACK, 0), pierPoint(site, 0, 0), ...inland,
        ...layout.routes.flatMap(r => r.points.slice(1))];
      expect(travel(path, { kind: 'deck', pierId: site.id, y: PIER.DECK_Y }, () => water).kind).toBe('ground');
      const end = path.at(-1)!;
      expect(travel([...path].reverse(), { kind: 'ground', y: surface(end.x, end.z) }, () => water).kind).toBe('deck');
    }
  });

  it('변동 수위에도 같은 실제 보행 경로로 안전하게 돌아온다', () => {
    const path = [layout.rampEnd, ...layout.routes.flatMap(r => r.points.slice(1))];
    const water = (t: number) => level(PROTOTYPE_MODEL, 2 + t / 60);
    expect(travel(path, { kind: 'ground', y: surface(path[0].x, path[0].z) }, water).kind).toBe('ground');
    const end = path.at(-1)!;
    expect(travel([...path].reverse(), { kind: 'ground', y: end.y }, water).kind).toBe('ground');
  });

  it('검증되지 않은 전망길 전체를 함께 닫고 기존 지형 높이는 바꾸지 않는다', () => {
    expect(layout.promenade).toBeNull();
    expect(layout.promenadeReason).toBe('deck-hull-overlap-risk');
    expect(layout.zones.lookout).toBeUndefined();
    // 실제 지형의 옛 관측점 ID만으로 마을 쪽지에 걷기 목적지가 생기면 안 된다.
    expect(gp.viewpoints?.some(p=>p.id==='soijak-lookout')).toBe(true);
    expect(villageRouteViewpoints(gp.viewpoints??[],'lookout').some(p=>p.id==='soijak-lookout')).toBe(false);
    expect(villageRouteViewpoints(gp.viewpoints??[],ACTIVE_VILLAGE_ROUTE.profile).some(p=>p.id===ACTIVE_VILLAGE_ROUTE.photo)).toBe(true);
    expect(layout.routes.some(r => r.id === 'promenade' || r.to === 'lookout' || r.to === 'junction')).toBe(false);
    const disabled = buildSoijakLayout(site, surface, high, blocked, harbor.walkGate, harbor.heightAt, false)!;
    expect(disabled.promenadeReason).toBe('disabled');
    expect(disabled.routes).toEqual(layout.routes);
    expect(disabled.zones).toEqual(layout.zones);
    expect(buildSoijakLayout({ ...site, ramp: null }, surface, high, blocked, harbor.walkGate, harbor.heightAt)).toBeNull();
    expect(buildSoijakLayout(site, surface, 100, blocked, harbor.walkGate, harbor.heightAt)).toBeNull();
    expect(buildSoijakLayout(site, surface, high, blocked, () => 'wall', harbor.heightAt)).toBeNull();
  });
});
