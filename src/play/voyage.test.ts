import { describe, expect, it } from 'vitest';
import { emptySeamanship, mergeSeamanship, type SeamanshipDelta, type SeamanshipMemory } from '../journal/seamanship';
import { StampBook } from '../journal/stamps';
import { PROTOTYPE_MODEL, rate, type TideModel } from '../tide/model';
import { buildPierSites } from '../world/pier-plan';
import { GameClock } from './clock';
import { PlaySession } from './session';
import { Voyage } from './voyage';

const main = 'ijak-pier', small = 'soijak-pier', third = 'seungbong-pier';
const terrain = (_x: number, z: number) => z < 0 ? .5 : z < 3 ? 2 + 3.1 * z / 3 : 5.1;
const sites = buildPierSites([main, small, third].map((id, i) => ({
  id, name: id, x: 180 * (i - 1), z: 0, len: 30, dirDeg: 0
})), terrain, terrain, {limit: 470});
const buoy = {x: 0, z: -160};
const bar = {x: -370, z: -225, crest: -2};
const road = {x: 300, z: -225, crest: -1};

function setup(regionId = 'ijak', model: TideModel = PROTOTYPE_MODEL, craft = true) {
  const log: SeamanshipDelta[] = [];
  const clock = new GameClock(0, 60);
  const stamps = new StampBook();
  const p = new PlaySession({size: 1000, model, clock, bar, road, heightAt: terrain,
    pier: {sites, terrainSurface: terrain}, stamps,
    events: {toast() {}, warn() {}, tone() {}, missed() {}}});
  p.reset({x: 0, z: -120, h: 0});
  const v = new Voyage({regionId, model, size: 1000, buoy, bar, road, generation: 1},
    craft ? d => log.push(d) : undefined);
  v.setSeamark(true);
  const memory = () => log.reduce<SeamanshipMemory>(
    (m, d) => mergeSeamanship(m, d, {nav: true, rope: true, rest: true, lesson: true}).memory,
    emptySeamanship(1, true));
  const place = (id: string, side = 1) => {
    const berth = sites.find(s => s.id === id)!.berths.find(b => b.side === side)!;
    Object.assign(p.boat, berth.boat);
    p.boat.v = 0;
    p.refresh();
  };
  const sample = (throttle = 1, lever = false, dt = .05, dx = .1, blocked = false) =>
    v.sample(p, dt, clock.t, p.at.x - dx, p.at.z, throttle, lever, blocked);
  const land = (night = false) => {
    expect(p.displayAct()).toBe('land');
    expect(p.doAct()).toBe('land');
    return v.land(p, clock.t, night);
  };
  const board = () => {
    p.update(.2, {x:0, y:0}, 0);
    const before = p.mooring?.berth.pierId ?? null;
    expect(p.displayAct()).toBe('board');
    expect(p.doAct()).toBe('board');
    v.board(before);
    p.update(.2, {x:0, y:0}, 0);
  };
  return {log, v, p, clock, memory, place, sample, land, board, stamps};
}

