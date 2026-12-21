import { describe, expect, it } from 'vitest';
import { blankCard, emptySoijak, type SoijakMemory } from './memory';
import { SOIJAK_PIER_ID as pier, SoijakVisitMachine } from './visit';
import type { VisitFrame } from '../ijak/visit';
import { deliverReply, markAway } from './letters';

const waiting: SoijakMemory = {
  ...emptySoijak(3), cards: [blankCard('s1')], nextCard: 2,
  reply: { cardId: 's1', revision: 1, phase: 'waiting' },
};
const away: SoijakMemory = { ...waiting, reply: { cardId: 's1', revision: 1, phase: 'away' } };
const berth = { pierId: pier, boat: { x: 0, z: 0 } };
const sea = (x: number, overrides: Partial<VisitFrame> = {}): VisitFrame => ({
  x, z: 0, dt: .1, mode: 'boat', moving: true, blocked: false, ground: false, inPlaza: false, pierId: null, ...overrides,
});
const yard = (overrides: Partial<VisitFrame> = {}): VisitFrame => ({
  x: 3, z: 4, dt: .2, mode: 'walk', moving: false, blocked: false, ground: true, inPlaza: true, pierId: pier, ...overrides,
});
function toBoundary(v: SoijakVisitMachine) {
  v.act('board', berth, null, waiting);
  for (let x = 1; x <= 65; x++) expect(v.tick(sea(x), waiting)).toBeNull();
  expect(v.tick(sea(65.01), waiting)).toBeNull(); // straddled interval is not counted
}
function land(v: SoijakVisitMachine, m = away) { v.act('land', null, pier, m, { x: 3, z: 4 }); }

