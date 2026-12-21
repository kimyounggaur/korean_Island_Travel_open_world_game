import { describe, expect, it } from 'vitest';
import { HOLD_MS, MooringHands } from './mooring-hands';

function trace(h: MooringHands, ...degrees: number[]) {
  for (const d of degrees) h.move(60*Math.cos(d*Math.PI/180),60*Math.sin(d*Math.PI/180));
}

describe('손으로 배 매기', () => {
  it('R04 · 걸기 허용 거리를 넓히고 네 번째 유효한 시도는 돕는다', () => {
    const h = new MooringHands();
    h.hook(NaN); h.hook(-1);
    for (const r of [24,32,44]) {
      expect(h.hookRadius).toBe(r);
      h.hook(r+0.01);
      expect(h.step).toBe('hook');
    }
    h.hook(Infinity);
    expect(h.step).toBe('hook');
    h.hook(500);
    expect(h.step).toBe('wrap');
    const edge = new MooringHands();
    edge.hook(24);
    expect(edge.step).toBe('wrap');
  });
  it('R04 · ±π를 지나며 되감은 양은 빼고 손을 떼면 완성된 반 바퀴만 남긴다', () => {
    const h = new MooringHands();
    h.hook();
    trace(h, 150,-120,-165);
    expect(h.turns).toBeCloseTo(1/8);
    trace(h, -120,-30,30);
    expect(h.turns).toBeCloseTo(2/3);
    h.release();
    expect(h.turns).toBe(.5);
    trace(h, 90,0,-90);
    expect(h.turns).toBe(1);
    trace(h, 0,90,180,270);
    expect(h.step).toBe('knot');
    expect(h.turns).toBe(2);
  });
  it('중심을 지나거나 90° 넘게 건너뛰면 그 구간을 세지 않는다', () => {
    const h = new MooringHands();
    h.hook();
    trace(h, 0,91,-89,80);
    h.move(16,0);
    trace(h, -20);
    h.move(NaN,10);
    trace(h, 60);
    expect(h.turns).toBe(0);
    trace(h, 150,-120);
    expect(h.halfTurns).toBe(1);
  });
  it('반 바퀴 경계를 넘은 표본에서 되돌리면 초과한 양만 뺀다', () => {
    const h = new MooringHands();
    h.hook();
    trace(h,0,80,160,210,180);
    expect(h.turns).toBeCloseTo(.5);
    trace(h,120,60,0);
    expect(h.turns).toBeCloseTo(1);
  });
  it('R04 · 세 번 빗나간 매듭 한 칸만 이은 뒤 다음 칸을 다시 기다린다', () => {
    const h = new MooringHands(true);
    h.join(false); h.join(false);
    expect(h.knotIndex).toBe(0);
    h.join(false);
    expect(h.knotIndex).toBe(1);
    expect(h.knotMisses).toBe(0);
    h.join(false); h.join();
    expect(h.step).toBe('knot');
    h.join(); h.join();
    expect(h.step).toBe('closing');
    expect(h.knotIndex).toBe(3);
    expect(h.choose()).toBe(false);
  });
  it('R05 · 단추와 혼합 조작은 같은 길이 선택 한 번으로 끝난다', () => {
    for (const mixed of [false,true]) {
      const h = new MooringHands();
      h.wind(); h.join(); h.shortcut();
      expect(h.step).toBe('hook');
      h.hook();
      h.shortcut();
      expect(h.step).toBe('wrap');
      if (mixed) trace(h,0,90,180);
      h.wind(); h.wind();
      expect(h.step).toBe('knot');
      h.join(); h.join();
      expect(h.choose()).toBe(false);
      h.join();
      expect(h.step).toBe('length');
      expect(h.choose()).toBe(true);
      expect(h.choose()).toBe(false);
    }
  });
  it('간편 동작도 걸기와 직접 길이 선택을 남긴다', () => {
    expect(HOLD_MS).toBe(600);
    const h = new MooringHands(false,true);
    h.shortcut();
    expect(h.step).toBe('hook');
    h.hook(); h.shortcut();
    expect(h.step).toBe('length');
    expect(h.choose()).toBe(true);
    const lesson = new MooringHands(true,true);
    lesson.shortcut();
    expect(lesson.step).toBe('knot');
  });
});