describe('실제 선석에서 시작하고 끝난 한 구간', () => {
  it.each([
    [undefined, false, 'solo'],
    ['doyun', false, 'resident'],
    ['guide', false, 'guide'],
    [undefined, true, 'position'],
    ['yeonok', true, 'residentPosition'],
    ['guide', true, 'guidePosition']
  ] as const)('도움 조합 %s, 위치 공개 %s → %s', (speaker, reveal, key) => {
    const {v, memory, place, sample, land, board, log} = setup();
    place(main);
    land();
    if (speaker) v.hint(small, speaker);
    board();
    if (reveal) v.reveal(false, false);
    place(small);
    sample();
    const count = log.length;
    land();
    expect(log.length).toBe(count + 1);
    expect(log.at(-1)?.deeds).toEqual(expect.arrayContaining(['nav.cross', 'dock.first', 'dock.clear']));
    expect(memory().notes[key]?.target).toBe(small);
    expect(memory().deeds.filter(x => x.startsWith('nav.'))).toEqual(['nav.cross']);
    expect(v.takeSoijakQuestion()).toBe(true);
    expect(v.takeSoijakQuestion()).toBe(false);
    board();
    place(main);
    sample();
    land(true);
    expect(log.at(-1)?.notes).toEqual({solo:{target:main}});
    expect(memory().deeds).toContain('nav.home');
    expect(memory().deeds).not.toContain('nav.link');
  });

  it('첫 위치나 성공한 바로 가기에서 출발 선석을 추측하지 않는다', () => {
    const {v, memory, place, land, board} = setup();
    place(main);
    land();
    board();
    v.reset();
    place(small);
    land();
    expect(memory().facts.landed).toEqual([main, small]);
    expect(memory().facts.linked).toEqual([]);
    expect(memory().deeds).not.toContain('dock.clear');
    expect(v.soijakArrival).toBe(false);
  });

  it('단독 물표 판의 질문은 솜씨를 저장하지 않고도 열린다', () => {
    const {v, log, place, sample, land} = setup('ijak', PROTOTYPE_MODEL, false);
    v.board(main);
    place(small);
    sample();
    land();
    expect(v.takeSoijakQuestion()).toBe(true);
    expect(log).toEqual([]);
  });

  it('취소한 짚기를 제외하고, 비교 결과를 공개하면 가까운 사실과 도움을 기록한다', () => {
    const {v, memory, place, sample, land} = setup();
    v.board(main);
    v.reveal(true, false);
    v.reveal(true, true);
    v.reveal(true, false);
    place(small);
    sample();
    land();
    expect(memory().notes).toEqual({near:true, position:{target:small}});
    expect(memory().deeds).toContain('nav.guess');
  });

  it('다른 목적지 설명과 여러 화자를 구별한다', () => {
    const {v, memory, place, sample, land, board} = setup();
    v.board(main);
    v.hint(third, 'doyun');
    place(small);
    sample();
    land();
    v.hint(third, 'doyun');
    v.hint(third, 'yeonok');
    v.hint(third, 'guide');
    board();
    place(third);
    sample();
    land();
    expect(memory().notes).toEqual({plain:{target:small}, resident:{target:third}});
    expect(memory().deeds).toContain('nav.link');
  });

  it.each(['off', 'jump', 'drift', 'turn', 'blocked'])('%s 구간에서 건너가기 제외', kind => {
    const {v, memory, place, sample, land, p} = setup();
    v.board(main);
    place(small);
    if (kind === 'off') { v.setSeamark(false); v.setSeamark(true); }
    if (kind === 'jump') v.sample(p, .05, 0, p.boat.x - 61, p.boat.z, 1, false);
    sample(kind === 'drift' ? 0 : 1, true, .05, kind === 'turn' ? 0 : .1, kind === 'blocked');
    land();
    expect(memory().deeds).not.toContain('nav.cross');
    if (kind === 'turn' || kind === 'drift' || kind === 'blocked') {
      expect(memory().deeds).not.toContain('dock.lever');
      expect(memory().deeds).not.toContain('dock.clear');
      expect(memory().facts.cycles).toEqual([]);
    }
  });

  it.each([true, false])('두 계산 사이에 배를 옮기면 이전 조종을 이어받지 않는다 (새 조종 %s)', move => {
    const {v, memory, place, sample, land} = setup();
    v.board(main);
    place(main);
    sample();
    place(small);
    if (move) sample();
    land();
    expect(memory().deeds).not.toContain('nav.cross');
    expect(memory().deeds.includes('dock.clear')).toBe(move);
  });

  it('선석 면을 바꿔도 단 한 번의 반동을 보존하고 다음 접근에서 해제한다', () => {
    const {p, v, place, sample, land, board, log} = setup();
    place(main);
    p.lastApproachSpeed = 0;
    sample(0);
    p.lastApproachSpeed = null;
    v.pause();
    place(main, -1);
    sample(-1, true);
    land();
    expect(log.at(-1)?.deeds).toContain('dock.lever');
    expect(log.at(-1)?.deeds).not.toContain('dock.clear');
    board();
    p.lastApproachSpeed = .1;
    sample();
    Object.assign(p.boat, {z: -110});
    p.lastApproachSpeed = null;
    sample();
    place(main);
    sample();
    land();
    expect(log.at(-1)?.deeds).toContain('dock.clear');
    expect(log.at(-1)?.deeds).not.toContain('nav.cross');
  });
});

