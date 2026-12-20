import { describe, expect, it } from 'vitest';
import { VisitMachine, IJAK_PIER_ID, type VisitFrame } from './visit';
import type { Greeting } from './greeting';

const waiting: Greeting = { revision: 1, phase: 'waiting', keys: [1], gapsMs: [0] };
const away: Greeting = { ...waiting, phase: 'away' };
const answered: Greeting = { ...waiting, phase: 'answered' };
const berth = { pierId: IJAK_PIER_ID, boat: { x: 0, z: 0 } };
const sea = (x: number, changes: Partial<VisitFrame> = {}): VisitFrame => ({
  x, z: 0, dt: .1, moving: true, blocked: false, ground: false, inPlaza: false, mode: 'boat', pierId: null, ...changes,
});
const plaza = (changes: Partial<VisitFrame> = {}): VisitFrame => ({
  x: 3, z: 4, dt: .1, moving: false, blocked: false, ground: true, inPlaza: true,
  mode: 'walk', pierId: IJAK_PIER_ID, ...changes,
});

/** 65 metres reached under normal continuous movement. Exactly on edge, never departed. */
function toBoundary(v: VisitMachine): void {
  v.act('board', berth, null, waiting);
  for (let x = 1; x <= 65; x++) expect(v.tick(sea(x), waiting)).toBeNull();
}

/** A normal return starts with action success; moving into the yard alone cannot arm. */
function returnToPier(v: VisitMachine): void {
  v.act('land', null, IJAK_PIER_ID, away);
}

describe('출항과 다시 배를 대는 인사', () => {
  it('접안 거리와 2초 실제 연속 항해를 엄격히 만족할 때만 away 요청을 낸다', () => {
    const v = new VisitMachine();
    toBoundary(v);
    expect(v.tick(sea(65), waiting)).toBeNull();
    expect(v.tick(sea(66), waiting)).toBeNull(); // crossing interval is not counted
    for (let i = 1; i < 20; i++) expect(v.tick(sea(66 + i), waiting)).toBeNull();
    expect(v.tick(sea(86), waiting)).toBe('away');
    expect(v.tick(sea(87), waiting)).toBeNull(); // one-time request, even before durable write
  });

  it('정지·경고로 연속 밖 항해가 깨진다', () => {
    const v = new VisitMachine();
    toBoundary(v);
    expect(v.tick(sea(66), waiting)).toBeNull();
    for (let i = 1; i <= 12; i++) expect(v.tick(sea(66 + i), waiting)).toBeNull();
    expect(v.tick(sea(79, { blocked: true }), waiting)).toBeNull();
    for (let i = 1; i <= 7; i++) expect(v.tick(sea(79 + i), waiting)).toBeNull();
    expect(v.tick(sea(86, { moving: false }), waiting)).toBeNull();
    for (let i = 1; i < 20; i++) expect(v.tick(sea(86 + i), waiting)).toBeNull();
    expect(v.tick(sea(106), waiting)).toBe('away');
  });

  it('롤북이나 검색으로 프레임 자체가 멈춰도 다시 연속 2초가 필요하다', () => {
    const v = new VisitMachine();
    toBoundary(v);
    expect(v.tick(sea(66), waiting)).toBeNull();
    for (let i = 1; i <= 12; i++) expect(v.tick(sea(66 + i), waiting)).toBeNull();
    v.pause();
    for (let i = 1; i < 20; i++) expect(v.tick(sea(78 + i), waiting)).toBeNull();
    expect(v.tick(sea(98), waiting)).toBe('away');
  });

  it('이동 없는 조종 및 위치 순간이동은 출항이 아니다', () => {
    const v = new VisitMachine();
    toBoundary(v);
    expect(v.tick(sea(250), waiting)).toBeNull();
    for (let i = 1; i <= 50; i++) expect(v.tick(sea(250 + i), waiting)).toBeNull();
    v.reset();
    v.act(null, berth, null, waiting);
    for (let i = 1; i <= 120; i++) expect(v.tick(sea(i), waiting)).toBeNull();
  });

  it('같은 자리 재하선, 실패한 승선, 다른 부두는 새 답례를 만들지 않는다', () => {
    const v = new VisitMachine();
    v.act('board', berth, null, waiting);
    v.act('land', null, IJAK_PIER_ID, waiting);
    for (let i = 0; i < 10; i++) expect(v.tick(plaza(), waiting)).toBeNull();
    v.act('board', { ...berth, pierId: 'other' }, null, waiting);
    for (let i = 1; i <= 120; i++) expect(v.tick(sea(i), waiting)).toBeNull();
    for (const pierId of [null, 'other']) {
      v.act('land', null, pierId, away);
      for (let i = 0; i < 10; i++) expect(v.tick(plaza(), away)).toBeNull();
    }
  });

  it('안전한 마당에서 0.4초 후 한 번만, 경사로나 잠금은 보류한다', () => {
    const v = new VisitMachine();
    returnToPier(v);
    for (const changes of [{ ground: false }, { inPlaza: false }, { blocked: true }]) {
      for (let i = 0; i < 10; i++) expect(v.tick(plaza(changes), away)).toBeNull();
    }
    for (let i = 0; i < 3; i++) expect(v.tick(plaza(), away)).toBeNull();
    expect(v.tick(plaza({ blocked: true }), away)).toBeNull();
    for (let i = 0; i < 3; i++) expect(v.tick(plaza(), away)).toBeNull();
    expect(v.tick(plaza(), away)).toBe('answer');
    for (let i = 0; i < 10; i++) expect(v.tick(plaza(), away)).toBeNull();
    v.act('land', null, IJAK_PIER_ID, answered);
    for (let i = 0; i < 10; i++) expect(v.tick(plaza(), answered)).toBeNull();
  });

  it('마당에 못 오고 승선·복구·새로고침하면 하선 번호만 사라진다', () => {
    const v = new VisitMachine();
    returnToPier(v);
    v.act('board', berth, null, away);
    for (let i = 0; i < 5; i++) expect(v.tick(plaza(), away)).toBeNull();
    returnToPier(v);
    v.reset();
    for (let i = 0; i < 5; i++) expect(v.tick(plaza(), away)).toBeNull();
    const restored = new VisitMachine();
    for (let i = 0; i < 5; i++) expect(restored.tick(plaza(), away)).toBeNull();
    returnToPier(restored);
    for (let i = 0; i < 3; i++) expect(restored.tick(plaza(), away)).toBeNull();
    expect(restored.tick(plaza(), away)).toBe('answer');
  });

  it('교체·삭제된 인사를 예전 하선에서 재생하지 않는다', () => {
    const v = new VisitMachine();
    returnToPier(v);
    expect(v.tick(plaza(), null)).toBeNull();
    for (let i = 0; i < 10; i++) expect(v.tick(plaza(), away)).toBeNull();
    returnToPier(v);
    const newer = { ...away, revision: 2 };
    for (let i = 0; i < 10; i++) expect(v.tick(plaza(), newer)).toBeNull();
  });
});
