import { describe, expect, it } from 'vitest';
import { GameClock } from '../play/clock';
import { PROTOTYPE_MODEL as model } from '../tide/model';
import { extremeAfter, forecastAt } from '../tide/reading';
import type { Berth } from '../world/pier-plan';
import { boatReading, confirmedTarget, countHighs, longEnough, restMenu, restPlan, RestScene } from './rest';

// Frozen prototype thresholds for both ladders. E2E uses the live terrain and exit path.
function berth(side: -1|1): Berth {
  const dockBottom = side === -1 ? 1.33294209457 : 1.325;
  return {
    pierId:'ijak-pier', side, ladder:true, enabled:true, blockedReason:null,
    dockBottom, maxBottom:dockBottom, minWater:dockBottom + .95, maxWater:4.03,
    boat:{x:0,z:0,h:0}, foot:{x:0,z:0}, exit:[],
  };
}
const local = berth(-1);
const plaza = 70.7623, beach = 252.0534;
const menu = (t: number, comp = 60, meters: number | null = plaza, b: Berth | null = local, clear = true) =>
  restMenu({model, clock:{t,comp}, crest:-2, berth:b, meters, clear:()=>clear});

describe('seated tide forecast', () => {
  it('R02 keeps disabled extremes in order, permits 30 minutes exactly and declines stale choices', () => {
    const low = extremeAfter(model, 1.13, 'low')!.t;
    const before = menu(low - .5);
    const soon = menu(low - .5 + 1/3600);
    expect(before.choices[0]).toMatchObject({kind:'low',enabled:true,exposed:true});
    expect(soon.choices[0]).toMatchObject({kind:'low',enabled:false});
    expect(confirmedTarget(before, soon, 'low')).toBeNull();
    expect(confirmedTarget(before, menu(low + .1), 'low')).toBeNull();
    expect(menu(11).choices.map(c=>c.kind)).toEqual(['high','low']);
    const early = menu(4);
    expect(confirmedTarget(early, menu(4.1), 'low')).toBeCloseTo(low, 7);
    expect(confirmedTarget(early, menu(4, 120), 'low')).toBeNull();
    expect(confirmedTarget(early, menu(4, 60, plaza, berth(1)), 'low')).toBeNull();
    expect(confirmedTarget(early, menu(4, 60, plaza, local, false), 'board')).toBeNull();
  });

  it('R03 shows mooring status only for the local pier and never promises a blocked exit', () => {
    for (const b of [null, {...local,pierId:'other'}]) {
      const choices = menu(6, 60, plaza, b).choices;
      expect(choices).toHaveLength(2);
      expect(choices.every(c => c.boat === undefined)).toBe(true);
    }
    expect(menu(1.13).choices.map(c=>c.boat)).toEqual(['grounded','stillReady']);
    expect(menu(6).choices.map(c=>c.boat)).toEqual(['grounded','ready',undefined]);
    expect(menu(6, 60, plaza, local, false).choices.map(c=>c.boat)).toEqual(['grounded','blocked']);
    expect(menu(6, 60, null).choices).toHaveLength(2);
    for (const b of [local, berth(1)]) {
      expect(boatReading(b, 1.8, false, ()=>true)).toBe('grounded');
      expect(boatReading(b, 2.15, false, ()=>true)).toBe('shallow');
      expect(boatReading(b, 2.3, false, ()=>true)).toBe('ready');
      expect(boatReading({...b,enabled:false}, 3, false, ()=>true)).toBe('blocked');
      expect(boatReading(b, NaN, false, ()=>true)).toBe('blocked');
    }
  });

  it('R04 applies strict walking safety on the first usable window only', () => {
    const clock = new GameClock(1.13, 60, 7-1.13);
    const start = forecastAt(model, 1.13, -2, [local, berth(1)]);
    expect(start.windows.map(w=>clock.clockText(w.window![1]))).toEqual(['07:45','07:46']);
    for (const comp of [30,60,120]) {
      for (const meters of [plaza, beach]) {
        const exact = 2 * meters / 2.8 * comp / 3600;
        expect(longEnough(152, 152 + exact, meters, comp)).toBe(false);
        expect(longEnough(152, 152 + exact + 1e-6, meters, comp)).toBe(true);
        expect(longEnough(152, 152 + exact - 1e-6, meters, comp)).toBe(false);
        const { choices, shortWindow } = menu(6, comp, meters);
        if (comp === 120 && meters === beach) {
          expect(choices).toHaveLength(2);
          expect(shortWindow?.minutes).toBe(226);
        } else {
          expect(choices[2]).toMatchObject({kind:'board',minutes:226});
          expect(clock.clockText(choices[2].target!)).toBe('16:17');
        }
      }
    }
    const short = menu(152, 60);
    expect(short.choices).toHaveLength(2);
    expect(short.shortWindow).toEqual({start:223.95, minutes:44});
    expect(menu(152, 30).choices[2]).toMatchObject({target:223.95,minutes:44,kind:'board'});
  });
});