describe('같은 기기에서 이어지는 물때와 줄', () => {
  it('실제 하선 시각의 변화율과 밤을 보존하고 한 정박을 한 번만 처리한다', () => {
    const {v, clock, log, memory, place, land, board} = setup();
    clock.t = 18 + 35 / 60 - 5.87;
    place(main);
    const id = land(true);
    const before = log.length;
    clock.t = 0;
    v.moored(id, 'generous');
    v.moored(id, 'tight');
    expect(log.length).toBe(before + 1);
    expect(log.at(-1)?.deeds).toEqual(expect.arrayContaining(['rope.first', 'rope.ebb', 'rope.night']));
    board();
    place(small);
    const skipped = land();
    v.moored(skipped, null);
    v.moored(skipped, 'generous');
    expect(memory().facts.tied).toEqual([main]);
    expect(memory().facts.landed).toEqual([main, small]);
  });

  it.each([-2e-9, -1e-9, 0, 2e-9])('R06 높은 물에서 실제 하선 변화율 %s와 넉넉한 줄', velocity => {
    const model = {z0:3.9, terms:[{name:'threshold', speed:180/Math.PI, amp:-velocity, phase:-90}]};
    expect(rate(model, 0)).toBe(velocity);
    const {v, place, land, memory} = setup('ijak', model);
    place(main);
    v.moored(land(), 'generous');
    expect(memory().deeds).toContain('rope.first');
    expect(memory().deeds.includes('rope.ebb')).toBe(velocity === -2e-9);
  });

  it('모든 선석의 직접 완료, 낮은 사다리, 도윤 연습, 사진 쌍, 쉬어 가기를 구분한다', () => {
    const {v, clock, memory, place, land, board} = setup();
    clock.t = 1.13;
    for (const id of [main, small, third]) {
      place(id);
      v.moored(land(), 'tight');
      board();
    }
    v.lesson(1);
    v.rest(1);
    v.pair('buoy', 1);
    expect(memory().deeds).not.toContain('tide.pair');
    v.pair('buoy-keunpulan', 1);
    expect(memory().deeds).toEqual(expect.arrayContaining([
      'dock.all', 'dock.ladder', 'rope.all', 'rope.lesson', 'tide.pair', 'tide.rest'
    ]));
    expect(memory().deeds).not.toContain('rope.ebb');
  });

  it('사리와 조금의 실제 조종은 각 한 번, 표류·건너뛰기 제외', () => {
    const {clock, sample, memory, log} = setup();
    sample();
    sample();
    clock.t = 7 * 24;
    sample(0);
    sample(1, true, .05, .1, true);
    expect(memory().facts.cycles).toEqual(['spring']);
    sample(-1);
    sample();
    expect(memory().deeds).toContain('tide.cycle');
    expect(log).toHaveLength(2);
  });

  it('이작에서 기존 도장이 있어도 실제 발견 조건을 다시 확인한다', () => {
    const {p, v, memory, sample, stamps} = setup();
    stamps.load([{id:'bar-found', clock:'09:00', level:-3, title:'풀등'}]);
    expect(memory().deeds).toEqual([]);
    v.hint('pul-deung', 'doyun');
    p.lv = -2.02;
    Object.assign(p.boat, bar);
    sample(0);
    expect(memory().deeds).not.toContain('tide.bar');
    p.lv = -2.03;
    sample(0);
    expect(memory().deeds).toContain('tide.bar');
    expect(memory().notes.bar?.speaker).toBe('doyun');
    Object.assign(p.boat, road);
    sample(0);
    expect(memory().deeds).toContain('tide.road');
  });

  it.each(['return', 'missed', 'reset', 'other'])('풀등 꼭대기 이후 %s', action => {
    const {p, v, sample, memory} = setup();
    p.mode = 'walk';
    Object.assign(p.pl, bar);
    expect(v.land(p, 0, false)).toBe(0);
    sample();
    if (action === 'missed') { p.missedOpen = true; sample(); }
    if (action === 'reset') v.reset();
    v.board(action === 'other' ? main : null);
    expect(memory().deeds.includes('tide.back')).toBe(action === 'return');
  });

  it('연습 권역에서 본편 솜씨가 생기지 않는다', () => {
    const {p, v, sample, place, land, log} = setup('practice');
    p.lv = -3;
    Object.assign(p.boat, bar);
    v.reveal(true, true);
    sample();
    v.lesson(1);
    v.pair('buoy-keunpulan', 1);
    v.rest(1);
    place(main);
    v.moored(land(), 'tight');
    expect(log).toEqual([]);
  });
});