describe('소이작도 방문 후보 (Q13~18)', () => {
  it('65m 경계와 1.99초는 불충분, 정지 후 다시 2.00초일 때 단 한 번 확정', () => {
    const v = new SoijakVisitMachine(); toBoundary(v);
    for (let i = 1; i <= 19; i++) expect(v.tick(sea(65.01 + i), waiting)).toBeNull();
    expect(v.tick(sea(85.01, { dt: .09 }), waiting)).toBeNull();
    expect(v.tick(sea(85.01), waiting)).toBeNull(); // input only, no movement
    for (let i = 1; i <= 19; i++) expect(v.tick(sea(85.01 + i), waiting)).toBeNull();
    const req = v.tick(sea(105.01), waiting);
    expect(req).toEqual({ kind: 'away', generation: 3, cardId: 's1', revision: 1 });
    expect(markAway(waiting, req!)).toEqual(away);
    expect(v.tick(sea(106.01), waiting)).toBeNull();
  });
  it('0.251초와 정지/잠금은 연속성 단절, 순간 이동은 후보 폐기', () => {
    const v = new SoijakVisitMachine(); toBoundary(v);
    for (let i = 1; i <= 10; i++) expect(v.tick(sea(65.01 + i), waiting)).toBeNull();
    expect(v.tick(sea(76.01, { dt: .251 }), waiting)).toBeNull();
    for (let i = 1; i <= 10; i++) expect(v.tick(sea(76.01 + i), waiting)).toBeNull();
    v.pause();
    for (let i = 1; i <= 10; i++) expect(v.tick(sea(86.01 + i), waiting)).toBeNull();
    expect(v.tick(sea(97.01, { moving: false }), waiting)).toBeNull();
    for (let i = 1; i <= 10; i++) expect(v.tick(sea(97.01 + i), waiting)).toBeNull();
    expect(v.tick(sea(108.01, { blocked: true }), waiting)).toBeNull();
    expect(v.tick(sea(400), waiting)).toBeNull();
    for (let i = 1; i <= 40; i++) expect(v.tick(sea(400 + i), waiting)).toBeNull();
  });
  it('다른 선석·같은 자리 재하선·새로고침·밀기·복구로 답장이 생성되지 않음', () => {
    const v = new SoijakVisitMachine();
    v.act('board', berth, null, waiting);
    v.act('land', null, pier, waiting);
    for (let i = 0; i < 10; i++) expect(v.tick(yard(), waiting)).toBeNull();
    v.act('board', { ...berth, pierId: 'ijak-pier' }, null, waiting);
    for (let i = 1; i <= 100; i++) expect(v.tick(sea(i), waiting)).toBeNull();
    for (const other of [null, 'ijak-pier']) {
      v.act('land', null, other, away);
      for (let i = 0; i < 5; i++) expect(v.tick(yard(), away)).toBeNull();
    }
    land(v); v.act('push', null, null, away);
    land(v); v.reset();
    for (const machine of [v, new SoijakVisitMachine()]) for (let i = 0; i < 5; i++) expect(machine.tick(yard(), away)).toBeNull();
    expect(away.reply?.phase).toBe('away');
  });
  it('마당 0.39초에서 나간 뒤 0.40초 안전하게 체류해야 도장과 편지 1통', () => {
    const v = new SoijakVisitMachine(); land(v);
    expect(v.tick(yard(), away)).toBeNull();
    expect(v.tick(yard({ dt: .19 }), away)).toBeNull();
    expect(v.tick(yard({ inPlaza: false }), away)).toBeNull();
    for (const bad of [{ ground: false }, { dt: .251 }, { blocked: true }]) {
      expect(v.tick(yard(), away)).toBeNull(); expect(v.tick(yard(bad), away)).toBeNull();
    }
    expect(v.tick(yard(), away)).toBeNull();
    const req = v.tick(yard(), away);
    expect(req).toEqual({ kind: 'answer', generation: 3, cardId: 's1', revision: 1 });
    const after = deliverReply(away, req!)!;
    expect(after.cards[0].answeredRevision).toBe(1);
    expect(after.letters.map(l => l.id)).toEqual(['s1-r1']);
    expect(after.reply?.phase).toBe('delivered');
    expect(deliverReply(after, req!)).toBeNull();
    expect(v.tick(yard(), away)).toBeNull();
  });
  it('다른 카드 같은 revision, 다른 세대, 다른 revision 모두 출항/귀항 후보 폐기', () => {
    const variants: SoijakMemory[] = [
      { ...away, generation: 4 },
      { ...away, cards: [blankCard('s2')], reply: { cardId: 's2', revision: 1, phase: 'away' } },
      { ...away, cards: [{ ...blankCard('s1'), revision: 2 }], reply: { cardId: 's1', revision: 2, phase: 'away' } },
    ];
    const v = new SoijakVisitMachine();
    for (const change of variants) {
      land(v); expect(v.tick(yard(), change)).toBeNull();
      for (let i = 0; i < 10; i++) expect(v.tick(yard(), away)).toBeNull();
      toBoundary(v); expect(v.tick(sea(66), { ...change, reply: { ...change.reply!, phase: 'waiting' } })).toBeNull();
      for (let i = 0; i < 30; i++) expect(v.tick(sea(67+i), waiting)).toBeNull();
    }
  });
  it('대기 편지를 비워도 이미 막힌 현재 하선은 재개하지 않음', () => {
    const v = new SoijakVisitMachine();
    const full = { ...away, pendingLetter: { id: 's2-r1', cardId: 's2', revision: 1, bookmark: 'boat', template: 'boat', read: false } as const };
    land(v, full);
    for (let i = 0; i < 10; i++) expect(v.tick(yard(), away)).toBeNull();
    land(v); expect(v.tick(yard(), away)).toBeNull();
    expect(v.tick(yard(), full)).toBeNull();
    for (let i = 0; i < 10; i++) expect(v.tick(yard(), away)).toBeNull();
    land(v); expect(v.tick(yard(), away)).toBeNull(); expect(v.tick(yard(), away)?.kind).toBe('answer');
  });
  it('정상적인 하선 좌표를 알고 있으면 마당 순간이동으로 시작하지 못함', () => {
    const v = new SoijakVisitMachine();
    v.act('land', null, pier, away, {x: 100,z: 100});
    for (let i = 0; i < 10; i++) expect(v.tick(yard(), away)).toBeNull();
  });
});
