/**
 * 조작 입력: 키보드(W A S D·방향키), 화면 조이스틱(#stick), 화면 끌어 둘러보기.
 * 키는 글자가 아니라 자판 위치(e.code)로 읽는다. 한글 입력 상태에서도 W A S D가 먹는다.
 */
import { clampPitch } from './camera';

export interface Axes {
  x: number;
  y: number;
}

const UP = ['KeyW', 'ArrowUp'];
const DOWN = ['KeyS', 'ArrowDown'];
const RIGHT = ['KeyD', 'ArrowRight'];
const LEFT = ['KeyA', 'ArrowLeft'];

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

/** 조이스틱 손잡이가 움직일 수 있는 반지름(px)의 기준. 조이스틱 상자가 150 px일 때 56 px */
const STICK_BASE_R = 56;
const STICK_BASE_SIZE = 150;

/** 손가락이 요소 밖으로 나가도 계속 받도록 붙잡는다. 못 붙잡는 환경이어도 그냥 넘어간다. */
function capture(el: HTMLElement, id: number): void {
  try {
    el.setPointerCapture(id);
  } catch {
    /* 붙잡지 못해도 조작은 된다 */
  }
}

/** 조이스틱 값(−1~1)과 눌린 키를 합친다(x 오른쪽 +, y 앞 +) */
export function combineInput(stick: Axes, keys: ReadonlySet<string>): Axes {
  let x = stick.x;
  let y = stick.y;
  if (UP.some((k) => keys.has(k))) y += 1;
  if (DOWN.some((k) => keys.has(k))) y -= 1;
  if (RIGHT.some((k) => keys.has(k))) x += 1;
  if (LEFT.some((k) => keys.has(k))) x -= 1;
  return { x: clamp1(x), y: clamp1(y) };
}

/** 조이스틱 손잡이를 놓은 자리(중심에서 dx, dy 픽셀)를 −1~1 값으로 바꾼다. 반지름 R을 넘으면 R로 줄인다. */
export function stickAxes(dx: number, dy: number, R = STICK_BASE_R): { axes: Axes; dx: number; dy: number } {
  const m = Math.hypot(dx, dy);
  if (m > R) {
    dx *= R / m;
    dy *= R / m;
  }
  return { axes: { x: dx / R, y: -dy / R }, dx, dy };
}

/** 조이스틱 상자의 너비(px)에 맞는 손잡이 반지름. 폰 가로처럼 상자가 작아지면 같은 비율로 줄인다. */
export function stickRadius(boxWidth: number): number {
  if (!(boxWidth > 0)) return STICK_BASE_R;
  return Math.max(28, (STICK_BASE_R * boxWidth) / STICK_BASE_SIZE);
}

export interface InputHandlers {
  /** E: 내리기·배에 오르기·밀어내기 */
  act?: () => void;
  /** V: 시점 바꾸기 */
  view?: () => void;
  /** F: 사진(단계 7) */
  shot?: () => void;
  /** T: 탐사선과 쾌속정 사이 변화 */
  form?: () => void;
  /** J: 항해록(단계 8) */
  journal?: () => void;
  /** C: 섬 카드(단계 9) */
  card?: () => void;
  /** M: 해도(단계 10) */
  map?: () => void;
  /** Esc */
  escape?: () => void;
}

export interface LeverHooks {
  active(): boolean;
  step(direction: -1 | 1): void;
  neutral(): void;
}

export class PlayInput {
  readonly keys = new Set<string>();
  private stick: Axes = { x: 0, y: 0 };
  /** 화면 끌기로 돌린 둘러보기 각도(라디안)와 위아래 각도 */
  camYaw = 0;
  camPitch = 0;
  /** 유효한 화면 끌기 이벤트의 누적 횟수(자동 회전은 세지 않는다). */
  lookMoves = 0;
  handlers: InputHandlers = {};
  /** 레버가 있는 화면에서만 연결한다. 입력이 해제될 때 즉시 중립으로 돌린다. */
  leverHooks?: LeverHooks;
  private lockedNow = true;
  private sheetNow = false;
  private sid: number | null = null;
  private sc0 = { x: 0, y: 0 };
  private stickR = STICK_BASE_R;
  private drag: { id: number; x: number; y: number } | null = null;
  private readonly ac = new AbortController();

  constructor(
    private readonly canvas: HTMLElement,
    private readonly stickEl: HTMLElement | null,
    private readonly knobEl: HTMLElement | null,
  ) {
    this.wireKeys();
    this.wireStick();
    this.wireDrag();
  }

  /** true면 키·조이스틱·끌기를 모두 무시한다(시작 화면, 놓침 화면, 사진기 등). 잠기는 순간 눌려 있던 것을 모두 놓는다. */
  get locked(): boolean {
    return this.lockedNow;
  }

  set locked(v: boolean) {
    if (v && !this.lockedNow) this.releaseAll();
    this.lockedNow = v;
  }

  /**
   * true면 항해록·해도·섬 카드 같은 시트가 열려 있는 것이다. 이동·시점·행동 키와 끌기는 받지 않고
   * (방향키는 시트의 목록을 넘기는 데 쓰인다), 시트를 여닫는 J·C·M과 Esc만 받는다.
   */
  get sheetOpen(): boolean {
    return this.sheetNow;
  }

  set sheetOpen(v: boolean) {
    if (v && !this.sheetNow) this.releaseAll();
    this.sheetNow = v;
  }

  private get blocked(): boolean {
    return this.lockedNow || this.sheetNow;
  }

