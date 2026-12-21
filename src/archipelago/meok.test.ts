import fs from 'node:fs';
import { describe, expect, it, beforeAll } from 'vitest';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { MeokGeometry, MEOK_A, MEOK_B, MEOK_LENGTH, meokCorridor, meokInRange, meokHintInRange, type MeokMeasure } from './meok-geometry';
import { MeokObservation, type MeokSample } from './meok-observation';
import { buildMeokArt, meokRidgePath } from './meok-art';
import { newBoat, stepBoat } from '../play/boat';
import { level, PROTOTYPE_MODEL } from '../tide/model';
import { minMungapHullDepth } from '../mungap/layout';

const point = (s: number, u = 0) => ({
  x: MEOK_A.x + (-70 / MEOK_LENGTH) * s + 495 / MEOK_LENGTH * u,
  z: MEOK_A.z + (495 / MEOK_LENGTH) * s + 70 / MEOK_LENGTH * u,
});
const fakeGeometry = (gap: (s: number, water: number) => number) => ({
  measure(x: number, z: number, w: number): MeokMeasure {
    const g = gap(meokCorridor(x, z).s, w);
    return { gap: g, origin: 0, meok: { min: 0, max: 10 }, deokjeok: { min: 10 + g, max: 20 + g } };
  },
});
function journey(gap: (s: number, w: number) => number, s = 0, w = 0) {
  const o = new MeokObservation(fakeGeometry(gap));
  function update(nextS = s, partial: Partial<MeokSample> = {}, u = 0) {
    const frame = { ...point(nextS, u), water: w, dt: .05, rawDt: .05, eligible: true, moving: nextS !== s,
      stationary: nextS === s, ...partial };
    s = nextS; w = frame.water; return o.update(frame);
  }
  function move(to: number) {
    while (Math.abs(to - s) > 1e-8) update(s + Math.sign(to - s) * Math.min(.5, Math.abs(to - s)));
    return o.state;
  }
  function stay(frames: number, partial: Partial<MeokSample> = {}) {
    for (let i = 0; i < frames; i++) update(s, partial);
    return o.state;
  }
  update(s);
  return { o, update, move, stay };
}

