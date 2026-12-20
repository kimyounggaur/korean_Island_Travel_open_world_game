import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayInput, combineInput, stickAxes, stickRadius } from './input';
import { Lever } from './lever';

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
    const run = makeTarget();
    const doc = Object.assign(makeTarget(), { hidden: false });
    const prevAdd = (globalThis as Record<string, unknown>).addEventListener;
    const prevElem = (globalThis as Record<string, unknown>).Element;
    const prevDoc = (globalThis as Record<string, unknown>).document;
    class FakeElement {}
    (globalThis as Record<string, unknown>).Element = FakeElement;
    (globalThis as Record<string, unknown>).addEventListener = win.addEventListener.bind(win);
    (globalThis as Record<string, unknown>).document = doc;
    const input = new PlayInput(
      canvas as unknown as HTMLElement,
      stick as unknown as HTMLElement,
      knob as unknown as HTMLElement,
      run as unknown as HTMLElement,
    );
    cleanup = () => {
      input.dispose();
      (globalThis as Record<string, unknown>).addEventListener = prevAdd;
      (globalThis as Record<string, unknown>).Element = prevElem;
      (globalThis as Record<string, unknown>).document = prevDoc;
    };
    return { win, canvas, stick, knob, run, doc, input };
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

  it('T는 한 번만 변신을 요청하며 조합키나 시트, 조합 입력 중에는 전달하지 않는다', () => {
    const { win, input } = setup();
    const form = vi.fn();
    input.handlers = { form };
    input.locked = false;
    const preventDefault = vi.fn();
    win.emit('keydown', { code: 'KeyT', key: 'ㅅ', preventDefault });
    expect(form).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    for (const flag of ['repeat', 'isComposing', 'ctrlKey', 'metaKey', 'altKey', 'shiftKey']) {
      win.emit('keydown', { code: 'KeyT', [flag]: true, preventDefault });
    }
    win.emit('keydown', { code: 'Space', preventDefault });
    input.sheetOpen = true;
    win.emit('keydown', { code: 'KeyT', preventDefault });
    input.sheetOpen = false;
    input.locked = true;
    win.emit('keydown', { code: 'KeyT', preventDefault });
    expect(form).toHaveBeenCalledTimes(1);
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

  it('레버는 선택적 해제 훅을 통해 시트·잠금·blur에서만 중립으로 돌아온다', () => {
    const { win, stick, input } = setup();
    const neutral = vi.fn();
    input.leverHooks = { active: () => true, step: vi.fn(), neutral };
    input.locked = false;
    win.emit('keydown', { code: 'KeyW', preventDefault: vi.fn() });
    win.emit('keyup', { code: 'KeyW' });
    stick.emit('pointerdown', { pointerId: 1, clientX: 100, clientY: 100, preventDefault: vi.fn() });
    stick.emit('pointerup', { pointerId: 1 });
    expect(neutral).not.toHaveBeenCalled();
    input.sheetOpen = true;
    input.sheetOpen = true;
    expect(neutral).toHaveBeenCalledTimes(1);
    input.sheetOpen = false;
    input.locked = true;
    input.locked = true;
    expect(neutral).toHaveBeenCalledTimes(2);
    input.locked = false;
    win.emit('blur');
    expect(neutral).toHaveBeenCalledTimes(3);
    expect(input.read()).toEqual({ x: 0, y: 0 });
  });

  function attachLever(input: PlayInput, active: () => boolean = () => true) {
    const lever = new Lever();
    const step = vi.fn((dir: -1 | 1) => dir === 1 ? lever.up() : lever.down());
    const neutral = vi.fn(() => lever.neutral());
    input.leverHooks = { active, step, neutral };
    return { lever, step, neutral };
  }

  it('W·S·위·아래는 한 번에 한 칸만, X 중립은 추진 입력을 지운다', () => {
    const { win, input } = setup();
    input.locked = false;
    const { lever, step, neutral } = attachLever(input);
    const down = (code: string, repeat = false) => win.emit('keydown', { code, repeat, preventDefault: vi.fn() });
    const tap = (code: string) => { down(code); win.emit('keyup', { code }); };

    down('KeyW');
    expect(lever.step).toBe(1);
    down('KeyW', true);
    down('KeyW', true);
    expect(step).toHaveBeenCalledTimes(1);
    win.emit('keyup', { code: 'KeyW' });
    expect(lever.step).toBe(1);
    tap('KeyW');
    expect(lever.step).toBe(2);
    tap('ArrowUp');
    expect(lever.step).toBe(3);
    down('ArrowUp', true);
    expect(step).toHaveBeenCalledTimes(3);
    tap('ArrowUp');
    expect(lever.step).toBe(3);
    tap('KeyS');
    expect(lever.step).toBe(2);
    tap('ArrowDown');
    expect(lever.step).toBe(1);
    tap('KeyX');
    expect(lever.step).toBe(0);
    down('KeyX', true);
    expect(neutral).toHaveBeenCalledTimes(1);
    tap('KeyS');
    expect(lever.step).toBe(-1);
    down('KeyS', true);
    tap('ArrowDown');
    expect(lever.step).toBe(-1);
    tap('KeyW');
    expect(lever.step).toBe(0);
    expect(input.read()).toEqual({ x: 0, y: 0 });
    expect(input.keys.size).toBe(0);
  });

  it('레버를 바꾸는 동안에는 A·D와 좌우 방향키의 조향을 유지한다', () => {
    const { win, input } = setup();
    input.locked = false;
    const { lever } = attachLever(input);
    const p = vi.fn();
    win.emit('keydown', { code: 'ArrowRight', preventDefault: p });
    expect(p).toHaveBeenCalledTimes(1);
    const noDefault = vi.fn();
    win.emit('keydown', { code: 'KeyW', preventDefault: noDefault });
    expect(noDefault).not.toHaveBeenCalled();
    expect(lever.step).toBe(1);
    expect(input.read()).toEqual({ x: 1, y: 0 });
    win.emit('keyup', { code: 'KeyW' });
    expect(input.read()).toEqual({ x: 1, y: 0 });
    win.emit('keyup', { code: 'ArrowRight' });
    win.emit('keydown', { code: 'KeyA', preventDefault: vi.fn() });
    expect(input.read()).toEqual({ x: -1, y: 0 });
    win.emit('keyup', { code: 'KeyA' });
    expect(input.read()).toEqual({ x: 0, y: 0 });
    expect(lever.step).toBe(1);
  });

  it('입력 잠금과 텍스트 입력·브라우저 단축키는 활성 레버에서도 원래 우선순위를 지킨다', () => {
    const { win, input } = setup();
    input.locked = false;
    const { lever, step, neutral } = attachLever(input);
    const p = vi.fn();
    for (const mod of ['ctrlKey', 'metaKey', 'altKey'] as const) {
      win.emit('keydown', { code: 'KeyW', [mod]: true, preventDefault: p });
    }
    const target = Object.assign(Object.create(Element.prototype), { closest: () => ({}) });
    win.emit('keydown', { code: 'KeyW', target, preventDefault: p });
    win.emit('keydown', { code: 'ArrowUp', target, preventDefault: p });
    expect(p).not.toHaveBeenCalled();
    expect(step).not.toHaveBeenCalled();
    lever.set(2);
    input.sheetOpen = true;
    expect(lever.step).toBe(0);
    win.emit('keydown', { code: 'ArrowUp', preventDefault: p });
    expect(p).not.toHaveBeenCalled();
    expect(step).not.toHaveBeenCalled();
    input.sheetOpen = false;
    win.emit('keydown', { code: 'KeyW', repeat: true, preventDefault: p });
    expect(lever.step).toBe(0);
    lever.set(3);
    input.locked = true;
    expect(lever.step).toBe(0);
    win.emit('keydown', { code: 'KeyS', preventDefault: p });
    expect(step).not.toHaveBeenCalled();
    input.locked = false;
    lever.set(2);
    win.emit('blur');
    expect(lever.step).toBe(0);
    expect(neutral).toHaveBeenCalledTimes(3);
  });

  it('레버를 끄거나 걷는 중에는 W·S와 조이스틱 두 축을 그대로 사용한다', () => {
    const { win, stick, input } = setup();
    input.locked = false;
    const { lever, step, neutral } = attachLever(input, () => false);
    win.emit('keydown', { code: 'KeyW', preventDefault: vi.fn() });
    expect(input.read().y).toBe(1);
    win.emit('keyup', { code: 'KeyW' });
    win.emit('keydown', { code: 'ArrowDown', repeat: true, preventDefault: vi.fn() });
    expect(input.read().y).toBe(-1);
    win.emit('keyup', { code: 'ArrowDown' });
    win.emit('keydown', { code: 'KeyX', preventDefault: vi.fn() });
    expect(input.read().y).toBe(0);
    stick.emit('pointerdown', { pointerId: 7, clientX: 103, clientY: 47, preventDefault: vi.fn() });
    expect(input.read().x).toBeCloseTo(0.5);
    expect(input.read().y).toBeCloseTo(0.5);
    expect(lever.step).toBe(0);
    expect(step).not.toHaveBeenCalled();
    expect(neutral).not.toHaveBeenCalled();
  });

  it('레버 조종 시 수직 움직임을 먼저 제거하고 손잡이도 수평으로만 이동한다', () => {
    const { stick, knob, input } = setup();
    input.locked = false;
    const { lever, neutral } = attachLever(input);
    lever.set(2);
    stick.emit('pointerdown', { pointerId: 3, clientX: 75, clientY: 5, preventDefault: vi.fn() });
    expect(input.read()).toEqual({ x: 0, y: 0 });
    expect(knob.style.transform).toBe('translate(0px,0px)');
    stick.emit('pointermove', { pointerId: 3, clientX: 103, clientY: 5 });
    expect(input.read()).toEqual({ x: 0.5, y: 0 });
    expect(knob.style.transform).toBe('translate(28px,0px)');
    stick.emit('pointerup', { pointerId: 4 });
    expect(input.read()).toEqual({ x: 0.5, y: 0 });
    stick.emit('lostpointercapture', { pointerId: 3 });
    expect(input.read()).toEqual({ x: 0, y: 0 });
    expect(knob.style.transform).toBe('');
    expect(lever.step).toBe(2);
    expect(neutral).not.toHaveBeenCalled();
  });

  it('dispose 뒤에는 레버용 키나 포인터 이벤트가 추가로 처리되지 않는다', () => {
    const { win, stick, input } = setup();
    input.locked = false;
    const { lever, step } = attachLever(input);
    lever.set(2);
    input.dispose();
    expect(lever.step).toBe(0);
    win.emit('keydown', { code: 'KeyW', preventDefault: vi.fn() });
    stick.emit('pointerdown', { pointerId: 1, clientX: 100, clientY: 100, preventDefault: vi.fn() });
    expect(step).not.toHaveBeenCalled();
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

  it('I01: 실제 끌기 이벤트만 lookMoves에서 센다(세로 끌기와 손가락 소유권·해제 포함)', () => {
    const { canvas, stick, win, input } = setup();
    input.locked = false;
    canvas.emit('pointerdown', { pointerId: 10, clientX: 100, clientY: 100 });
    expect(input.lookMoves).toBe(0);
    canvas.emit('pointermove', { pointerId: 10, pointerType: 'touch', clientX: 120, clientY: 100 });
    expect(input.lookMoves).toBe(1);
    const yaw = input.camYaw;
    stick.emit('pointerdown', { pointerId: 11, clientX: 75, clientY: 10, preventDefault: vi.fn() });
    stick.emit('pointermove', { pointerId: 11, clientX: 100, clientY: 10 });
    canvas.emit('pointermove', { pointerId: 11, pointerType: 'touch', clientX: 250, clientY: 250 });
    canvas.emit('pointerup', { pointerId: 11 });
    win.emit('keydown', { code: 'KeyD' });
    expect(input.lookMoves).toBe(1);
    canvas.emit('pointermove', { pointerId: 10, pointerType: 'touch', clientX: 120, clientY: 140 });
    expect(input.camPitch).not.toBe(0);
    expect(input.camYaw).toBe(yaw);
    expect(input.lookMoves).toBe(2);
    canvas.emit('pointerup', { pointerId: 10 });
    canvas.emit('pointermove', { pointerId: 10, pointerType: 'touch', clientX: 200, clientY: 200 });
    input.camYaw = 0;
    input.releaseAll();
    expect(input.lookMoves).toBe(2);

    // pointercancel·lostpointercapture·마우스 버튼 해제·잠금 때 유효한 새 끌기 없이 세지 않는다.
    for (const kind of ['pointercancel', 'lostpointercapture']) {
      canvas.emit('pointerdown', { pointerId: 12, clientX: 100, clientY: 100 });
      canvas.emit(kind, { pointerId: 12 });
      canvas.emit('pointermove', { pointerId: 12, pointerType: 'touch', clientX: 150, clientY: 150 });
      expect(input.lookMoves).toBe(2);
    }
    canvas.emit('pointerdown', { pointerId: 13, clientX: 100, clientY: 100 });
    canvas.emit('pointermove', { pointerId: 13, pointerType: 'mouse', buttons: 0, clientX: 150, clientY: 150 });
    expect(input.lookMoves).toBe(2);
    canvas.emit('pointerdown', { pointerId: 14, clientX: 100, clientY: 100 });
    input.locked = true;
    canvas.emit('pointermove', { pointerId: 14, pointerType: 'touch', clientX: 150, clientY: 150 });
    expect(input.lookMoves).toBe(2);
  });

  it('달리기: 방향을 유지하면서 어느 Shift든 누르고, 마지막 Shift만 놓으면 걷는다', () => {
    const { win, input } = setup();
    input.locked = false;
    const down = (code: string, repeat = false) => win.emit('keydown', { code, repeat, preventDefault: vi.fn() });
    const up = (code: string) => win.emit('keyup', { code });
    expect(input.running).toBe(false);
    down('KeyW');
    down('ShiftLeft');
    down('ShiftRight');
    expect(input.running).toBe(true);
    up('ShiftLeft');
    expect(input.running).toBe(true);
    up('ShiftRight');
    expect(input.running).toBe(false);
    expect(input.read()).toEqual({ x: 0, y: 1 });
    down('ShiftRight');
    win.emit('blur');
    expect(input.running).toBe(false);
    expect(input.read()).toEqual(zero);
    down('ShiftRight', true);
    expect(input.running).toBe(false);
    down('ShiftLeft');
    down('ArrowRight');
    expect(input.running).toBe(true);
    up('ShiftLeft');
    expect(input.read()).toEqual({ x: 1, y: 0 });
  });

  it('달리기: 두 번째 손가락도 받고 조이스틱·끌기와 별개로 해당 포인터만 해제한다', () => {
    const { win, run, stick, canvas, input } = setup();
    input.locked = false;
    stick.emit('pointerdown', { pointerId: 1, clientX: 75, clientY: 19, preventDefault: vi.fn() });
    const down = (pointerId: number, button = 0) =>
      run.emit('pointerdown', { pointerId, button, isPrimary: false, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    down(2, 2);
    expect(input.running).toBe(false);
    down(2);
    expect(input.running).toBe(true);
    expect(input.read()).toEqual({ x: 0, y: 1 });
    down(3);
    win.emit('pointerup', { pointerId: 3 });
    canvas.emit('pointerup', { pointerId: 4 });
    expect(input.running).toBe(true);
    run.emit('pointerup', { pointerId: 2 });
    expect(input.running).toBe(false);
    expect(input.read()).toEqual({ x: 0, y: 1 });
    down(5);
    stick.emit('pointerup', { pointerId: 1 });
    expect(input.running).toBe(true);
    expect(input.read()).toEqual(zero);
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      run.emit(event, { pointerId: 5 });
      expect(input.running).toBe(false);
      down(5);
    }
    win.emit('pointerup', { pointerId: 5 }); // 캡처 실패 후 단추 밖에서 해제
    expect(input.running).toBe(false);
    const preventDefault = vi.fn();
    run.emit('contextmenu', { preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });

  it('달리기: 입력 잠금·사진·숨김 상태에서 물리 누름이 사라지고 사진의 F와 Esc는 유지한다', () => {
    const { win, run, doc, input } = setup();
    input.locked = false;
    const shot = vi.fn();
    const escape = vi.fn();
    input.handlers = { shot, escape };
    const shift = (repeat = false) => win.emit('keydown', { code: 'ShiftLeft', repeat });
    const press = () => run.emit('pointerdown', { pointerId: 7, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    for (const flag of ['sheetOpen', 'locked', 'runBlocked'] as const) {
      shift();
      press();
      expect(input.running).toBe(true);
      input[flag] = true;
      expect(input.running).toBe(false);
      shift();
      press();
      input[flag] = false;
      shift(true);
      expect(input.running).toBe(false);
    }
    input.runBlocked = true;
    win.emit('keydown', { code: 'KeyF' });
    win.emit('keydown', { code: 'Escape' });
    expect(shot).toHaveBeenCalledTimes(1);
    expect(escape).toHaveBeenCalledTimes(1);
    input.runBlocked = false;
    shift();
    press();
    doc.hidden = true;
    doc.emit('visibilitychange');
    expect(input.running).toBe(false);
    expect(input.read()).toEqual(zero);
    doc.hidden = false;
    doc.emit('visibilitychange');
    expect(input.running).toBe(false);
  });

  it('달리기 토글: 반복·일반 클릭은 무시하고 잠금·숨김 뒤에도 선택을 기억한다', () => {
    const { win, run, doc, input } = setup();
    input.locked = false;
    run.emit('click', { detail: 0 });
    expect(input.running).toBe(false);
    input.runToggle = true;
    const down = (code: string, repeat = false) => win.emit('keydown', { code, repeat, preventDefault: vi.fn() });
    const tap = (code: string) => { down(code); win.emit('keyup', { code }); };
    down('ShiftLeft');
    down('ShiftLeft', true);
    down('ShiftLeft');
    win.emit('keyup', { code: 'ShiftLeft' });
    expect(input.runLatched).toBe(true);
    expect(input.running).toBe(true);
    input.runToggle = true;
    expect(input.running).toBe(true);
    win.emit('blur');
    expect(input.running).toBe(true);
    input.sheetOpen = true;
    expect(input.running).toBe(false);
    expect(input.runLatched).toBe(true);
    tap('ShiftRight');
    input.sheetOpen = false;
    expect(input.running).toBe(true);
    doc.hidden = true;
    doc.emit('visibilitychange');
    expect(input.running).toBe(false);
    expect(input.runLatched).toBe(true);
    doc.hidden = false;
    expect(input.running).toBe(true);
    run.emit('pointerdown', { pointerId: 2, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    run.emit('pointerup', { pointerId: 2 });
    run.emit('click', { detail: 1 });
    expect(input.running).toBe(false);
    run.emit('click', { detail: 0 });
    expect(input.running).toBe(true);
    input.runToggle = false;
    expect(input.running).toBe(false);
    expect(input.runLatched).toBe(false);
    down('ArrowUp');
    down('ShiftRight');
    input.resetRun();
    expect(input.running).toBe(false);
    expect(input.read()).toEqual({ x: 0, y: 1 });
  });

});
