import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayInput, combineInput, stickAxes, stickRadius } from './input';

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

  it('상자 크기에 맞춰 조이스틱 반지름을 비례로 줄인다', () => {
    expect(stickRadius(150)).toBe(56);
    expect(stickRadius(124)).toBeCloseTo((56 * 124) / 150, 6);
    expect(stickRadius(0)).toBe(56);
  });
});

describe('PlayInput 잠금·시트·단축키·드래그', () => {
  type Handler = (e: Record<string, unknown>) => void;
  function makeTarget() {
    const map = new Map<string, Set<Handler>>();
    return {
      style: { transform: '' },
      addEventListener(type: string, fn: Handler, opts?: { signal?: AbortSignal }) {
        if (!map.has(type)) map.set(type, new Set());
        map.get(type)!.add(fn);
        opts?.signal?.addEventListener('abort', () => map.get(type)?.delete(fn), { once: true });
      },
      emit(type: string, e: Record<string, unknown> = {}) {
        for (const fn of [...(map.get(type) ?? [])]) fn(e);
      },
      setPointerCapture: () => undefined,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 150, height: 150 }),
    };
  }

  let cleanup: (() => void) | null = null;
  afterEach(() => {
    cleanup?.();
    cleanup = null;
  });

  function setup() {
    const win = makeTarget();
    const canvas = makeTarget();
    const stick = makeTarget();
    const knob = makeTarget();
    const prevAdd = (globalThis as Record<string, unknown>).addEventListener;
    const prevElem = (globalThis as Record<string, unknown>).Element;
    class FakeElement {}
    (globalThis as Record<string, unknown>).Element = FakeElement;
    (globalThis as Record<string, unknown>).addEventListener = win.addEventListener.bind(win);
    const input = new PlayInput(
      canvas as unknown as HTMLElement,
      stick as unknown as HTMLElement,
      knob as unknown as HTMLElement,
    );
    cleanup = () => {
      input.dispose();
      (globalThis as Record<string, unknown>).addEventListener = prevAdd;
      (globalThis as Record<string, unknown>).Element = prevElem;
    };
    return { win, canvas, stick, knob, input };
  }

  it('Ctrl/Meta/Alt 조합 키는 브라우저 단축키로 넘기고 게임 기능을 부르지 않는다', () => {
    const { win, input } = setup();
    input.locked = false;
    const card = vi.fn();
    const shot = vi.fn();
    const journal = vi.fn();
    const map = vi.fn();
    input.handlers = { card, shot, journal, map };

    for (const mod of ['ctrlKey', 'metaKey', 'altKey'] as const) {
      win.emit('keydown', { code: 'KeyC', [mod]: true, preventDefault: vi.fn() });
      win.emit('keydown', { code: 'KeyF', [mod]: true, preventDefault: vi.fn() });
      win.emit('keydown', { code: 'KeyJ', [mod]: true, preventDefault: vi.fn() });
      win.emit('keydown', { code: 'KeyM', [mod]: true, preventDefault: vi.fn() });
    }
    expect(card).not.toHaveBeenCalled();
    expect(shot).not.toHaveBeenCalled();
    expect(journal).not.toHaveBeenCalled();
    expect(map).not.toHaveBeenCalled();
  });

  it('시트가 열려 있으면 이동과 E/F/V는 막고 방향키 preventDefault도 하지 않으며 J/C/M/Esc만 받는다', () => {
    const { win, input } = setup();
    input.locked = false;
    const act = vi.fn();
    const shot = vi.fn();
    const view = vi.fn();
    const journal = vi.fn();
    const card = vi.fn();
    const map = vi.fn();
    const escape = vi.fn();
    input.handlers = { act, shot, view, journal, card, map, escape };

    win.emit('keydown', { code: 'KeyW', preventDefault: vi.fn() });
    expect(input.read().y).toBe(1);

    input.sheetOpen = true;
    expect(input.read()).toEqual({ x: 0, y: 0 });
    expect(input.keys.size).toBe(0);

    const arrowPrevent = vi.fn();
    win.emit('keydown', { code: 'ArrowDown', preventDefault: arrowPrevent });
    expect(arrowPrevent).not.toHaveBeenCalled();

    win.emit('keydown', { code: 'KeyE', preventDefault: vi.fn() });
    win.emit('keydown', { code: 'KeyF', preventDefault: vi.fn() });
    win.emit('keydown', { code: 'KeyV', preventDefault: vi.fn() });
    expect(act).not.toHaveBeenCalled();
    expect(shot).not.toHaveBeenCalled();
    expect(view).not.toHaveBeenCalled();

    win.emit('keydown', { code: 'KeyJ', preventDefault: vi.fn() });
    win.emit('keydown', { code: 'KeyC', preventDefault: vi.fn() });
    win.emit('keydown', { code: 'KeyM', preventDefault: vi.fn() });
    win.emit('keydown', { code: 'Escape', preventDefault: vi.fn() });
    expect(journal).toHaveBeenCalledTimes(1);
    expect(card).toHaveBeenCalledTimes(1);
    expect(map).toHaveBeenCalledTimes(1);
    expect(escape).toHaveBeenCalledTimes(1);
  });

  it('잠금(locked=true)이나 blur 시 조이스틱·키·드래그 상태를 비운다', () => {
    const { win, stick, knob, input } = setup();
    input.locked = false;
    win.emit('keydown', { code: 'KeyW', preventDefault: vi.fn() });
    stick.emit('pointerdown', { pointerId: 1, clientX: 75, clientY: 25, preventDefault: vi.fn() });
    expect(input.read().y).toBeGreaterThan(0);
    expect(knob.style.transform).toContain('translate(');

    win.emit('blur');
    expect(input.read()).toEqual({ x: 0, y: 0 });
    expect(knob.style.transform).toBe('');

    stick.emit('pointerdown', { pointerId: 2, clientX: 120, clientY: 75, preventDefault: vi.fn() });
    expect(input.read().x).toBeGreaterThan(0);
    input.locked = true;
    input.locked = false;
    expect(input.read()).toEqual({ x: 0, y: 0 });
  });

  it('카메라 드래그는 다른 포인터의 pointerup에 끊기지 않고, lostpointercapture에서 해제된다', () => {
    const { canvas, input } = setup();
    input.locked = false;
    canvas.emit('pointerdown', { pointerId: 10, clientX: 100, clientY: 100 });
    // 다른 손가락(11)을 떼어도 10번 드래그는 계속된다
    canvas.emit('pointerup', { pointerId: 11 });
    canvas.emit('pointermove', { pointerId: 10, pointerType: 'touch', clientX: 150, clientY: 100 });
    expect(input.camYaw).toBeCloseTo(50 * 0.006, 6);

    canvas.emit('lostpointercapture', { pointerId: 10 });
    const yawBefore = input.camYaw;
    canvas.emit('pointermove', { pointerId: 10, pointerType: 'touch', clientX: 200, clientY: 100 });
    expect(input.camYaw).toBe(yawBefore);
  });
});
