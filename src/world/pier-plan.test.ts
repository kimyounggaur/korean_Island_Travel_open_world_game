import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { surfaceHeight } from '../render/coastal-grid';
import { buildPierSites, pierPoint, pierLocal, rampY, PIER, pierBoatCollision, segmentPierBlocked, type PierSite } from './pier-plan';
import { decodeU16, Heightfield, type HeightfieldMeta } from './heightfield';
import { isNoLanding, toGamePlaces, type Places } from './places';
import { makeHarbor } from './harbor';
import { PROTOTYPE_MODEL } from '../tide';
import { findDry } from '../play/boat';
import { berthReady } from '../play/berthing';

function realPierSites(region: string) {
  const meta = JSON.parse(readFileSync(`public/terrain/${region}.json`, 'utf8')) as HeightfieldMeta;
  const raw = readFileSync(`public/terrain/${region}.u16`);
  const hf = new Heightfield(meta, decodeU16(new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), meta.hmin, meta.hmax));
  const gp = toGamePlaces(JSON.parse(readFileSync(`public/terrain/${region}.places.json`, 'utf8')) as Places, meta.scale);
  const ground = (x: number, z: number) => hf.heightAt(x, z);
  const harbor = makeHarbor(gp, ground);
  const surface = (x: number, z: number) => Math.max(surfaceHeight(ground, hf.size, hf.size / (hf.n - 1), x, z), harbor.raisedAt(x, z));
  const highWater = PROTOTYPE_MODEL.z0 + PROTOTYPE_MODEL.terms.reduce((sum, term) => sum + Math.abs(term.amp), 0);
  const options = {
    limit: hf.size * .47,
    blockedGround: (x: number, z: number) => isNoLanding(gp.noLanding, x, z) || harbor.keepOut(x, z),
    harborPathBlocked: harbor.boatPathBlocked,
    highWater,
  };
  return { sites: buildPierSites(gp.piers, surface, harbor.heightAt, options), gp, surface, options, ground, height: harbor.heightAt };
}
const region = realPierSites('ijak');
const practice = realPierSites('practice-sea');
const all = [...region.sites, ...practice.sites];

