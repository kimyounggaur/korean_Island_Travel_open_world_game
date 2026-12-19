/**
 * 놀이의 상태 기계: 배를 몰다가 내리고, 걷고, 물이 돌아온다는 경고를 받고, 물때를 놓치거나 배로 돌아오는 흐름.
 * 화면(DOM, three)을 모른다. 바깥과는 PlayEvents로만 이야기한다(알림, 소리, 경고 띠, 놓침 화면).
 * 수치와 문구는 0단계 시안과 같고, 계산은 boat.ts·walk.ts의 순수 함수를 쓴다.
 */
import { level, nextExtreme, rate, type TideModel } from '../tide';
import type { StampBook } from '../journal/stamps';
import type { GameClock } from './clock';
import { BOAT, DRAFT, DRY_DEPTH, MSG as BOAT_MSG, findDeep, findDry, isGrounded, nearWater, newBoat, stepBoat, type BoatState, type DepthFn } from './boat';
import { MSG as WALK_MSG, WALK, isMissed, moveVector, skipBlocked, stepWalk, warnHtml, warnInfo, type Walker } from './walk';
import { ACT_T, HUD_T, STAMP_T } from '../ui/texts';
import { FORM, advanceForm, canStart, formMix, newForm, probeAhead, type FormBeat, type FormDecision, type FormGuards, type FormReason, type FormSample, type FormState } from './form';

/** 배는 권역 가운데에서 한 변의 이 비율까지만 간다(작은 해도의 점선 끝도 이 값을 쓴다) */
export const BOAT_LIMIT_FRAC = 0.47;

/** 걷기 문의 결과: 'ok'면 걸어도 되고, 나머지는 한 걸음을 막는 까닭(항구 설계서 5-4) */
export type WalkGate = 'ok' | 'edge' | 'armor' | 'wall';

/** 배가 튕겼을 때 이 반지름(m) 안에 방파제가 있으면 방파제 안내를 띄운다(항구 설계서 5-3) */
export const STRUCT_NEAR_R = 2.5;

export type Mode = 'boat' | 'walk';
export type ActKind = 'land' | 'board' | 'push';

export interface PlayEvents {
  toast(msg: string, sec?: number): void;
  /** 소리: 음 높이(Hz) 목록을 차례로. 소리는 11단계에서 붙는다 */
  tone(freqs: number[], dur?: number, type?: 'sine' | 'square' | 'triangle'): void;
  /** 경고 띠. null이면 감춘다 */
  warn(html: string | null): void;
  /** 물때 놓침 화면을 열고 닫는다 */
  missed(open: boolean): void;
  /** 모양을 바꾸지 않은 까닭, 또는 자동 복귀를 끝낸 까닭. 화면 쪽에서 번역하고 표시한다. */
  formNotice?(reason: FormReason, automatic: boolean): void;
  /** 자세가 직접 일으킨 박자만 전달. 음소거는 음향 계층에서 처리한다. */
  formBeat?(beat: FormBeat): void;
}