describe('rest scene timeline', () => {
  it('R05 preserves ordinary duration at the 12.5-hour boundary and counts only skipped highs', () => {
    for (const [hours, seconds] of [[1,6.2],[3,8.6],[6,12.2],[7.5,14],[12.5,14]]) {
      expect(restPlan(model, 0, hours, 'board')?.duration).toBeCloseTo(seconds, 8);
    }
    expect(restPlan(model, 0, 12.51, 'low')?.duration).toBe(14);
    expect(restPlan(model, 0, 12.51, 'board')?.duration).toBe(10.4);
    expect(restPlan({z0:0,terms:[]}, 0, 18, 'board')).toBeNull();
    const high = extremeAfter(model, 1, 'high')!.t;
    const second = extremeAfter(model, high, 'high')!.t;
    expect(countHighs(model, high, second)).toBe(0);
    expect(countHighs(model, high, second + .01)).toBe(1);
    expect(restPlan(model, 152, 223.95, 'board')?.long?.cycles).toBe(5);
    expect(restPlan(model, 166, 223.95, 'board')?.long?.cycles).toBe(4);
  });

  it('R06 holds each fade at the correct extreme and resumes only in the final segment', () => {
    const clock = new GameClock(152, 30);
    const plan = restPlan(model, 152, 223.95, 'board')!;
    const scene = new RestScene(clock, plan);
    scene.advance(4.3);
    expect(clock.t).toBe(plan.long!.first);
    expect(scene.opacity).toBeCloseTo(.5);
    scene.advance(.3);
    expect(clock.t).toBe(221.95);
    expect(scene.cycles).toBe(5);
    scene.advance(1.4);
    expect(clock.t).toBe(221.95);
    expect(scene.cycles).toBeNull();
    scene.advance(2.4);
    expect(clock.t).toBeCloseTo(222.95);
    scene.advance(2);
    expect(clock.t).toBe(223.95);
    expect(scene.done).toBe(true);
    expect(clock.skipping).toBe(false);
  });

  it('R06 interruption keeps the exact current time in every segment', () => {
    for (const t of [1,4.3,4.6,5,5.9,6.4,9]) {
      const clock = new GameClock(152, 30);
      const scene = new RestScene(clock, restPlan(model,152,223.95,'board')!);
      scene.advance(t);
      const before = clock.t;
      expect(before >= 221.95).toBe(t >= 4.6);
      scene.cancel();
      scene.advance(12);
      expect(clock.t).toBe(before);
      expect(scene.opacity).toBe(0);
      expect(clock.skipping).toBe(false);
      expect(clock.comp).toBe(30);
    }
  });

  it('consumes a single, uneven, or fixed set of frames without leaking natural speed', () => {
    for (const target of [157,223.95]) for (const step of [.01, .017, .47, 20]) {
      const clock = new GameClock(152,30);
      const plan = restPlan(model,152,target,'board')!;
      const scene = new RestScene(clock,plan);
      for (let t = 0; t < plan.duration; t += step) scene.advance(step);
      expect(scene.done).toBe(true);
      expect(clock.t).toBe(target);
      scene.advance(1);
      expect(clock.t).toBe(target);
      clock.advance(1);
      expect(clock.t).toBeCloseTo(target + 30/3600, 9);
    }
  });
});

describe('안개가 걷힐 때까지 안전한 자리에 앉아 기다리기', () => {
  const withFog = (t: number, target?: number | null) =>
    restMenu({ model, clock: { t, comp: 60 }, crest: -2, berth: local, meters: plaza,
      clear: () => true, fogClearTarget: target });

  it('안개가 있을 때만 기존 쉬어 가기 선택 뒤에 한 칸을 붙인다', () => {
    const before = withFog(5);
    for (const bad of [undefined, null, NaN, Infinity, 4, 5])
      expect(withFog(5, bad)).toEqual(before);
    const withChoice = withFog(5, 7.5);
    expect(withChoice.choices.slice(0, -1)).toEqual(before.choices);
    expect(withChoice.choices.at(-1)).toMatchObject({ kind: 'fog', enabled: true, target: 7.5 });
    expect(withChoice.choices.at(-1)?.water).toBeTypeOf('number');
  });

  it('확인 시 목표를 다시 확인하며 이미 끝났거나 바뀌었으면 진행하지 않는다', () => {
    const before = withFog(6, 7.5);
    expect(confirmedTarget(before, withFog(6.1, 7.5), 'fog')).toBe(7.5);
    expect(confirmedTarget(before, withFog(6.1, 8), 'fog')).toBeNull();
    expect(confirmedTarget(before, withFog(7.5, 7.5), 'fog')).toBeNull();
    expect(confirmedTarget(before, withFog(6.1), 'fog')).toBeNull();
  });

  it('쉬는 동안은 기존 GameClock과 동일한 시간 이동 및 취소를 사용한다', () => {
    const clock = new GameClock(5, 60);
    const plan = restPlan(model, 5, 7.5, 'fog')!;
    const scene = new RestScene(clock, plan);
    scene.advance(plan.duration);
    expect(scene.done).toBe(true);
    expect(clock.t).toBe(7.5);
    expect(clock.skipping).toBe(false);
    const c2 = new GameClock(5, 60), s2 = new RestScene(c2, plan);
    s2.advance(1.5);
    const current = c2.t;
    s2.cancel();
    s2.advance(100);
    expect(c2.t).toBe(current);
    expect(c2.skipping).toBe(false);
  });
});
