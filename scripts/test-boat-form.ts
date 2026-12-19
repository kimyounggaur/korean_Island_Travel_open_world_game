/**
 * 상세설계 §2-3의 장시간 시험. 실제 IJAK 지형/항구와 제품 PlaySession을 사용한다.
 * node --import tsx scripts/test-boat-form.ts [권역 수위별 횟수(기본 1500)]
 * 수위별 90초, 30Hz, 가속 유지. 0.5초마다 조타 입력, 1초마다 복귀 후 재진입을 시도한다.
 * 시험 시작 위치와 조타를 결정하는 고정 시드에서 각 회차를 독립적으로 재현할 수 있다.
 */
import { readFileSync } from 'node:fs';
import { Heightfield, decodeU16, type HeightfieldMeta } from '../src/world/heightfield';
import { toGamePlaces, type Places } from '../src/world/places';
import { makeHarbor } from '../src/world/harbor';
import { BOAT_LIMIT_FRAC, PlaySession } from '../src/play/session';
import { puldeungSlowZone } from '../src/play/form';
import { StampBook } from '../src/journal/stamps';
import { GameClock } from '../src/play/clock';

const meta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8')) as HeightfieldMeta;
const bytes = readFileSync('public/terrain/ijak.u16');
const raw = new Uint16Array(bytes.length / 2);
for (let i = 0; i < raw.length; i++) raw[i] = bytes.readUInt16LE(i * 2);
const hf = new Heightfield(meta, decodeU16(raw, meta.hmin, meta.hmax));
const terrain = (x: number, z: number) => hf.heightAt(x, z);
const places = toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8')) as Places, meta.scale);
const harbor = makeHarbor(places, terrain);
const bar = meta.sandbars?.find(s => s.id === 'pul-deung');
const slowZone = bar ? puldeungSlowZone(bar, terrain) : undefined;
const limit = meta.size * BOAT_LIMIT_FRAC;

const count = Number(process.argv[2] ?? 1500);
if (!Number.isSafeInteger(count) || count < 1 || count > 10_000) throw new Error('횟수는 1~10000이어야 합니다');
const onlyLevel = process.argv[3] === undefined ? null : Number(process.argv[3]);
const onlyTrial = process.argv[4] === undefined ? null : Number(process.argv[4]);
const hz = 30, frames = 90 * hz, seed = 20261219;
const levels = [-4, -2, 0, 2];
function random(s: number) {
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return (s >>> 0) / 0x100000000;
  };
}
let totalFast = 0;
for (let li = 0; li < levels.length; li++) {
  const lv = levels[li];
  if (onlyLevel !== null && lv !== onlyLevel) continue;
  let contacts = 0, fastest = 0, fast = 0, autoReturns = 0, denied = 0, fullFrames = 0, totalFrames = 0, travel = 0, trialCount = 0;
  let firstFailure: unknown = null;
  for (let trial = 0; trial < count; trial++) {
    if (onlyTrial !== null && trial !== onlyTrial) continue;
    trialCount++;
    const trialSeed = (seed ^ Math.imul(trial + 1, 0x9e3779b9) ^ Math.imul(li + 1, 0x85ebca6b)) >>> 0;
    const r = random(trialSeed);
    const p = new PlaySession({
      model: { z0: lv, terms: [] }, clock: new GameClock(0, 0),
      heightAt: harbor.heightAt, size: meta.size, bar: null, pathBlocked: harbor.boatPathBlocked,
      formEnabled: true, slowZone, stamps: new StampBook(),
      events: { toast() {}, tone() {}, warn() {}, missed() {} },
    });
    let init;
    for (let attempts = 0; attempts < 10000; attempts++) {
      const start = { x: (r() * 2 - 1) * limit, z: (r() * 2 - 1) * limit, h: r() * Math.PI * 2 };
      p.reset(start);
      if (p.requestForm().ok) { init = start; break; }
    }
    if (!init) throw new Error('깊은 시작 위치를 찾지 못했습니다');
    // 이미 정상 운항 중인 상황에서 시작. 이후 모든 단계는 실제 제품 경로를 사용한다.
    p.form.p = 1;
    p.form.dir = 0;
    p.boat.v = 16.8;
    const input = { x: 0, y: 1 };
    for (let i = 0; i < frames; i++) {
      if (i % 15 === 0) input.x = r() * 2 - 1;
      if (i > 0 && i % hz === 0 && p.form.p === 0 && p.form.dir === 0 && p.form.cooldown <= 1e-9 && !p.requestForm().ok) denied++;
      const beforeAuto = p.form.autoReturning;
      const x = p.boat.x, z = p.boat.z;
      p.update(1 / hz, input, 0);
      if (!beforeAuto && p.form.autoReturning) autoReturns++;
      if (p.form.p === 1 && p.form.dir === 0) fullFrames++;
      totalFrames++;
      travel += Math.hypot(p.boat.x - x, p.boat.z - z);
      if (p.lastApproachSpeed !== null) {
        contacts++;
        fastest = Math.max(fastest, p.lastApproachSpeed);
        if (p.lastApproachSpeed > 9) {
          fast++;
          firstFailure ??= { trial, trialSeed, init, frame: i, x, z, h: p.boat.h, steer: input.x, p: p.form.p, v: p.lastApproachSpeed };
        }
      }
    }
  }
  totalFast += fast;
  console.log(JSON.stringify({
    seed, lv, trials: trialCount, secondsPerTrial: frames / hz, hz,
    contacts, fastest, over9: fast, autoReturns, denied,
    fullFormPct: fullFrames / totalFrames * 100, distance: travel, firstFailure,
  }));
}
if (totalFast) process.exitCode = 1;