export interface PlayConfig {
  model: TideModel;
  clock: GameClock;
  /** 게임 좌표의 땅 높이 */
  heightAt: (x: number, z: number) => number;
  /** 권역 한 변(게임 m). 배는 가운데에서 이 길이의 BOAT_LIMIT_FRAC배까지만 간다 */
  size: number;
  /** 풀등: 가운데 자리와 꼭대기 높이. 없으면 발견 도장도 없다 */
  bar: { x: number; z: number; crest: number } | null;
  /** 목섬 바닷길(작은 모래톱): 가운데 자리와 꼭대기 높이. 없으면 이 도장도 없다 */
  road?: { x: number; z: number; crest: number } | null;
  /** 내리지 않는 자리(게임 좌표): true인 곳의 마른 땅은 [내리기] 자리로 치지 않는다. 없으면 어디서든 내릴 수 있다 */
  noLanding?: (x: number, z: number) => boolean;
  /** (선택) 걷기 문: 한 걸음(x0, z0 → x1, z1)을 막는 까닭. 없으면 늘 'ok'(항구 설계서 5-4) */
  gate?: (x0: number, z0: number, x1: number, z1: number) => WalkGate;
  /** (선택) 배를 곧게 옮길 때(lv는 지금 물 높이) 구조물에 막히는지. 없으면 막지 않는다(5-5) */
  pathBlocked?: (x0: number, z0: number, x1: number, z1: number, lv: number) => boolean;
  /** (선택) 이 자리 둘레 r m 안에 방파제가 있는지. 튕김 안내를 고르는 데 쓴다. 없으면 늘 '너무 얕아요'(5-3) */
  structureNear?: (x: number, z: number, r: number) => boolean;
  /** 기능 스위치. 개발 중에는 개발 서버만 참, 기존 호출에서는 거짓이다. */
  formEnabled?: boolean;
  /** 항상 탐사선으로 지나는 실제 풀등 주변. 없으면 별도의 느린 구역이 없다. */
  slowZone?: (x: number, z: number) => boolean;
  stamps: StampBook;
  events: PlayEvents;
}

export interface Start {
  x: number;
  z: number;
  /** 라디안. 앞이 (sin h, cos h) */
  h: number;
}

export const ACT_LABEL: Record<ActKind, string> = ACT_T;
export const STAMP = {
  barFound: { id: 'bar-found', ...STAMP_T.barFound, tone: [659, 988] },
  barTop: { id: 'bar-top', ...STAMP_T.barTop, tone: [523, 784] },
  roadFound: { id: 'road-found', ...STAMP_T.roadFound, tone: [587, 880] },
} as const;

/** 목섬 바닷길 도장: 권역 한 변의 이 비율 안으로 다가가야 한다(풀등은 0.32, 바닷길은 작아서 더 가까이) */
export const ROAD_NEAR = 0.2;

export class PlaySession {
  mode: Mode = 'boat';
  readonly boat: BoatState = newBoat();
  readonly form: FormState = newForm();
  private formSample: FormSample | null = null;
  private pendingFormNotice: FormReason | null = null;
  private landingResidual = false;
  private usedForm = false;
  /** 최근 계산 걸음의 충돌 직전 속도(m/s). 닿지 않았으면 null. 모의시험에서도 제품 계산을 쓴다. */
  lastApproachSpeed: number | null = null;
  get formEnabled(): boolean { return this.cfg.formEnabled === true; }
  get formMix(): number { return this.formEnabled ? formMix(this.form.p) : 0; }
  get formUsed(): boolean { return this.usedForm; }

  readonly pl: Walker = { x: 0, z: 0, yaw: 0 };
  /** 사람이 바라보는 방향(라디안, 마지막으로 걸은 방향) */
  plAngle = 0;
  missedOpen = false;
  /** 사진기·항해록 같은 다른 화면이 열려 있으면 true: 행동 버튼이 잠긴다 */
  uiLock = false;
  /** 마지막으로 계산한 물 높이와 변화율 */
  lv = 0;
  rt = 0;
  warnOn = false;
  private shallowT = 0;
  private slowT = 0;
  private warnT = 0;
  private lastBeep = 99;
  private lastRt = Number.NaN;

  constructor(private readonly cfg: PlayConfig) {}

  /** 지금 물 높이에서 (x, z) 자리의 물 깊이(m). 음수면 물 밖 */
  readonly depthAt: DepthFn = (x, z) => this.lv - this.cfg.heightAt(x, z);

