/**
 * 항구 이동의 전환 순서(P8). 게임 상태와 DOM은 호출 쪽에서 관리한다.
 *
 * busy는 해도를 닫기 전부터 전환이 완전히 끝날 때까지 true다.
 * main은 이를 기존 입력 잠금에 OR 하고, 실제 시뮬레이션 루프에서
 * GameClock.advance, 배·사람 이동, 항적과 관측 기록 갱신을 막아야 한다.
 * 배속/일시정지 설정은 바꾸지 않으며 화면 렌더 준비는 별도로 계속한다.
 */
export const PORT_TRANSITION_MS = { cover: 250, uncover: 350 } as const;
export type PortCurtain = 'cover' | 'uncover' | 'hidden';
export type PortTransitionScheduler = (delayMs: number, callback: () => void) => () => void;

export interface PortTransitionHost {
  /** 기존의 다른 잠금 조건은 유지하면서 busy를 기준으로 잠금·단추를 갱신한다. */
  syncLocks(): void;
  /** cover: 막을 덮기 시작, uncover: 걷기 시작, hidden: 전환 종료 또는 취소. */
  setCurtain(phase: PortCurtain): void;
}

export interface PortTransitionRequest {
  reducedMotion: boolean;
  /** 현 세션·권역의 요청인지 확인한다. 전환 중 해도를 닫았어도 true일 수 있다. */
  isCurrent(): boolean;
  /** 카드 선택과 새 판정 일치를 확인한다. 상태를 변경하지 않는다. */
  canDepart(): boolean;
  /** 잠근 뒤 해도를 닫는다. 이 과정에서도 busy를 존중한다. */
  onStart(): void;
  /** 막이 덮인 뒤 현재 수심·물길·배 상태·항구 ID 등을 다시 확인한다. */
  canArrive(): boolean;
  /** 단일 이동 처리. 거부하면 배와 경로를 변경하지 않고 false를 반환한다. */
  relocate(): boolean;
  /** 성공할 때만 항적 자르기, 카메라, 화면, 입력 중립화와 알림을 동기 갱신한다. */
  onArrive(): void;
}

export type PortTransitionResult = {
  status: 'arrived' | 'refused' | 'cancelled' | 'busy' | 'error';
  /** relocate가 성공한 사실. 도착 후 시각 효과에서 오류가 난 경우에도 true다. */
  moved: boolean;
  error?: unknown;
};

const defaultSchedule: PortTransitionScheduler = (delayMs, callback) => {
  const timer = setTimeout(callback, delayMs);
  return () => clearTimeout(timer);
};

interface TransitionRun {
  request: PortTransitionRequest;
  resolve(result: PortTransitionResult): void;
  moved: boolean;
  curtainShown: boolean;
  finishing: boolean;
  cancelTimer: (() => void) | null;
}

/**
 * 세션/권역 초기화를 하기 전에 cancel()을 호출한다. 지연 콜백은 자체
 * 요청 객체의 유효성도 검사하므로 이전 이동이 새 세션에 전달되지 않는다.
 * 결과 Promise를 받는 쪽에서도 현재 세션인지 확인한 후 안내를 표시한다.
 */
export class PortTransition {
  private active: TransitionRun | null = null;
  private preparing = false;
  private releasing = false;

  constructor(
    private readonly host: PortTransitionHost,
    private readonly schedule: PortTransitionScheduler = defaultSchedule,
  ) {}

  get busy(): boolean { return this.active !== null; }

  /** 실행 가능한 요청만 잠근다. reducedMotion은 대기·막 없이 동기로 이동을 마친다. */
  start(request: PortTransitionRequest): Promise<PortTransitionResult> {
    if (this.busy || this.preparing || this.releasing) return Promise.resolve({ status: 'busy', moved: false });
    this.preparing = true;
    try {
      if (!request.isCurrent() || !request.canDepart() || !request.isCurrent()) {
        return Promise.resolve({ status: 'refused', moved: false });
      }
    } catch (error) {
      return Promise.resolve({ status: 'error', moved: false, error });
    } finally {
      this.preparing = false;
    }

    return new Promise((resolve) => {
      const run: TransitionRun = {
        request, resolve, moved: false, curtainShown: false, finishing: false, cancelTimer: null,
      };
      this.active = run;
      this.step(run, () => {
        this.host.syncLocks();
        if (!this.isCurrent(run)) return;
        request.onStart();
        if (!this.isCurrent(run)) return;
        if (request.reducedMotion) this.arrive(run);
        else {
          // 호스트의 막 갱신 중 오류가 나더라도 hidden으로 복구한다.
          run.curtainShown = true;
          this.host.setCurtain('cover');
          this.later(run, PORT_TRANSITION_MS.cover, () => this.arrive(run));
        }
      });
    });
  }

  cancel(): void {
    const run = this.active;
    if (run) this.finish(run, 'cancelled');
  }

  private isActive(run: TransitionRun): boolean {
    return this.active === run && !run.finishing;
  }

  private isCurrent(run: TransitionRun): boolean {
    if (!this.isActive(run)) return false;
    if (!run.request.isCurrent()) { this.finish(run, 'cancelled'); return false; }
    return this.isActive(run);
  }

  private step(run: TransitionRun, callback: () => void): void {
    if (!this.isActive(run)) return;
    try {
      if (this.isCurrent(run)) callback();
    } catch (error) {
      this.finish(run, 'error', error);
    }
  }

  private later(run: TransitionRun, delayMs: number, callback: () => void): void {
    if (!this.isActive(run)) return;
    let pending = true;
    const cancel = this.schedule(delayMs, () => {
      if (!pending || !this.isActive(run)) return;
      pending = false;
      run.cancelTimer = null;
      this.step(run, callback);
    });
    if (pending && this.isActive(run)) run.cancelTimer = () => {
      pending = false;
      cancel();
    };
    else {
      pending = false;
      cancel();
    }
  }

  private arrive(run: TransitionRun): void {
    this.step(run, () => {
      const { request } = run;
      const allowed = request.canArrive();
      if (!this.isCurrent(run)) return;
      if (allowed) {
        run.moved = request.relocate();
        if (!this.isCurrent(run)) return;
        if (run.moved) request.onArrive();
      }
      if (!this.isCurrent(run)) return;
      const status = run.moved ? 'arrived' : 'refused';
      if (request.reducedMotion) this.finish(run, status);
      else {
        this.host.setCurtain('uncover');
        this.later(run, PORT_TRANSITION_MS.uncover, () => this.finish(run, status));
      }
    });
  }

  private finish(run: TransitionRun, status: PortTransitionResult['status'], error?: unknown): void {
    if (!this.isActive(run)) return;
    run.finishing = true;
    // 취소 예약·막·잠금 정리를 각각 시도한다. 어느 하나가 실패해도 나머지를 건너뛰지 않는다.
    const cleanup = (callback: () => void): void => {
      try { callback(); }
      catch (cause) { if (status !== 'error') { status = 'error'; error = cause; } }
    };
    cleanup(() => run.cancelTimer?.());
    run.cancelTimer = null;
    if (run.curtainShown) cleanup(() => this.host.setCurtain('hidden'));
    this.releasing = true;
    this.active = null;
    cleanup(() => this.host.syncLocks());
    this.releasing = false;
    run.resolve({ status, moved: run.moved, ...(status === 'error' ? { error } : {}) });
  }
}
