import { describe, expect, it } from 'vitest';
import { combineInput, stickAxes } from './input';

const keys = (...k: string[]) => new Set(k);
const zero = { x: 0, y: 0 };

describe('키보드·조이스틱 합치기', () => {
  it('W·방향키 위는 앞(+y), S·아래는 뒤(−y)', () => {
    expect(combineInput(zero, keys('KeyW'))).toEqual({ x: 0, y: 1 });
    expect(combineInput(zero, keys('ArrowUp'))).toEqual({ x: 0, y: 1 });
    expect(combineInput(zero, keys('KeyS'))).toEqual({ x: 0, y: -1 });
  });

  it('D·오른쪽은 +x, A·왼쪽은 −x', () => {
    expect(combineInput(zero, keys('KeyD')).x).toBe(1);
    expect(combineInput(zero, keys('ArrowLeft')).x).toBe(-1);
  });

  it('반대 키를 같이 누르면 서로 지운다', () => {
    expect(combineInput(zero, keys('KeyW', 'KeyS'))).toEqual({ x: 0, y: 0 });
  });

  it('조이스틱 값에 키를 더해도 −1~1을 넘지 않는다', () => {
    const r = combineInput({ x: 0.8, y: 0.5 }, keys('KeyD', 'KeyW'));
    expect(r).toEqual({ x: 1, y: 1 });
  });

  it('아무것도 안 누르면 0', () => {
    expect(combineInput(zero, keys())).toEqual(zero);
  });
});

describe('화면 조이스틱', () => {
  it('오른쪽으로 28 px는 x 0.5, 화면 위쪽으로 28 px는 y +0.5', () => {
    expect(stickAxes(28, 0).axes.x).toBeCloseTo(0.5);
    expect(stickAxes(0, -28).axes.y).toBeCloseTo(0.5);
    expect(stickAxes(0, 28).axes.y).toBeCloseTo(-0.5);
  });

  it('반지름(56 px)을 넘으면 손잡이를 가장자리에 붙인다', () => {
    const r = stickAxes(112, 0);
    expect(r.dx).toBeCloseTo(56);
    expect(r.axes.x).toBeCloseTo(1);
    const d = stickAxes(100, 100);
    expect(Math.hypot(d.dx, d.dy)).toBeCloseTo(56, 6);
    expect(Math.hypot(d.axes.x, d.axes.y)).toBeCloseTo(1, 6);
  });
});