  /**
   * 내릴 곳을 찾을 때 쓰는 깊이. 마른 땅으로 뽑히지 않는 자리는 깊은 물(99)처럼 보이게 한다:
   * ① 내리지 않는 구역(noLanding) ② 배 자리(fx, fz)에서 곧게 가는 길이 구조물(윗길, 물 밖 더미)에 막히는 마른 땅.
   * ②가 없으면 방파제 바로 옆에 뜬 배에서 내릴 때 윗길 건너편에 내려설 수 있다(항구 설계서 F-2-2 보강).
   * 길 검사는 마른 후보에만 한다. 막는 함수(pathBlocked)가 없으면 예전과 같다.
   */
  private landDepthFrom(fx: number, fz: number): DepthFn {
    const blocked = this.cfg.pathBlocked;
    return (x, z) => {
      if (this.cfg.noLanding?.(x, z)) return 99;
      const d = this.depthAt(x, z);
      return blocked && d < DRY_DEPTH && blocked(fx, fz, x, z, this.lv) ? 99 : d;
    };
  }

  private readonly limit = (): number => this.cfg.size * BOAT_LIMIT_FRAC;

  private readonly inBoundsDepth: DepthFn = (x, z) =>
    Math.abs(x) <= this.limit() && Math.abs(z) <= this.limit() ? this.depthAt(x, z) : -99;

  /**
   * 배 둘 자리를 찾을 때 쓰는 깊이: (fx, fz)에서 후보 자리까지 곧게 옮기는 길이 구조물에 막히면, 후보가 충분히 깊어도
   * 못 쓰는 자리(−99)로 친다. 막는 함수(pathBlocked)가 없으면 inBoundsDepth 그대로(항구 설계서 5-5).
   */
  private pathDepth(fx: number, fz: number, need: number): DepthFn {
    const blocked = this.cfg.pathBlocked;
    if (!blocked) return this.inBoundsDepth;
    return (x, z) => {
      const d = this.inBoundsDepth(x, z);
      return d >= need && blocked(fx, fz, x, z, this.lv) ? -99 : d;
    };
  }

  /** 지금 놀이하는 몸(배 또는 사람)의 자리 */
  get at(): { x: number; z: number } {
    return this.mode === 'boat' ? this.boat : this.pl;
  }

  refresh(): void {
    const { model, clock } = this.cfg;
    this.lv = level(model, clock.t);
    this.rt = rate(model, clock.t);
  }

  /** 시간·사진·다시 시작 같은 불연속적인 사건에서 모습과 성능을 바로 탐사선으로 맞춘다. */
  resetForm(): void {
    if (this.form.p > 0 || this.form.dir !== 0 || this.landingResidual)
      this.boat.v = Math.min(BOAT.vMax, this.boat.v);
    Object.assign(this.form, newForm());
    this.formSample = null;
    this.pendingFormNotice = null;
    this.landingResidual = false;
  }

  private get formGuards(): FormGuards {
    return {
      enabled: this.formEnabled,
      boat: this.mode === 'boat',
      locked: this.cfg.clock.skipping || this.uiLock || this.missedOpen,
      grounded: this.boat.grounded || isGrounded(this.depthAt(this.boat.x, this.boat.z)),
      anchored: this.boat.anchored,
      pushing: this.boat.push !== null,
    };
  }

  private sampleForm(): FormSample {
    const blocked = this.cfg.pathBlocked;
    this.formSample = probeAhead(this.boat, {
      depthAt: this.depthAt,
      limit: this.limit(),
      blocked: blocked && ((x0, z0, x1, z1) => blocked(x0, z0, x1, z1, this.lv)),
      slowZone: this.cfg.slowZone,
    });
    return this.formSample;
  }

  private formDecision(fresh: boolean): FormDecision {
    const g = this.formGuards;
    if (!g.enabled || g.locked) return { ok: false, reason: 'locked' };
    if (!g.boat) return { ok: false, reason: 'walk' };
    // 수동으로 탐사선으로 되돌리는 데 수심 조건은 붙이지 않는다.
    if (this.form.dir === 1 || this.form.p === 1 && this.form.dir === 0) return { ok: true };
    const guard = canStart(g, this.form, { depth: Infinity, reason: 'shallow' });
    if (!guard.ok) return guard;
    const sample = fresh || !this.formSample ? this.sampleForm() : this.formSample;
    if (fresh) this.form.scanDue = FORM.scanEvery;
    return canStart(g, this.form, sample);
  }