describe('선착장 공간 · 실제 게임 지형', () => {
  it('축척을 한 번 적용하고 좌우/양 끝 왕복 좌표 오차 0.001m 미만', () => {
    expect(region.sites.map(p => [p.id, p.len])).toEqual([['ijak-pier', 30], ['soijak-pier', 22.5], ['seungbong-pier', 37.5]]);
    for (const p of all) for (const s of [-1, 0, p.len - 3, p.len]) for (const t of [-3.4, -.6, 0, .6, 3.4]) {
      const q = pierPoint(p, s, t), v = pierLocal(p, q.x, q.z);
      expect(v.s).toBeCloseTo(s, 6);
      expect(v.t).toBeCloseTo(t, 6);
    }
  });

  it('세 섬과 연습 선착장 양쪽, 허용된 램프와 내륙 경로가 존재', () => {
    expect(all.map(p => [p.id, p.ramp?.length])).toEqual([['ijak-pier', 3], ['soijak-pier', 6], ['seungbong-pier', 11], ['practice-pier', 12]]);
    for (const p of all) {
      expect(p.berths.map(b => b.enabled)).toEqual([true, true]);
      expect(p.ramp!.inlandPath[0]).toEqual({ s: -p.ramp!.length, t: 0 });
      expect(p.ramp!.inlandPath.at(-1)?.s).toBeLessThanOrEqual(-p.ramp!.length - 2);
    }
    expect(practice.sites[0].cardId).toBeNull();
    expect(pierPoint(practice.sites[0], practice.sites[0].len, 0).z).toBeCloseTo(-225, 6);
    expect(region.sites.some(p => p.id.includes('keunpulan'))).toBe(false);
  });

  it('접안 표본 재현과 최소 출항 수위는 지형으로 계산한다', () => {
    const [ijak, soijak, sb] = region.sites;
    expect(4 - ijak.berths[1].dockBottom).toBeCloseTo(2.675, 2);
    expect(4 - soijak.berths[1].dockBottom).toBeCloseTo(2.152, 2);
    expect(2.70 - soijak.berths[1].dockBottom).toBeCloseTo(.852, 2);
    expect(0 - sb.berths[0].dockBottom).toBeCloseTo(.970, 2);
    expect(0 - sb.berths[0].maxBottom).toBeCloseTo(.605, 2);
    for (const p of all) for (const b of p.berths) {
      expect(pierBoatCollision([p], b.boat)).toBe(false);
      expect(pierBoatCollision([p], { ...b.boat, h: b.boat.h + Math.PI / 15 })).toBe(true);
      expect(b.exit.every(pose => !pierBoatCollision([p], pose))).toBe(true);
      expect(b.maxBottom).toBeGreaterThanOrEqual(b.dockBottom);
      expect(b.minWater).toBeGreaterThanOrEqual(b.maxBottom + PIER.MIN_DEPTH - 1e-6);
    }
  });

  it('기존 ±3.00 해변 하선과 신규 ±3.40 전용 접안의 486개씩 수위 표본을 독립 계산', () => {
    const historic: { side: number; id: string; water: number; hasDry: boolean }[] = [];
    const docking: { side: number; id: string; water: number; ready: boolean }[] = [];
    for (const p of region.sites) for (const b of p.berths) {
      const q = pierPoint(p, p.len - PIER.BERTH_BACK, b.side * 3);
      for (let i = -40; i <= 40; i++) {
        const water = i / 10;
        historic.push({ side: b.side, id: p.id, water,
          hasDry: !!findDry((x, z) => water - region.ground(x, z), q.x, q.z, 40) });
        docking.push({ side: b.side, id: p.id, water, ready: berthReady(b, water) });
      }
    }
    expect(historic).toHaveLength(486);
    expect(docking).toHaveLength(486);
    expect(historic.filter(r => r.id === 'seungbong-pier' && r.water === 4).map(r => r.hasDry)).toEqual([true, false]);
    expect(docking.filter(r => r.id === 'seungbong-pier' && r.water === 4).map(r => r.ready)).toEqual([true, true]);
    // Soijak +2.7 is shallow; Daeijak +4 is available.
    expect(docking.filter(r => r.id === 'soijak-pier' && r.water === 2.7).every(r => !r.ready)).toBe(true);
    expect(docking.filter(r => r.id === 'ijak-pier' && r.water === 4).every(r => r.ready)).toBe(true);
  });

  it('경사로 보행면은 지형에 뚫리지 않고 끝턱과 기울기 허용치를 지킨다', () => {
    function check(site: PierSite, surface: (x: number, z: number) => number) {
      const d = site.ramp!.length;
      for (let a = 0; a <= d; a += .25) for (let t = -1; t <= 1; t += .25) {
        const p = pierPoint(site, -a, t), y = rampY(site, -a, t);
        expect(y + .03).toBeGreaterThanOrEqual(surface(p.x, p.z) - 1e-6);
        if (a === d) expect(Math.abs(surface(p.x, p.z) - y)).toBeLessThanOrEqual(.12 + 1e-6);
        if (a > 0) expect(Math.abs(y - rampY(site, -a + .25, t)) / .25).toBeLessThanOrEqual(.12 + 1e-6);
        if (t > -1) expect(Math.abs(y - rampY(site, -a, t - .25)) / .25).toBeLessThanOrEqual(.1 + 1e-6);
      }
    }
    for (const p of region.sites) check(p, region.surface);
    for (const p of practice.sites) check(p, practice.surface);
  });

  it('조작면을 건널 수 없는 배 경로는 좌표 선분 판정으로도 거절', () => {
    const p = region.sites[0];
    expect(segmentPierBlocked([p], pierPoint(p, 15, -5), pierPoint(p, 15, 5))).toBe(true);
    expect(segmentPierBlocked([p], pierPoint(p, 15, 5), pierPoint(p, 60, 5))).toBe(false);
    expect(segmentPierBlocked([p], pierPoint(p, -p.ramp!.length / 2, -5), pierPoint(p, -p.ramp!.length / 2, 5))).toBe(true);
  });

  it('무효한 연결 혹은 수심 자료는 안전하게 닫는다', () => {
    const p = buildPierSites([{ id: 'bad', name: '시험', len: 30, x: 0, z: 0, dirDeg: 0 }], () => -8, () => -8)[0];
    expect(p.ramp).toBeNull();
    expect(p.berths.every(b => !b.enabled && b.blockedReason === 'noPath')).toBe(true);
  });
});
