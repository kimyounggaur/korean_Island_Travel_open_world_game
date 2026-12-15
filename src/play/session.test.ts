import { describe, expect, it } from 'vitest';
import { PROTOTYPE_MODEL, level } from '../tide';
import { StampBook } from '../journal/stamps';
import { GameClock } from './clock';
import { PlaySession, ROAD_NEAR, STAMP, type PlayEvents } from './session';

const SIZE = 2500;
const BAR = { x: -72.5, z: 272.5, crest: -2 };
const ROAD = { x: 768.75, z: -344.25, crest: -0.5 };

function make(opts: { t: number; at: { x: number; z: number }; road?: boolean; bar?: boolean }) {
  const clock = new GameClock(opts.t, 60, 6);
  const stamps = new StampBook();
  const toasts: string[] = [];
  const events: PlayEvents = { toast: (m) => toasts.push(m), tone: () => undefined, warn: () => undefined, missed: () => undefined };
  const s = new PlaySession({
    model: PROTOTYPE_MODEL,
    clock,
    heightAt: () => -12, // 어디나 깊은 바다
    size: SIZE,
    bar: opts.bar === false ? null : BAR,
    road: opts.road === false ? null : ROAD,
    stamps,
    events,
  });
  s.reset({ x: opts.at.x, z: opts.at.z, h: 0 });
  s.update(0.016, { x: 0, y: 0 }, 0);
  return { s, stamps, toasts, clock };
}

const LOW = 6.149; // 첫 썰물(−4.0 m)
const HIGH_T = 0; // 시작 무렵 높은 물(+3 m쯤)

describe('도장: 목섬 바닷길', () => {
  it('물이 꼭대기보다 낮고 가까우면 찍힌다', () => {
    expect(level(PROTOTYPE_MODEL, LOW)).toBeLessThan(ROAD.crest - 0.02);
    const { stamps, toasts } = make({ t: LOW, at: { x: ROAD.x - 100, z: ROAD.z + 50 } });
    expect(stamps.has(STAMP.roadFound.id)).toBe(true);
    expect(toasts.some((m) => m.includes('목섬 바닷길이 열렸어요'))).toBe(true);
  });

  it('한 번만 찍힌다', () => {
    const { s, stamps, toasts } = make({ t: LOW, at: { x: ROAD.x, z: ROAD.z } });
    const n = toasts.length;
    s.update(0.016, { x: 0, y: 0 }, 0);
    s.update(0.016, { x: 0, y: 0 }, 0);
    expect(toasts.length).toBe(n);
    expect(stamps.all().filter((x) => x.id === STAMP.roadFound.id).length).toBe(1);
  });

  it('멀면 찍히지 않는다', () => {
    const d = SIZE * ROAD_NEAR + 20;
    const { stamps } = make({ t: LOW, at: { x: ROAD.x - d, z: ROAD.z } });
    expect(stamps.has(STAMP.roadFound.id)).toBe(false);
  });

  it('물이 높으면(바닷길이 물에 잠겨 있으면) 가까워도 찍히지 않는다', () => {
    expect(level(PROTOTYPE_MODEL, HIGH_T)).toBeGreaterThan(ROAD.crest);
    const { stamps } = make({ t: HIGH_T, at: { x: ROAD.x, z: ROAD.z } });
    expect(stamps.has(STAMP.roadFound.id)).toBe(false);
  });

  it('바닷길 자료가 없으면 이 도장은 없다', () => {
    const { stamps } = make({ t: LOW, at: { x: ROAD.x, z: ROAD.z }, road: false });
    expect(stamps.has(STAMP.roadFound.id)).toBe(false);
  });

  it('풀등 발견 도장은 이전처럼: 물이 풀등 꼭대기보다 낮고 풀등 가까이일 때', () => {
    const near = make({ t: LOW, at: { x: BAR.x + 50, z: BAR.z } });
    expect(near.stamps.has(STAMP.barFound.id)).toBe(true);
    const high = make({ t: HIGH_T, at: { x: BAR.x, z: BAR.z } });
    expect(high.stamps.has(STAMP.barFound.id)).toBe(false);
  });

  it('도장 id가 서로 다르다', () => {
    const ids = [STAMP.barFound.id, STAMP.barTop.id, STAMP.roadFound.id];
    expect(new Set(ids).size).toBe(ids.length);
  });
});