  /** HUD·길잡이는 0.1초마다 샘플한 결과를 공유한다. */
  canTransform(): FormDecision {
    return this.formDecision(false);
  }

  /** 키보드와 단추의 진입점. 전개 요청은 마지막 화면 갱신과 상관없이 다시 조사한다. */
  requestForm(): FormDecision {
    this.refresh();
    const decision = this.formDecision(true);
    const f = this.form;
    if (!decision.ok) {
      if (this.formEnabled) this.cfg.events.formNotice?.(decision.reason, false);
      return decision;
    }
    if (f.dir === 1 || f.p === 1 && f.dir === 0) {
      // 물리 갱신 전 취소됐거나 끝점에 도달했다면 다음 프레임까지 움직이는 상태를 남기지 않는다.
      f.dir = f.p > 0 ? -1 : 0;
      this.cfg.events.formBeat?.('return');
    } else {
      f.dir = f.p < 1 ? 1 : 0;
      this.usedForm = true;
      this.cfg.events.formBeat?.('start');
    }
    return decision;
  }

  private startAutoReturn(reason: FormReason): void {
    const f = this.form;
    if (f.autoReturning) return;
    f.autoReturning = true;
    this.pendingFormNotice = reason;
    if (f.dir !== -1) this.cfg.events.formBeat?.('return');
    f.dir = f.p > 0 ? -1 : 0;
  }

  private updateForm(dt: number): void {
    if (!this.formEnabled) return;
    const f = this.form;
    f.cooldown = Math.max(0, f.cooldown - dt);
    f.noticeWait = Math.max(0, f.noticeWait - dt);
    if (this.cfg.clock.skipping || this.missedOpen || this.boat.push || this.boat.anchored ||
        isGrounded(this.depthAt(this.boat.x, this.boat.z))) {
      if (f.p > 0 || f.dir !== 0) this.resetForm();
      return;
    }
    // 살핌은 운항 시간 기준. 탐사선에서도 같은 샘플을 안내 가능 판정에 재사용한다.
    f.scanDue -= dt;
    if (f.scanDue <= 1e-9 || !this.formSample) {
      const sample = this.sampleForm();
      do f.scanDue += FORM.scanEvery; while (f.scanDue <= 1e-9);
      if ((f.p > 0 || f.dir === 1) && sample.depth < FORM.returnDepth) this.startAutoReturn(sample.reason);
    }
    const prevP = f.p;
    advanceForm(f, dt);
    if (prevP * FORM.unfoldSeconds < FORM.riseSecond && f.p * FORM.unfoldSeconds >= FORM.riseSecond &&
        f.p > prevP) this.cfg.events.formBeat?.('rise');
    if (f.p === 0 && f.dir === 0) {
      if (prevP > 0) this.landingResidual = this.boat.v > BOAT.accelFwd / BOAT.drag;
      if (f.autoReturning) {
        f.autoReturning = false;
        f.cooldown = FORM.cooldown;
        if (f.noticeWait <= 1e-9 && this.pendingFormNotice) {
          this.cfg.events.formNotice?.(this.pendingFormNotice, true);
          f.noticeWait = FORM.noticeEvery;
        }
        this.pendingFormNotice = null;
      }
    }
  }

  /** 처음 자리로: 배를 시작 자리에 놓고 타는 중으로 되돌린다 */
  reset(start: Start): void {
    this.resetForm();
    this.usedForm = false;
    this.lastApproachSpeed = null;
    Object.assign(this.boat, newBoat(start.x, start.z, start.h));
    this.pl.x = start.x;
    this.pl.z = start.z;
    this.pl.yaw = start.h;
    this.plAngle = start.h;
    this.mode = 'boat';
    this.setMissed(false);
    this.clearWarn();
    this.shallowT = this.slowT = this.warnT = 0;
    this.refresh();
    this.lastRt = this.rt;
  }