describe('Q13–Q14 real island angular geometry', () => {
  let geometry: MeokGeometry;
  let hf: Heightfield;
  beforeAll(() => {
    const m = JSON.parse(fs.readFileSync('public/terrain/deokjeok.json', 'utf8')) as HeightfieldMeta;
    const bytes = fs.readFileSync('public/terrain/deokjeok.u16');
    const data = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
    hf = new Heightfield(m, decodeU16(data, m.hmin, m.hmax));
    geometry = new MeokGeometry(hf);
    geometry.prepare();
  });
  it.each([
    [-4.03, 9.49, -30, 106.58],
    [0, 12.86, -27.66, 142.84],
    [4.03, 18.56, -23.95, 210.89],
  ])('Q13 matches independent triangle shoreline values at water %s', (water, a, b, crossing) => {
    expect(geometry.measure(MEOK_A.x, MEOK_A.z, water)?.gap).toBeCloseTo(a, 1);
    expect(geometry.measure(MEOK_B.x, MEOK_B.z, water)?.gap).toBeCloseTo(b, 1);
    const p = point(crossing);
    expect(Math.abs(geometry.measure(p.x, p.z, water)!.gap)).toBeLessThan(.10);
  });
  it('Q13 observes both sides on all 21 offset and water combinations', () => {
    for (const w of [-4.03, 0, 4.03]) for (const u of [-30, -20, -10, 0, 10, 20, 30]) {
      const measureAt = (s: number) => {
        const p = point(s, u);
        return geometry.measure(p.x, p.z, w)!.gap;
      };
      expect(measureAt(0)).toBeGreaterThan(1);
      expect(measureAt(MEOK_LENGTH)).toBeLessThan(-1);
      let old = Infinity;
      for (let i = 0; i <= 100; i++) {
        const g = measureAt(MEOK_LENGTH * i / 100);
        expect(g).toBeLessThan(old);
        old = g;
      }
    }
  });
  it('Q14 separates the exact corridor and wider hint', () => {
    expect(meokInRange(point(100,30).x, point(100,30).z)).toBe(true);
    const beyond = point(100,30.01);
    expect(meokInRange(beyond.x,beyond.z)).toBe(false);
    expect(meokHintInRange(beyond.x,beyond.z)).toBe(true);
    const before = point(-44);
    expect(meokHintInRange(before.x,before.z)).toBe(true);
    expect(meokInRange(before.x,before.z)).toBe(false);
    expect(geometry.measure(NaN, 0, 0)).toBeNull();
    expect(geometry.measure(450, 595, 200)).toBeNull();
  });
  it.each([[-4.03,106.58],[0,142.84],[4.03,210.89]])('Q21 extracts deterministic real silhouettes for water %s', (water,s) => {
    const capture = {...point(s),water,direction:'join' as const};
    const art = geometry.art(capture);
    expect(art).not.toBeNull();
    expect(art!.ridge).toHaveLength(65);
    expect(art!.ridge.every(v=>Number.isInteger(v)&&v>=0&&v<=255)).toBe(true);
    expect(Math.max(...art!.ridge)).toBe(255);
    expect(geometry.art({...capture,direction:'open'})).toEqual(art);
    expect(meokRidgePath(art!)).toMatch(/^M 0 .+ Z$/);
  });
  it.each([
    [-4.03, 0, false], [0, 0, false], [4.03, 0, false],
    [-4.03, 0, true], [0, 0, true], [4.03, 0, true],
    [3, 120, false], [3, 120, true],
  ])('Q15/Q16 actual boat direct route under fixed or moving water (%s, %s, %s)', (water, cap, reverse) => {
    const origin = reverse ? {...MEOK_B} : {...MEOK_A};
    const target = reverse ? MEOK_A : MEOK_B;
    const boat = newBoat(origin.x,origin.z,Math.atan2(target.x - origin.x,target.z - origin.z));
    const o = new MeokObservation(geometry), dt = .05, limit = 1880;
    let t = 0, stopped = false;
    for(let k = 0; k < 4000; k++) {
      const tide = cap ? level(PROTOTYPE_MODEL,water + t * cap / 3600) : water;
      if (Math.hypot(target.x - boat.x,target.z - boat.z) < 25) stopped = true;
      const r = stepBoat(boat,{x:0,y:stopped?0:1},dt,(x,z)=>tide-hf.heightAt(x,z),limit);
      expect(r.bounced).toBe(false);
      const result = o.update({x:boat.x,z:boat.z,water:tide,dt,rawDt:dt,moving:!stopped,eligible:!boat.grounded,
        stationary:stopped&&Math.abs(boat.v)<=.10&&minMungapHullDepth(boat,tide,(x,z)=>hf.heightAt(x,z),limit)>=.95});
      t += dt;
      if(result.ready) break;
    }
    expect(o.ready).toBe(true);
    expect(o.candidate?.direction).toBe(reverse?'open':'join');
    expect(geometry.art(o.candidate!)).not.toBeNull();
  });
  it('Q21 refuses absent or insufficient visible terrain instead of inventing a ridge', () => {
    const m: MeokMeasure={gap:0,origin:0,meok:{min:-20,max:20},deokjeok:{min:20,max:40}};
    expect(buildMeokArt({x:0,z:100,water:0,direction:'join'},m,[])).toBeNull();
    expect(buildMeokArt({x:0,z:100,water:0,direction:'join'},m,[{a:{x:1,z:0,y:2},b:{x:2,z:0,y:2}}])).toBeNull();
    expect(meokRidgePath({ridge:[2],baseline:0})).toBe('');
  });
});
describe('Q15–Q20 genuine movement and candidate lifetime', () => {
  it('Q15 forward crossing captures once, becomes ready only when stopped', () => {
    const j = journey(s=>2-.2*s);
    const result = j.move(13);
    expect(result.candidate?.direction).toBe('join');
    expect(result.ready).toBe(false);
    const capture = result.candidate;
    expect(meokCorridor(capture!.x,capture!.z).s).toBeCloseTo(10,2);
    expect(j.move(15).candidate).toBe(capture);
    expect(j.stay(15).ready).toBe(false);
    expect(j.stay(1).ready).toBe(true);
    j.o.recorded();
    expect(j.move(18).candidate).toBeNull();
    expect(j.move(1).candidate).toBeNull();
  });
  it('Q16 reverse crossing and reentry use the same geometry', () => {
    const j = journey(s=>2-.2*s,20);
    const c = j.move(7).candidate;
    expect(c?.direction).toBe('open');
    expect(j.move(0).candidate).toBe(c);
    j.o.retry();
    j.move(-1);
    j.move(15);
    expect(j.o.candidate?.direction).toBe('join');
  });
  it('Q17 requires 5 m of direct movement and exactly .8s safe stop', () => {
    const j = journey(s=>1.2-.2*s);
    j.move(4.99);
    expect(j.stay(16).candidate).toBeNull();
    const k = journey(s=>1.2-.2*s);
    k.move(5);
    expect(k.stay(15).candidate).toBeNull();
    expect(k.stay(1).candidate?.direction).toBe('join');
    expect(k.o.ready).toBe(true);
  });
  it('Q18 cannot turn a tidal sign change, camera rotation, or drift into a capture', () => {
    const j = journey((s,w)=>2-.1*s-w);
    j.move(6);
    expect(j.stay(20,{water:1.4}).candidate).toBeNull();
    expect(j.stay(20,{water:2.1,moving:true}).candidate).toBeNull();
    const k = journey(s=>2-.2*s);
    k.move(6);
    for(let i=1;i<=14;i++) k.update(6+i*.5,{moving:false,stationary:false});
    expect(k.stay(20).candidate).toBeNull();
  });
  it('Q18 does not use a later stationary tide to reinterpret the last direct substep', () => {
    const j = journey((s,w)=>1.8-.2*s-w);
    j.move(5); // 0.8 degrees apart
    j.update(5.5); // pending half-batch ends at 0.7 degrees apart
    expect(j.stay(16,{water:.75}).candidate).toBeNull();
  });
  it('Q18-Q19 confirms an already directly approached near image only with further same-water movement', () => {
    const j=journey((s,w)=>2-.2*s-w);
    j.move(10);
    expect(j.o.candidate).toBeNull();
    j.update(10.5,{water:.42});j.update(11,{water:.42});
    expect(j.o.candidate?.direction).toBe('join');
    const k=journey((s,w)=>2-.2*s-w);
    k.move(10);
    expect(k.stay(20,{water:.42}).candidate).toBeNull();
  });
  it('Q19 crossing may be between fast valid frames', () => {
    const j = journey(s=>2-.2*s);
    j.move(8);
    j.update(12,{dt:.2,rawDt:.2,moving:true,stationary:false});
    expect(j.o.candidate?.direction).toBe('join');
    expect(meokCorridor(j.o.candidate!.x,j.o.candidate!.z).s).toBeCloseTo(10,2);
  });
  it.each([{rawDt:.26},{eligible:false},{dt:0}])('Q20 invalidates unfinished direct approach: %o', invalid => {
    const j = journey(s=>2-.2*s);
    j.move(8.5);
    j.update(9,invalid);
    j.move(11.6);
    expect(j.stay(20).candidate).toBeNull();
  });
  it('Q20 rejects jumps, and interruption retains one immutable captured candidate', () => {
    const j = journey(s=>2-.2*s);
    j.move(8);
    j.update(12); // 4m/.05 => invalid
    expect(j.stay(20).candidate).toBeNull();
    const k = journey(s=>2-.2*s);
    k.move(13);
    k.stay(16);
    const c = k.o.candidate;
    k.o.interrupt();
    expect(k.o.ready).toBe(false);
    expect(k.o.candidate).toBe(c);
    expect(Object.isFrozen(c)).toBe(true);
    k.update(100); // invalid position jump cannot generate a second picture
    expect(k.o.candidate).toBe(c);
    k.update(100,{},60); // move into another safe part of the water
    k.update(100,{},60);
    for(let i=0;i<15;i++) k.update(100,{},60);
    expect(k.o.candidate).toBe(c);
    expect(k.o.ready).toBe(true);
  });
});