describe('연속 머묾과 삭제 세대', () => {
  it('14m 경계에서 0.4초 연속이어야 하며 멈춤과 긴 프레임을 더하지 않는다', () => {
    const {p, v, memory, sample} = setup();
    v.hint('buoy-keunpulan', 'yeonok');
    Object.assign(p.boat, {x: 14, z: buoy.z});
    sample(0, false, .2);
    sample(0, false, .2);
    expect(memory().deeds).not.toContain('nav.buoy');
    sample(1, false, .2);
    v.pause();
    sample(0, false, .2);
    sample(0, false, .3);
    sample(0, false, .2);
    expect(memory().deeds).not.toContain('nav.buoy');
    sample(0, false, .2);
    expect(memory().deeds).toContain('nav.buoy');
    expect(memory().notes.buoy?.speaker).toBe('yeonok');
  });

  it('삭제 전 정박과 대화·사진·휴식의 뒤늦은 완료를 무시한다', () => {
    const {v, p, place, land, log} = setup();
    place(small);
    const id = land();
    v.changeGeneration(2, p);
    v.changeGeneration(2, p);
    v.moored(id, 'tight');
    v.lesson(1);
    v.rest(1);
    v.pair('soijak-lookout', 1);
    expect(log).toHaveLength(1);
    v.lesson(2);
    expect(log.at(-1)).toEqual({generation:2,deeds:['rope.lesson']});
    // 비우기 트랜잭션이 취소된 경우 Journal에서 실제 기기 세대로 되돌린다.
    v.changeGeneration(1, p);
    v.rest(1);
    expect(log.at(-1)).toEqual({generation:1,deeds:['tide.rest']});
  });

  it('삭제 시점의 풀등과 부표는 이탈하고 다시 들어와야 기록한다', () => {
    const {p, v, sample, log} = setup();
    p.lv = -3;
    Object.assign(p.boat, bar);
    v.changeGeneration(2, p);
    sample(0);
    expect(log).toEqual([]);
    Object.assign(p.boat, buoy);
    sample(0);
    v.changeGeneration(3, p);
    for (let i = 0; i < 8; i++) sample();
    expect(log.some(d => d.deeds?.includes('nav.buoy'))).toBe(false);
    Object.assign(p.boat, bar);
    sample();
    expect(log.some(d => d.deeds?.includes('tide.bar'))).toBe(true);
    Object.assign(p.boat, buoy);
    for (let i = 0; i < 8; i++) sample();
    expect(log.some(d => d.deeds?.includes('nav.buoy'))).toBe(true);
  });
});