  private setMissed(open: boolean): void {
    if (this.missedOpen === open) return;
    this.missedOpen = open;
    if (open) this.resetForm();
    this.cfg.events.missed(open);
  }

  private clearWarn(): void {
    if (this.warnOn) this.cfg.events.warn(null);
    this.warnOn = false;
    this.lastBeep = 99;
  }

  /** 풀등 가운데에서 거리(m). 풀등이 없으면 아주 멀다 */
  barDist(): number {
    const b = this.cfg.bar;
    if (!b) return Infinity;
    const p = this.at;
    return Math.hypot(p.x - b.x, p.z - b.z);
  }

  /** 목섬 바닷길 가운데에서 거리(m). 없으면 아주 멀다 */
  roadDist(): number {
    const r = this.cfg.road;
    if (!r) return Infinity;
    const p = this.at;
    return Math.hypot(p.x - r.x, p.z - r.z);
  }

  /** 매 프레임. inp는 조작 입력(−1~1), camYaw는 화면 끌기로 돌린 각도 */
  update(dt: number, inp: { x: number; y: number }, camYaw: number): void {
    const ev = this.cfg.events;
    this.refresh();
    const active = !this.cfg.clock.skipping && !this.missedOpen;
    if (Number.isNaN(this.lastRt)) this.lastRt = this.rt;
    if (this.lastRt < 0 && this.rt >= 0 && active && (this.mode === 'walk' || this.barDist() < this.cfg.size * 0.32)) ev.toast(WALK_MSG.tideTurned);
    this.lastRt = this.rt;
    this.shallowT -= dt;
    this.slowT -= dt;

    this.lastApproachSpeed = null;
    if (this.mode === 'boat') {
      this.updateForm(dt);
      const f = this.form;
      const r = this.formEnabled && (f.p > 0 || f.dir !== 0 || this.landingResidual)
        ? stepBoat(this.boat, inp, dt, this.depthAt, this.limit(), {
          mix: this.formMix, forwardCap: f.p > 0 ? FORM.forwardCap : BOAT.vMax,
        })
        : stepBoat(this.boat, inp, dt, this.depthAt, this.limit());
      this.lastApproachSpeed = r.approachSpeed ?? null;
      if (this.landingResidual && this.boat.v <= BOAT.accelFwd / BOAT.drag) this.landingResidual = false;
      if (this.boat.grounded && (f.p > 0 || f.dir !== 0)) this.resetForm();
      if (r.bounced && this.shallowT <= 0) {
        ev.toast(this.cfg.structureNear?.(this.boat.x, this.boat.z, STRUCT_NEAR_R) ? BOAT_MSG.breakwater : BOAT_MSG.shallow);
        this.shallowT = BOAT.shallowMsgEvery;
      }
    } else {
      if (!this.missedOpen) {
        const x0 = this.pl.x;
        const z0 = this.pl.z;
        const r = stepWalk(this.pl, moveVector(this.pl.yaw + camYaw, inp), dt, this.depthAt);
        if (!Number.isNaN(r.angle)) this.plAngle = r.angle;
        // 걷기 문: 막히면 걷기 전 자리로 되돌린다(walk.ts는 그대로 둔다). 'wall'은 까닭을 알리지 않는다
        const gate = r.moved ? (this.cfg.gate?.(x0, z0, this.pl.x, this.pl.z) ?? 'ok') : 'ok';
        if (gate !== 'ok') {
          this.pl.x = x0;
          this.pl.z = z0;
        }
        const why = gate === 'edge' ? WALK_MSG.bwEdge : gate === 'armor' ? WALK_MSG.bwArmor : r.blocked ? WALK_MSG.tooDeep : null;
        if (why && this.slowT <= 0) {
          ev.toast(why);
          this.slowT = 3;
        }
      }
      this.checkMissed();
      this.checkWarn(dt);
    }
    if (active) this.checkStamps();
  }