  /** 눌려 있던 키, 조이스틱, 끌기를 모두 놓는다(창이 가려지거나 입력이 잠길 때) */
  releaseAll(): void {
    this.keys.clear();
    this.stick = { x: 0, y: 0 };
    this.sid = null;
    this.drag = null;
    if (this.knobEl) this.knobEl.style.transform = '';
    this.leverHooks?.neutral();
  }

  /** 걸어 둔 이벤트를 모두 거둔다 */
  dispose(): void {
    this.ac.abort();
    this.releaseAll();
  }

  /** 지금 조작 입력(잠겨 있으면 0) */
  read(): Axes {
    if (this.blocked) return { x: 0, y: 0 };
    const axes = combineInput(this.stick, this.keys);
    return this.leverHooks?.active() ? { x: axes.x, y: 0 } : axes;
  }

  private wireKeys(): void {
    const signal = this.ac.signal;
    addEventListener(
      'keydown',
      (e) => {
        if (e.isComposing || (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))) return;
        if (e.code === 'Escape') {
          this.handlers.escape?.();
          return;
        }
        // Ctrl/Cmd/Alt가 함께 눌린 키는 브라우저 단축키(복사·찾기 등)다
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (this.lockedNow) return;
        if (this.sheetNow) {
          // 시트가 열려 있는 동안에는 시트를 여닫는 키만. 방향키와 글쇠는 건드리지 않는다.
          if (e.repeat) return;
          if (e.code === 'KeyJ') this.handlers.journal?.();
          else if (e.code === 'KeyC') this.handlers.card?.();
          else if (e.code === 'KeyM') this.handlers.map?.();
          return;
        }
        if (e.code.startsWith('Arrow')) e.preventDefault();
        const lever = this.leverHooks;
        if (lever?.active()) {
          const direction = UP.includes(e.code) ? 1 : DOWN.includes(e.code) ? -1 : 0;
          if (direction !== 0) {
            if (!e.repeat) lever.step(direction);
            return;
          }
          if (e.code === 'KeyX') {
            if (!e.repeat) lever.neutral();
            return;
          }
        }
        if (e.repeat) {
          if ([...UP, ...DOWN, ...LEFT, ...RIGHT].includes(e.code)) this.keys.add(e.code);
          return;
        }
        if (e.code === 'KeyT') {
          if (!e.shiftKey && this.handlers.form) {
            e.preventDefault();
            this.handlers.form();
          }
        } else if (e.code === 'KeyE') this.handlers.act?.();
        else if (e.code === 'KeyF') this.handlers.shot?.();
        else if (e.code === 'KeyV') this.handlers.view?.();
        else if (e.code === 'KeyJ') this.handlers.journal?.();
        else if (e.code === 'KeyC') this.handlers.card?.();
        else if (e.code === 'KeyM') this.handlers.map?.();
        else this.keys.add(e.code);
      },
      { signal },
    );
    addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    addEventListener('blur', () => this.releaseAll(), { signal });
  }

  private moveStick(e: PointerEvent): void {
    const steeringOnly = this.leverHooks?.active();
    const r = stickAxes(e.clientX - this.sc0.x, steeringOnly ? 0 : e.clientY - this.sc0.y, this.stickR);
    this.stick = steeringOnly ? { x: r.axes.x, y: 0 } : r.axes;
    if (this.knobEl) this.knobEl.style.transform = `translate(${r.dx}px,${r.dy}px)`;
  }

  private wireStick(): void {
    const el = this.stickEl;
    if (!el) return;
    const signal = this.ac.signal;
    el.addEventListener(
      'pointerdown',
      (e) => {
        if (this.blocked || this.sid !== null) return;
        this.sid = e.pointerId;
        capture(el, e.pointerId);
        const r = el.getBoundingClientRect();
        this.sc0 = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        this.stickR = stickRadius(r.width);
        this.moveStick(e);
        e.preventDefault();
      },
      { signal },
    );
    el.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId === this.sid && !this.blocked) this.moveStick(e);
      },
      { signal },
    );
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.sid) return;
      this.sid = null;
      this.stick = { x: 0, y: 0 };
      if (this.knobEl) this.knobEl.style.transform = '';
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, end as EventListener, { signal });
  }

  private wireDrag(): void {
    const c = this.canvas;
    const signal = this.ac.signal;
    c.addEventListener(
      'pointerdown',
      (e) => {
        if (this.blocked || this.drag) return;
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        capture(c, e.pointerId);
      },
      { signal },
    );
    c.addEventListener(
      'pointermove',
      (e) => {
        const d = this.drag;
        if (!d || e.pointerId !== d.id) return;
        // 단추를 떼었는데 pointerup을 놓친 마우스 끌기는 여기서 끝낸다
        if (this.blocked || (e.pointerType === 'mouse' && e.buttons === 0)) {
          this.drag = null;
          return;
        }
        this.camYaw += (e.clientX - d.x) * 0.006;
        this.camPitch = clampPitch(this.camPitch + (e.clientY - d.y) * 0.004);
        this.lookMoves++;
        d.x = e.clientX;
        d.y = e.clientY;
      },
      { signal },
    );
    // 다른 손가락을 떼는 것은 끌기를 끝내지 않는다: 끌기를 시작한 포인터만
    const end = (e: PointerEvent) => {
      if (this.drag && e.pointerId === this.drag.id) this.drag = null;
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) c.addEventListener(type, end as EventListener, { signal });
  }
}
