import { describe, expect, it } from 'vitest';
import { PROTOTYPE_MODEL, level } from './model';
import { emergeMinutes, emergeOnTarget, hoursToEmerge, suggestShift } from './start';

const START = 1.13;
const CREST = -2;

describe('시작 물때 점검', () => {
  it('기본 시작(1.13)에서 풀등이 드러나기까지 게임 약 3시간 = 실제 3분 안팎(시간 압축 60)', () => {
    const h = hoursToEmerge(PROTOTYPE_MODEL, START, CREST);
    expect(h).not.toBeNull();
    expect(h as number).toBeGreaterThan(2.7);
    expect(h as number).toBeLessThan(3.3);
    const m = emergeMinutes(PROTOTYPE_MODEL, START, CREST, 60);
    expect(emergeOnTarget(m)).toBe(true);
  });

  it('찾은 시각에는 물이 꼭대기보다 낮고, 그 직전에는 높다', () => {
    const h = hoursToEmerge(PROTOTYPE_MODEL, START, CREST) as number;
    expect(level(PROTOTYPE_MODEL, START + h)).toBeLessThan(CREST);
    expect(level(PROTOTYPE_MODEL, START + h - 1 / 60)).toBeGreaterThanOrEqual(CREST - 0.01);
  });

  it('이미 낮으면 0시간', () => {
    // 첫 썰물 한가운데
    expect(hoursToEmerge(PROTOTYPE_MODEL, 6.149, CREST)).toBe(0);
  });

  it('꼭대기가 너무 낮아 닿지 않으면 null', () => {
    expect(hoursToEmerge(PROTOTYPE_MODEL, START, -30)).toBeNull();
    expect(emergeMinutes(PROTOTYPE_MODEL, START, -30, 60)).toBeNull();
    expect(emergeOnTarget(null)).toBe(false);
  });

  it('시간 압축이 클수록 실제 분이 짧다', () => {
    const a = emergeMinutes(PROTOTYPE_MODEL, START, CREST, 30) as number;
    const b = emergeMinutes(PROTOTYPE_MODEL, START, CREST, 60) as number;
    expect(a).toBeCloseTo(b * 2, 1);
  });

  it('이미 목표에 맞으면 옮기지 않아도 되고, 목표에서 벗어난 시작은 목표에 가깝게 옮긴다', () => {
    const s0 = suggestShift(PROTOTYPE_MODEL, START, CREST, 60);
    const m0 = emergeMinutes(PROTOTYPE_MODEL, START + s0, CREST, 60) as number;
    expect(Math.abs(m0 - 3)).toBeLessThanOrEqual(0.2);
    // 일부러 한 시간 일찍 시작한 경우
    const early = START - 1;
    const mEarly = emergeMinutes(PROTOTYPE_MODEL, early, CREST, 60);
    const s1 = suggestShift(PROTOTYPE_MODEL, early, CREST, 60);
    const m1 = emergeMinutes(PROTOTYPE_MODEL, early + s1, CREST, 60) as number;
    expect(Math.abs(m1 - 3)).toBeLessThanOrEqual(Math.abs((mEarly ?? 99) - 3) + 1e-9);
    expect(Math.abs(m1 - 3)).toBeLessThanOrEqual(0.2);
  });
});