  private checkMissed(): void {
    if (this.missedOpen || !isMissed(this.depthAt(this.pl.x, this.pl.z))) return;
    this.clearWarn();
    this.setMissed(true);
    this.cfg.events.tone([330, 262], 0.25, 'triangle');
  }

  private checkWarn(dt: number): void {
    this.warnT -= dt;
    if (this.warnT > 0 || this.missedOpen) return;
    this.warnT = 0.25;
    const { model, clock, heightAt, events } = this.cfg;
    const w = warnInfo(model, clock.t, clock.comp, heightAt(this.pl.x, this.pl.z), this.rt > 0);
    if (!w.show) {
      this.clearWarn();
      return;
    }
    events.warn(warnHtml(w));
    this.warnOn = true;
    if (w.bucket < this.lastBeep) {
      this.lastBeep = w.bucket;
      if (w.bucket < 99) events.tone([880, 880], 0.12, 'square');
    }
  }

  private stamp(s: { id: string; title: string; msg: string; tone: readonly number[] }): void {
    const { stamps, clock, events } = this.cfg;
    if (!stamps.add({ id: s.id, title: s.title, clock: clock.clockText(), level: this.lv })) return;
    events.toast(s.msg, 4);
    events.tone([...s.tone], 0.16);
  }

  private checkStamps(): void {
    const { bar, road, size } = this.cfg;
    if (bar) {
      const d = this.barDist();
      if (this.lv < bar.crest - 0.02 && d < size * 0.32) this.stamp(STAMP.barFound);
      if (this.mode === 'walk' && d < WALK.crestRadius) this.stamp(STAMP.barTop);
    }
    if (road && this.lv < road.crest - 0.02 && this.roadDist() < size * ROAD_NEAR) this.stamp(STAMP.roadFound);
  }

  /** 지금 눌러서 할 수 있는 행동. 없으면 null */
  evalAct(): ActKind | null {
    if (this.cfg.clock.skipping || this.uiLock || this.missedOpen) return null;
    if (this.mode === 'boat') {
      if (this.boat.push) return null;
      if (this.boat.grounded) return 'push';
      if (this.formEnabled && (this.form.p !== 0 || this.form.dir !== 0)) return null;
      if (Math.abs(this.boat.v) < WALK.landSpeed && findDry(this.landDepthFrom(this.boat.x, this.boat.z), this.boat.x, this.boat.z, WALK.landRange)) return 'land';
    } else {
      const d = Math.hypot(this.pl.x - this.boat.x, this.pl.z - this.boat.z);
      if (d < WALK.boardRange && nearWater(this.depthAt, this.pl.x, this.pl.z, WALK.boardNearWater)) return 'board';
    }
    return null;
  }

  /** 다른 하선 조건은 모두 맞지만 속도가 너무 빠른가? 판정만 하며 상태를 바꾸지 않는다. */
  tooFastToLand(): boolean {
    if (this.mode !== 'boat' || this.cfg.clock.skipping || this.uiLock || this.missedOpen) return false;
    const b = this.boat;
    if (b.push || b.grounded || (this.formEnabled && (this.form.p !== 0 || this.form.dir !== 0)) || !(Math.abs(b.v) >= WALK.landSpeed)) return false;
    return findDry(this.landDepthFrom(b.x, b.z), b.x, b.z, WALK.landRange) !== null;
  }

  /** 행동 버튼의 글자 */
  actLabel(k: ActKind | null): string {
    if (k) return ACT_LABEL[k];
    return this.mode === 'boat' ? HUD_T.actBoat : HUD_T.actWalk;
  }

  /** 행동을 한다. 한 일(ActKind)을 돌려주고, 못 하면 null */
  doAct(): ActKind | null {
    this.refresh();
    const k = this.evalAct();
    if (!k) return null;
    const { events, model, clock } = this.cfg;
    const b = this.boat;
    if (k === 'land') {
      const p = findDry(this.landDepthFrom(b.x, b.z), b.x, b.z, WALK.landRange);
      if (!p) return null;
      this.pl.x = p.x;
      this.pl.z = p.z;
      this.pl.yaw = b.h;
      this.plAngle = b.h;
      this.mode = 'walk';
      this.resetForm();
      // 물이 더 빠져도 뜰 수 있는 깊은 쪽에 닻을 내린다
      const low = this.rt < 0 ? nextExtreme(model, clock.t, 'low') : null;
      const fall = low === null ? 0 : Math.max(0, this.lv - level(model, low));
      const need = DRAFT + fall + WALK.anchorMargin;
      let a = findDeep(this.pathDepth(b.x, b.z, need), b.x, b.z, need, WALK.anchorSearch);
      if (a && Math.hypot(a.x - this.pl.x, a.z - this.pl.z) > WALK.boardRange - 5) {
        a = findDeep(this.pathDepth(this.pl.x, this.pl.z, need), this.pl.x, this.pl.z, need, Math.min(WALK.anchorSearch, WALK.boardRange - 5)) ?? a;
      }
      const moved = !!a && Math.hypot(a.x - b.x, a.z - b.z) > 1;
      if (a) {
        b.x = a.x;
        b.z = a.z;
      }
      b.push = null;
      b.grounded = false;
      b.v = 0;
      b.anchored = true;
      events.toast(moved ? WALK_MSG.landedMoved : WALK_MSG.landed, 4);
      events.tone([392, 523], 0.14);
    } else if (k === 'board') {
      const p = findDeep(this.pathDepth(this.pl.x, this.pl.z, DRAFT + WALK.boardMargin), this.pl.x, this.pl.z, DRAFT + WALK.boardMargin, WALK.boardSearch) ?? { x: b.x, z: b.z };
      b.x = p.x;
      b.z = p.z;
      b.push = null;
      b.grounded = false;
      b.v = 0;
      b.anchored = false;
      this.mode = 'boat';
      this.resetForm();
      this.clearWarn();
      events.tone([523, 392], 0.14);
      events.toast(WALK_MSG.boarded);
    } else {
      this.resetForm();
      const p = findDeep(this.pathDepth(b.x, b.z, DRAFT + WALK.pushMargin), b.x, b.z, DRAFT + WALK.pushMargin, WALK.pushSearch);
      b.v = 0;
      if (p) {
        b.push = { x0: b.x, z0: b.z, x1: p.x, z1: p.z, k: 0 };
        events.toast(BOAT_MSG.pushed);
      } else {
        events.toast(BOAT_MSG.pushNone);
      }
    }
    return k;
  }

  /** '배에서 다시 시작': 물때 놓침 화면을 닫고 배로 돌아온다 */
  restartFromBoat(): void {
    this.resetForm();
    this.setMissed(false);
    this.clearWarn();
    this.mode = 'boat';
    this.boat.push = null;
    this.boat.grounded = false;
    this.boat.anchored = false;
    this.boat.v = 0;
  }

  /**
   * 시간을 to(시간)까지 건너뛰어도 되는지. 걷는 중에 밀물 쪽으로 건너뛰면 물이 선 자리까지 차오르므로 막고 알린다.
   * 막았으면 false.
   */
  trySkip(to: number, ignoreUiLock = false): boolean {
    if (this.missedOpen || (!ignoreUiLock && this.uiLock)) return false;
    if (this.mode !== 'walk') return true;
    const { model, clock, heightAt, events } = this.cfg;
    if (!skipBlocked(model, clock.t, to, heightAt(this.pl.x, this.pl.z))) return true;
    events.toast(WALK_MSG.skipBlocked, 4);
    return false;
  }
}
