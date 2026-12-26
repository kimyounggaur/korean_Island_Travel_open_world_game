import { DJ_ARCH_T } from '../ui/texts';
import { PORT } from './port-travel';
/**
 * 놀이의 상태 기계: 배를 몰다가 내리고, 걷고, 물이 돌아온다는 경고를 받고, 물때를 놓치거나 배로 돌아오는 흐름.
 * 화면(DOM, three)을 모른다. 바깥과는 PlayEvents로만 이야기한다(알림, 소리, 경고 띠, 놓침 화면).
 * 수치와 문구는 0단계 시안과 같고, 계산은 boat.ts·walk.ts의 순수 함수를 쓴다.
 */
import { level, nextExtreme, rate, type TideModel } from '../tide';
import type { StampBook } from '../journal/stamps';
import type { GameClock } from './clock';
import { BOAT, DRAFT, DRY_DEPTH, MSG as BOAT_MSG, findDeep, findDry, isGrounded, nearWater, newBoat, stepBoat, type BoatState, type DepthFn } from './boat';
import { MSG as WALK_MSG, WALK, isMissed, moveVector, rampRun, skipBlocked, stepWalk, warnHtml, warnInfo, type Walker } from './walk';
import { ACT_T, HUD_T, STAMP_T, PIER_T } from '../ui/texts';
import { FORM, advanceForm, canStart, formMix, newForm, probeAhead, type FormBeat, type FormDecision, type FormGuards, type FormReason, type FormSample, type FormState } from './form';
import { type Berth, type PierSite, type Pose, PIER, boatPoints, harborHullBlocked, maxBoatBottom, pierBoatCollision, pierContains, segmentPierBlocked } from '../world/pier-plan';
import { type Support, walkSupport as resolveWalkSupport, supportAt } from '../world/pier-surface';
import { promenadeContains, type PromenadePlan } from '../world/promenade';
import { BRIDGE_HULLS, bridgeTideRange, type BridgeHull, type BridgeSafety } from '../world/deokjeok-bridge';
import { approachBerth, assessBerth, assessReturn, berthReady, fiveMinuteReady, nextBerthWindow, sweptBoat, type Assessment } from './berthing';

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

export interface PierAccess {
  /** 모델 로딩과 무관하게 계산된 선착장·경사로·사다리 배치 */
  sites: readonly PierSite[];
  /** 화면에 그린 땅의 높이, 부두 상판 높이는 별개로 관리한다. */
  terrainSurface: (x: number, z: number) => number;
  /** Elevated island walking route, never a mooring or underwater height. */
  promenade?: PromenadePlan | null;
  /** Additional dry-land paths with their own retained support IDs. */
  walkPromenades?:readonly PromenadePlan[];
}

export interface Mooring {
  berth: Berth;
  landedAt: number;
  lastSafePose: Pose;
}

interface ActionTarget {
  kind: ActKind;
  berth: Berth | null;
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
  /** Optional restricted trial paths: running is permitted only on dry ground. */
  dryGroundOnlyRun?: boolean;
  /** 항상 탐사선으로 지나는 실제 풀등 주변. 없으면 별도의 느린 구역이 없다. */
  slowZone?: (x: number, z: number) => boolean;
  pier?: PierAccess;
  /** Reviewed geometry only; independent of pier lists. */
  bridge?: BridgeSafety | null;
  /** Reject waiting while an exposed temporary path must retain its return window. */
  blockWalkSkip?: (x:number,z:number)=>boolean;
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

/** 도장이 이미 발급된 경우에도 관찰할 수 있는 이번 걸음의 조건. */
export const STAMP_AREA = { bar: 1, crest: 2, road: 4 } as const;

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
  /** 달리기 섞기(0=걷기, 1=달리기). 실제 이동 없이 미리 올리지 않는다. */
  runMix = 0;
  private walkedNow = false;
  /** 같은 놀이 세션에서 다시 시작해도 알림은 한 번만 띄운다. */
  private wetRunTold = false;
  /** 물때 전환 안내가 뜨면 먼저 읽을 수 있도록 기다린다. */
  private tideNoticeT = 0;
  missedOpen = false;
  /** 사진기·항해록 같은 다른 화면이 열려 있으면 true: 행동 버튼이 잠긴다 */
  uiLock = false;
  restActive = false;
  /** 마지막으로 계산한 물 높이와 변화율 */
  lv = 0;
  rt = 0;
  warnOn = false;
  private shallowT = 0;
  private slowT = 0;
  private warnT = 0;
  private lastBeep = 99;
  private lastRt = Number.NaN;
  private support: Support | null = null;
  mooring: Mooring | null = null;
  private preferredBerth: Berth | null = null;
  private preferredApproach: Berth | null = null;
  /** UI에 실제 표시한 행동과 대상. undefined는 아직 표시된 적이 없는 세션(시험 포함). */
  private shownAct: string | null | undefined;
  private transferT = 0;
  private home: { pose: Start; t: number } | null = null;
  private cachedWindow: { berth: Berth; t: number; result: [number, number] | null } | null = null;
  private cachedBeachPoint: { x: number; z: number; water: number; noLanding: PlayConfig['noLanding']; result: { x: number; z: number } | null } | null = null;

  constructor(private readonly cfg: PlayConfig) {}

  /** 지금 물 높이에서 (x, z) 자리의 물 깊이(m). 음수면 물 밖 */
  readonly depthAt: DepthFn = (x, z) => this.lv - this.cfg.heightAt(x, z);

  /** 사람의 보행면은 배의 바닥 높이와 따로 유지한다. */
  get walkSupport(): Support {
    if (this.mode === 'walk' && this.support && this.support.kind !== 'ground') return this.support;
    return { kind: 'ground', y: (this.cfg.pier?.terrainSurface ?? this.cfg.heightAt)(this.pl.x, this.pl.z) };
  }

  /** 발이 상판 위에 있으면 아래의 바닷물이 보행 판정에 영향을 주지 않는다. */
  readonly walkDepthAt: DepthFn = (x, z) => {
    if (x === this.pl.x && z === this.pl.z) return this.lv - this.walkSupport.y;
    if ((!this.cfg.pier && !this.cfg.bridge) || this.mode !== 'walk') return this.depthAt(x, z);
    const resolved = resolveWalkSupport(this.cfg.pier?.sites ?? [], this.cfg.pier?.terrainSurface ?? this.cfg.heightAt,
      this.walkSupport, this.pl, { x, z }, this.cfg.pier?.promenade, this.cfg.bridge,this.cfg.pier?.walkPromenades);
    return resolved ? this.lv - resolved.y : Infinity;
  };

  /** 계류 중 썰물로 바닥이 드러나면 선체가 바닥 밑으로 가라앉지 않게 한다. */
  get boatWaterY(): number {
    if (!this.mooring) return this.lv;
    return Math.max(this.lv, this.mooring.berth.dockBottom + DRAFT);
  }

  private get bridgeHull(): BridgeHull {
    return this.form.p > 0 || this.form.dir !== 0 ? BRIDGE_HULLS.allForms : BRIDGE_HULLS.survey;
  }

  private hullOptions(need = DRAFT, allowShallowerEscape = true, forecastBridge = false) {
    const bridge = this.cfg.bridge, hull = this.bridgeHull;
    // Include slow traversal, deceleration and a thirty-second margin. Do
    // not use the real-world clock. Current geometry is checked every frame.
    const horizon = bridge ? Math.max(12, bridge.plan.width + 12) + 30 : 0;
    const future = bridge && forecastBridge
      ? bridgeTideRange(this.cfg.model, this.cfg.clock.t, this.cfg.clock.t + horizon * this.cfg.clock.comp / 3600)
      : undefined;
    const later = future === null ? NaN : future?.[1];
    return { need, allowShallowerEscape, limit: this.limit(), harborPathBlocked: this.cfg.pathBlocked,
      bridgeBlocked: bridge ? ((from: Pose, to: Pose, water: number) => {
        if (!bridge.permits(from, to, water, hull, later)) return true;
        // The same tide prediction that closes an overhead route can also
        // expose a shallow seabed. Check the lower bound on entry as well
        // as the current-water check in sweptBoat. Permit a depth-improving
        // exit from a previously safe crossing instead of trapping the boat.
        if (!future || !Number.isFinite(need) || !bridge.beneath(to, hull)) return false;
        const toBottom = maxBoatBottom(to, this.cfg.heightAt, this.limit(), true);
        if (Math.min(future[0], water) - toBottom >= need) return false;
        return !bridge.beneath(from, hull) || toBottom > maxBoatBottom(from, this.cfg.heightAt, this.limit(), true) + 1e-6;
      }) : undefined };
  }

  private pierSegmentBlocked(x0: number, z0: number, x1: number, z1: number): boolean {
    return !!this.cfg.pier && segmentPierBlocked(this.cfg.pier.sites, { x: x0, z: z0 }, { x: x1, z: z1 });
  }

  private onPier(x: number, z: number): boolean {
    return !!this.cfg.pier && pierContains(this.cfg.pier.sites, x, z);
  }

  /** 보행면과 별도로 검사하는 일반 마른 땅 후보. */
  private beachLandPoint(): { x: number; z: number } | null {
    if (Math.abs(this.boat.v) >= WALK.landSpeed) return null;
    const { x, z } = this.boat;
    const c = this.cachedBeachPoint;
    if (c && c.x === x && c.z === z && c.water === this.lv && c.noLanding === this.cfg.noLanding) return c.result;
    const result = findDry(this.landDepthFrom(x, z), x, z, WALK.landRange);
    this.cachedBeachPoint = { x, z, water: this.lv, noLanding: this.cfg.noLanding, result };
    return result;
  }

  canBeachLand(): boolean {
    if (this.mode !== 'boat' || this.uiLock || this.missedOpen || this.cfg.clock.skipping || this.boat.push || this.boat.grounded) return false;
    if (this.formEnabled && (this.form.p !== 0 || this.form.dir !== 0)) return false;
    return !this.pierAssessment() && !!this.beachLandPoint();
  }

  /**
   * 내릴 곳을 찾을 때 쓰는 깊이. 마른 땅으로 뽑히지 않는 자리는 깊은 물(99)처럼 보이게 한다:
   * ① 내리지 않는 구역(noLanding) ② 배 자리(fx, fz)에서 곧게 가는 길이 구조물(윗길, 물 밖 더미)에 막히는 마른 땅.
   * ②가 없으면 방파제 바로 옆에 뜬 배에서 내릴 때 윗길 건너편에 내려설 수 있다(항구 설계서 F-2-2 보강).
   * 길 검사는 마른 후보에만 한다. 막는 함수(pathBlocked)가 없으면 예전과 같다.
   */
  private landDepthFrom(fx: number, fz: number, lv = this.lv): DepthFn {
    const blocked = this.cfg.pathBlocked;
    return (x, z) => {
      const d = lv - this.cfg.heightAt(x, z);
      if (d >= DRY_DEPTH) return d;
      const bridge = this.cfg.bridge;
      if (bridge && bridge.sweep({x:fx,z:fz,h:this.boat.h},{x,z,h:this.boat.h},lv,this.bridgeHull)!=='clear') return 99;
      return this.cfg.noLanding?.(x, z) || this.onPier(x, z) || promenadeContains(this.cfg.pier?.promenade, x, z) || this.cfg.pier?.walkPromenades?.some(p=>promenadeContains(p,x,z)) || blocked?.(fx, fz, x, z, lv) ||
        this.pierSegmentBlocked(fx, fz, x, z) ? 99 : d;
    };
  }

  private readonly limit = (): number => this.cfg.size * BOAT_LIMIT_FRAC;

  private readonly inBoundsDepth: DepthFn = (x, z) =>
    Math.abs(x) <= this.limit() && Math.abs(z) <= this.limit() ? this.depthAt(x, z) : -99;

  /**
   * 배 둘 자리를 찾을 때 쓰는 깊이: (fx, fz)에서 후보 자리까지 곧게 옮기는 길이 구조물에 막히면, 후보가 충분히 깊어도
   * 못 쓰는 자리(−99)로 친다. 막는 함수(pathBlocked)가 없으면 inBoundsDepth 그대로(항구 설계서 5-5).
   */
  private pathDepth(fx: number, fz: number, need: number, fromBoat = true): DepthFn {
    const blocked = this.cfg.pathBlocked;
    if (!blocked && !this.cfg.pier && !this.cfg.bridge) return this.inBoundsDepth;
    return (x, z) => {
      const d = this.inBoundsDepth(x, z);
      if (d < need) return d;
      if (blocked?.(fx, fz, x, z, this.lv) || this.pierSegmentBlocked(fx, fz, x, z)) return -99;
      if (this.cfg.pier?.sites.length || this.cfg.bridge) {
        const from = { x: fx, z: fz, h: this.boat.h };
        const to = { x, z, h: this.boat.h };
        // 최종 자세는 선체 전체를 검사한다. 사람의 위치(방파제 윗길 등)에는 출발 선체가 없으므로
        // 승선 후보까지의 사람 이동은 앞의 구조물 선분 검사로 판정한다.
        if (sweptBoat(this.cfg.pier?.sites ?? [], to, to, this.lv, this.cfg.heightAt, this.hullOptions(need, false)).blocked) return -99;
        if (fromBoat && sweptBoat(this.cfg.pier?.sites ?? [], from, to, this.lv, this.cfg.heightAt, this.hullOptions(-Infinity)).blocked) return -99;
      }
      return d;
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
      blocked: (blocked || this.cfg.pier || this.cfg.bridge) ? ((x0, z0, x1, z1) =>
        !!blocked?.(x0, z0, x1, z1, this.lv) || this.pierSegmentBlocked(x0, z0, x1, z1) ||
        (!!this.cfg.bridge && this.cfg.bridge.sweep({x:x0,z:z0,h:this.boat.h},{x:x1,z:z1,h:Math.atan2(x1-x0,z1-z0)},
          this.lv,BRIDGE_HULLS.allForms)!=='clear')) : undefined,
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
    if (this.cfg.bridge?.beneath(this.boat, BRIDGE_HULLS.allForms)) return {ok:false,reason:'structure'};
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
    // Automatic return is triggered by the same clearance probe as entry.
    // An unfolding request is never admitted under the reviewed deck.
    if (f.dir === 1 && this.cfg.bridge?.beneath(this.boat,BRIDGE_HULLS.allForms)) this.startAutoReturn('structure');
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

  private resetRunMotion(): void {
    this.runMix = 0;
    this.walkedNow = false;
  }

  /** 처음 자리로: 배를 시작 자리에 놓고 타는 중으로 되돌린다 */
  reset(start: Start): void {
    this.resetForm();
    this.usedForm = false;
    this.lastApproachSpeed = null;
    this.home = { pose: { ...start }, t: this.cfg.clock.t };
    this.clearPierState();
    Object.assign(this.boat, newBoat(start.x, start.z, start.h));
    this.pl.x = start.x;
    this.pl.z = start.z;
    this.pl.yaw = start.h;
    this.plAngle = start.h;
    this.mode = 'boat';
    this.resetRunMotion();
    this.tideNoticeT = 0;
    this.setMissed(false);
    this.clearWarn();
    this.shallowT = this.slowT = this.warnT = 0;
    this.refresh();
    this.lastRt = this.rt;
  }

  private clearPierState(): void {
    this.mooring = null;
    this.support = null;
    this.preferredBerth = null;
    this.preferredApproach = null;
    this.cachedWindow = null;
    this.cachedBeachPoint = null;
    this.transferT = 0;
    this.shownAct = undefined;
  }

  private setMissed(open: boolean): void {
    if (this.missedOpen === open) return;
    this.missedOpen = open;
    if (open) {
      this.resetForm();
      this.resetRunMotion();
    }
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

  /** 매 프레임. run은 달리기 요청이며 배 조작에는 영향을 주지 않는다. */
  update(dt: number, inp: { x: number; y: number }, moveYaw: number, run = false): void {
    if ((this.cfg.pier || this.cfg.bridge) && dt > 0.05) {
      const n = Math.ceil(dt / 0.05);
      for (let i = 0; i < n; i++) this.update(dt / n, inp, moveYaw, run);
      return;
    }
    const ev = this.cfg.events;
    this.walkedNow = false;
    this.tideNoticeT -= dt;
    this.refresh();
    const active = !this.restActive && !this.cfg.clock.skipping && !this.missedOpen;
    if (Number.isNaN(this.lastRt)) this.lastRt = this.rt;
    if (this.lastRt < 0 && this.rt >= 0 && active && (this.mode === 'walk' || this.barDist() < this.cfg.size * 0.32)) {
      ev.toast(WALK_MSG.tideTurned);
      this.tideNoticeT = 3.2;
    }
    this.lastRt = this.rt;
    this.shallowT -= dt;
    this.slowT -= dt;
    this.transferT = Math.max(0, this.transferT - dt);
    if (this.restActive || this.transferT > 0 || this.cfg.clock.skipping) inp = { x: 0, y: 0 };

    this.lastApproachSpeed = null;
    if (this.mode === 'boat') {
      this.resetRunMotion();
      const b = this.boat;
      const from = { x: b.x, z: b.z, h: b.h };
      const wasPushing = !!b.push;
      this.updateForm(dt);
      const f = this.form;
      const r = this.formEnabled && (f.p > 0 || f.dir !== 0 || this.landingResidual)
        ? stepBoat(b, inp, dt, this.depthAt, this.limit(), {
          mix: this.formMix, forwardCap: f.p > 0 ? FORM.forwardCap : BOAT.vMax,
        })
        : stepBoat(b, inp, dt, this.depthAt, this.limit());
      this.lastApproachSpeed = r.approachSpeed ?? null;
      if (this.landingResidual && b.v <= BOAT.accelFwd / BOAT.drag) this.landingResidual = false;
      let hullBlocked = false;
      if ((this.cfg.pier || this.cfg.bridge) && (from.x !== b.x || from.z !== b.z || from.h !== b.h)) {
        const result = sweptBoat(this.cfg.pier?.sites ?? [], from, b, this.lv, this.cfg.heightAt,
          this.hullOptions(wasPushing ? -Infinity : DRAFT,true,true));
        if (result.blocked) {
          // 기존 얕은 물 충돌과 같은 반동을 주되, 선체가 장애물 안으로 이동하지 않게 한다.
          // stepBoat에서 이미 얕은 물 반동이 적용됐으면 부호를 한 번 더 뒤집지 않는다.
          const impactSpeed = b.v;
          Object.assign(b, from);
          b.v = wasPushing ? 0 : r.bounced ? impactSpeed : impactSpeed * BOAT.bounce;
          if (this.lastApproachSpeed === null) this.lastApproachSpeed = Math.abs(impactSpeed);
          b.push = null;
          b.grounded = isGrounded(this.depthAt(b.x, b.z));
          r.bounced = true;
          hullBlocked = true;
        }
      }
      if (b.grounded && (f.p > 0 || f.dir !== 0)) this.resetForm();
      if (r.bounced && this.shallowT <= 0) {
        const nearHarbor = (x: number, z: number) => this.cfg.structureNear?.(x, z, STRUCT_NEAR_R) ||
          (this.cfg.pier && pierContains(this.cfg.pier.sites, x, z, STRUCT_NEAR_R));
        // 선체 모서리가 먼저 닿으면 중심은 2.5m보다 더 멀리 남을 수 있다.
        const hitHarbor = nearHarbor(b.x, b.z) || (hullBlocked && boatPoints(b).some(p => nearHarbor(p.x, p.z)));
        ev.toast(hitHarbor ? BOAT_MSG.breakwater : BOAT_MSG.shallow);
        this.shallowT = BOAT.shallowMsgEvery;
      }
    } else {
      if (this.mooring) {
        this.boat.anchored = true;
        this.boat.v = 0;
        this.boat.push = null;
        this.boat.grounded = isGrounded(this.depthAt(this.boat.x, this.boat.z));
      }
      if (!this.missedOpen) {
        const x0 = this.pl.x;
        const z0 = this.pl.z;
        const previous = this.walkSupport;
        let nextSupport: Support | null = previous;
        const to = { x: x0, z: z0 };
        const walkDepth: DepthFn = (this.cfg.pier || this.cfg.bridge) ? (x, z) => {
          if (x === x0 && z === z0) return this.lv - previous.y;
          to.x = x;
          to.z = z;
          nextSupport = resolveWalkSupport(this.cfg.pier?.sites ?? [], this.cfg.pier?.terrainSurface ?? this.cfg.heightAt, previous, { x: x0, z: z0 }, to, this.cfg.pier?.promenade,this.cfg.bridge,this.cfg.pier?.walkPromenades);
          return nextSupport ? this.lv - nextSupport.y : Infinity;
        } : this.depthAt;
        const mv = this.uiLock ? null : moveVector(this.pl.yaw + moveYaw, inp);
        // 상판과 경사로는 발밑 보행면 높이로 판정한다(아래 바다는 무관).
        const wet = walkDepth(x0, z0) > WALK.wadeDepth;
        const wantsRun = run && mv !== null;
        this.runMix = this.cfg.dryGroundOnlyRun && (previous.kind !== 'ground' || wet) ? 0 : rampRun(this.runMix, wantsRun && !wet, dt);
        const r = stepWalk(this.pl, mv, dt, walkDepth, this.runMix);
        if (!Number.isNaN(r.angle)) this.plAngle = r.angle;
        // 걷기 문: 막히면 걷기 전 자리로 되돌린다(walk.ts는 그대로 둔다). 'wall'은 까닭을 알리지 않는다
        const gate = r.moved ? (this.cfg.gate?.(x0, z0, this.pl.x, this.pl.z) ?? 'ok') : 'ok';
        if (gate !== 'ok') {
          this.pl.x = x0;
          this.pl.z = z0;
          this.support = previous;
        } else if (r.moved) this.support = nextSupport;
        this.walkedNow = r.moved && gate === 'ok' && (this.pl.x !== x0 || this.pl.z !== z0);
        const why = gate === 'edge' ? WALK_MSG.bwEdge : gate === 'armor' ? WALK_MSG.bwArmor : r.blocked ? WALK_MSG.tooDeep : null;
        if (why && this.slowT <= 0) {
          ev.toast(why);
          this.slowT = 3;
        }
        // 안전·충돌 알림이 우선한다. 물에 찬 보행면에서 유효 입력 중일 때 세션당 한 번 안내한다.
        if (wantsRun && wet && !this.wetRunTold && !why && this.slowT <= 0 && this.tideNoticeT <= 0 &&
            !isMissed(this.walkDepthAt(this.pl.x, this.pl.z))) {
          this.wetRunTold = true;
          ev.toast(WALK_MSG.noRunWet);
        }
      } else {
        this.runMix = rampRun(this.runMix, false, dt);
      }
      this.checkMissed();
      this.checkWarn(dt);
    }
    if (active) this.checkStamps();
  }

  private checkMissed(): void {
    if (this.missedOpen || !isMissed(this.walkDepthAt(this.pl.x, this.pl.z))) return;
    this.clearWarn();
    this.setMissed(true);
    this.cfg.events.tone([330, 262], 0.25, 'triangle');
  }

  private checkWarn(dt: number): void {
    this.warnT -= dt;
    if (this.warnT > 0 || this.missedOpen) return;
    this.warnT = 0.25;
    const { model, clock, events } = this.cfg;
    const w = warnInfo(model, clock.t, clock.comp, this.walkSupport.y, this.rt > 0);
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

  /** 승하선 보간이나 시간 이동 중의 조종 명령은 무시된다. */
  get transferring(): boolean { return this.transferT > 0 || this.cfg.clock.skipping; }

  /** 기존 도장과 뱃사람 수첩은 동일한 지형·거리·수위 조건을 쓴다. */
  stampEvidence(): number {
    const { bar, road, size } = this.cfg;
    if (this.mode === 'walk' && this.walkSupport.kind !== 'ground') return 0;
    let areas = 0;
    if (bar) {
      const d = this.barDist();
      if (this.lv < bar.crest - 0.02 && d < size * 0.32) areas |= STAMP_AREA.bar;
      if (this.mode === 'walk' && d < WALK.crestRadius) areas |= STAMP_AREA.crest;
    }
    if (road && this.lv < road.crest - 0.02 && this.roadDist() < size * ROAD_NEAR) areas |= STAMP_AREA.road;
    return areas;
  }

  private checkStamps(): void {
    const areas = this.stampEvidence();
    if (areas & STAMP_AREA.bar) this.stamp(STAMP.barFound);
    if (areas & STAMP_AREA.crest) this.stamp(STAMP.barTop);
    if (areas & STAMP_AREA.road) this.stamp(STAMP.roadFound);
  }

  /** 접안 후보·같은 사다리 귀환 조건. 물때 미래 예측은 별도 요청 시에만 계산한다. */
  pierAssessment(): Assessment | null {
    const p = this.cfg.pier;
    if (!p) return null;
    let a: Assessment | null;
    if (this.mode === 'boat') {
      a = this.assessBoatBerth(this.boat, this.lv, this.cfg.clock.t, this.preferredBerth ?? undefined);
      this.preferredBerth = a?.berth ?? null;
    } else if (this.mooring) {
      const site = p.sites.find(s => s.id === this.mooring!.berth.pierId);
      a = site ? assessReturn(site, this.mooring.berth, this.pl, this.walkSupport, this.lv) : null;
    } else return null;
    if (a && (this.uiLock || this.cfg.clock.skipping || this.missedOpen || this.boat.push || this.transferT > 0)) {
      return { ...a, action: null, reason: 'locked' };
    }
    return a;
  }

  /** Read-only physical berth assessment for a stationary cabin viewer.
   * UI locking must not turn an unsafe berth into a valid one, or vice versa. */
  stationaryBerthAssessment(): Assessment | null {
    if(this.mode!=='boat'||this.boat.push||this.boat.grounded||this.transferring||
      this.warnOn||this.missedOpen||this.cfg.clock.skipping)return null;
    return this.assessBoatBerth(this.boat,this.lv,this.cfg.clock.t,this.preferredBerth??undefined);
  }

  /** An anchored viewer must still have a fully floating, unblocked hull. */
  stationaryHullSafe(): boolean {
    const pose=this.boat,water=this.lv,{pier,heightAt,pathBlocked,bridge}=this.cfg;
    if(![pose.x,pose.z,pose.h,water].every(Number.isFinite))return false;
    if(pierBoatCollision(pier?.sites??[],pose)||harborHullBlocked(pose,pose,water,pathBlocked)||
      (!!bridge&&bridge.check(pose,water,BRIDGE_HULLS.survey)!=='clear'))return false;
    return water-maxBoatBottom(pose,heightAt,this.limit(),true)>=PIER.MIN_DEPTH-1e-6;
  }

  /** 실제 접안과 항구 이동 후보에 공통으로 쓰는 판정. 후보 검사에서는 이전 접안 선호를 쓰지 않는다. */
  private assessBoatBerth(boat: Pose & { v: number }, water: number, t: number, preferred?: Berth): Assessment | null {
    const p = this.cfg.pier;
    if (!p) return null;
    const a = assessBerth(p.sites, boat, water, this.cfg.heightAt, { ...this.hullOptions(), preferred });
    return a?.action === 'land' && !fiveMinuteReady(a.berth, this.cfg.model, t) ? { ...a, action: null, reason: 'wait' } : a;
  }

  /** 잔교에서 55m 안으로 들어오면 안내만 띄우며 65m에서 해제한다. 행동 범위와 독립적이다. */
  approachAssessment(): Assessment | null {
    if (!this.cfg.pier || this.mode !== 'boat') return null;
    const a = approachBerth(this.cfg.pier.sites, this.boat, this.lv, this.preferredApproach ?? undefined);
    this.preferredApproach = a?.berth ?? null;
    return a;
  }

  /** 다음 유효한 분 단위 승선 구간. 매 프레임의 행동 판정에서는 호출하지 않는다. */
  pierWindow(berth = this.mooring?.berth ?? this.pierAssessment()?.berth): [number, number] | null {
    if (!berth) return null;
    const { model, clock } = this.cfg;
    const c = this.cachedWindow;
    if (c?.berth === berth && clock.t >= c.t && (c.result ? clock.t < c.result[1] : clock.t - c.t < 0.25)) return c.result;
    const result = nextBerthWindow(berth, model, clock.t);
    this.cachedWindow = { berth, t: clock.t, result };
    return result;
  }

  private actionTarget(): ActionTarget | null {
    if (this.cfg.clock.skipping || this.uiLock || this.missedOpen || this.transferT > 0) return null;
    if (this.mode === 'boat') {
      if (this.boat.push) return null;
      if (this.boat.grounded) return { kind: 'push', berth: null };
      if (this.formEnabled && (this.form.p !== 0 || this.form.dir !== 0)) return null;
      const pier = this.pierAssessment();
      if (pier) return pier.action === 'land' ? { kind: 'land', berth: pier.berth } : null;
      if (this.beachLandPoint()) return { kind: 'land', berth: null };
    } else {
      if (this.mooring) {
        const pier = this.pierAssessment();
        return pier?.action === 'board' ? { kind: 'board', berth: pier.berth } : null;
      }
      const d = Math.hypot(this.pl.x - this.boat.x, this.pl.z - this.boat.z);
      if (this.walkSupport.kind === 'ground' && d < WALK.boardRange && nearWater(this.depthAt, this.pl.x, this.pl.z, WALK.boardNearWater)) return { kind: 'board', berth: null };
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

  private actionKey(target: ActionTarget | null): string | null {
    return target ? `${target.kind}:${target.berth ? `${target.berth.pierId}:${target.berth.side}` : 'beach'}` : null;
  }

  /** 지금 눌러서 할 수 있는 행동. 없으면 null */
  evalAct(): ActKind | null { return this.actionTarget()?.kind ?? null; }

  /** 버튼에 실제 표시한 행동의 대상까지 기억한다. */
  displayAct(): ActKind | null {
    const target = this.actionTarget();
    this.shownAct = this.actionKey(target);
    return target?.kind ?? null;
  }

  /** 행동 버튼의 글자 */
  actLabel(k: ActKind | null): string {
    if (k === 'land' && this.preferredBerth) return PIER_T.land;
    if (k === 'board' && this.mooring) return PIER_T.board;
    if (k) return ACT_LABEL[k];
    return this.mode === 'boat' ? HUD_T.actBoat : this.running ? HUD_T.actRun : HUD_T.actWalk;
  }

  /** 달리기를 요청했다는 뜻이 아니라 실제로 이동했고 섞기 값이 절반을 넘었다는 뜻이다. */
  get running(): boolean {
    return this.mode === 'walk' && this.walkedNow && this.runMix > 0.5;
  }

  /** 행동을 한다. 표시 시점과 달라진 대상은 새로 확인할 때까지 실행하지 않는다. */
  doAct(): ActKind | null {
    const beforeLevel = this.lv;
    this.refresh();
    if (this.cfg.pier && this.mode === 'boat' && !this.boat.push && this.lv !== beforeLevel) this.boat.grounded = isGrounded(this.depthAt(this.boat.x, this.boat.z));
    const target = this.actionTarget();
    if (this.shownAct !== undefined && this.shownAct !== this.actionKey(target)) {
      this.cfg.events.toast(PIER_T.changed, 3);
      return null;
    }
    if (!target) return null;
    const k = target.kind;
    if (target.berth) return this.transferAtPier(target);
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
      this.resetRunMotion();
      this.resetForm();
      this.support = null;
      // 물이 더 빠져도 뜰 수 있는 깊은 쪽에 닻을 내린다
      const low = this.rt < 0 ? nextExtreme(model, clock.t, 'low') : null;
      const fall = low === null ? 0 : Math.max(0, this.lv - level(model, low));
      const need = DRAFT + fall + WALK.anchorMargin;
      let a = findDeep(this.pathDepth(b.x, b.z, need), b.x, b.z, need, WALK.anchorSearch);
      if (a && Math.hypot(a.x - this.pl.x, a.z - this.pl.z) > WALK.boardRange - 5) {
        const nearWalker = this.pathDepth(this.pl.x, this.pl.z, need, false);
        const nearBoat = this.pathDepth(b.x, b.z, need);
        const candidateDepth: DepthFn = (x, z) => {
          const d = nearWalker(x, z);
          return this.cfg.pier && d >= need ? nearBoat(x, z) : d;
        };
        a = findDeep(candidateDepth, this.pl.x, this.pl.z, need, Math.min(WALK.anchorSearch, WALK.boardRange - 5)) ?? a;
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
      const need = DRAFT + WALK.boardMargin;
      const path = this.pathDepth(this.pl.x, this.pl.z, need, false);
      const candidate = findDeep(path, this.pl.x, this.pl.z, need, WALK.boardSearch);
      if (!candidate && this.cfg.pier && path(b.x, b.z) < need) {
        events.toast(PIER_T.noSafePath, 4);
        return null;
      }
      const p = candidate ?? { x: b.x, z: b.z };
      b.x = p.x;
      b.z = p.z;
      b.push = null;
      b.grounded = false;
      b.v = 0;
      b.anchored = false;
      this.mode = 'boat';
      this.resetRunMotion();
      this.resetForm();
      this.support = null;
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
    this.shownAct = undefined;
    return k;
  }

  clearDeparture(berth: Berth, water: number): boolean {
    const p = this.cfg.pier;
    const end = berth.exit[berth.exit.length - 1];
    return !!p && !!end && !sweptBoat(p.sites, berth.boat, end, water, this.cfg.heightAt,
      this.hullOptions(PIER.MIN_DEPTH, false)).blocked;
  }

  private transferAtPier(target: ActionTarget): ActKind | null {
    const berth = target.berth;
    const p = this.cfg.pier;
    if (!berth || !p) return null;
    const site = p.sites.find(s => s.id === berth.pierId);
    if (!site) return null;
    const { events, clock } = this.cfg;
    if (!this.clearDeparture(berth, this.lv)) {
      events.toast(PIER_T.noSafePath, 4);
      return null;
    }
    this.resetForm();
    if (target.kind === 'land') {
      const foot = supportAt(p.sites, p.terrainSurface, berth.foot.x, berth.foot.z, { kind: 'deck', pierId: berth.pierId, y: PIER.DECK_Y });
      if (foot.kind !== 'deck' || foot.pierId !== berth.pierId) return null;
      this.mooring = { berth, landedAt: clock.t, lastSafePose: { x: this.boat.x, z: this.boat.z, h: this.boat.h } };
      Object.assign(this.boat, newBoat(berth.boat.x, berth.boat.z, berth.boat.h), { anchored: true });
      const yaw = berth.boat.h + Math.PI;
      Object.assign(this.pl, berth.foot, { yaw });
      this.plAngle = yaw;
      this.mode = 'walk';
      this.support = foot;
      events.toast(PIER_T.landed, 4);
      events.tone([392, 523], 0.14);
    } else if (target.kind === 'board') {
      Object.assign(this.boat, newBoat(berth.boat.x, berth.boat.z, berth.boat.h));
      this.mode = 'boat';
      this.clearPierState();
      this.clearWarn();
      events.toast(PIER_T.boarded, 4);
      events.tone([523, 392], 0.14);
    } else return null;
    this.resetRunMotion();
    this.transferT = 0.18;
    this.shownAct = null;
    return target.kind;
  }

  /** 같은 사다리에서 다음 유효 물때까지 건너뛴다. 승선은 별도 입력이다. */
  waitForPier(): boolean {
    if (!this.mooring || this.mode !== 'walk') return false;
    this.refresh();
    const a = this.pierAssessment();
    if (!a || !['shallow', 'height', 'wait'].includes(a.reason)) return false;
    const b = this.mooring.berth;
    const support = this.walkSupport;
    if (support.kind !== 'deck' || support.pierId !== b.pierId ||
      Math.hypot(this.pl.x - b.foot.x, this.pl.z - b.foot.z) > PIER.BOARD_R) return false;
    const window = this.pierWindow(b);
    if (!window || !(window[0] > this.cfg.clock.t) || !this.trySkip(window[0])) return false;
    const w = level(this.cfg.model, window[0]);
    if (!berthReady(b, w) || !this.clearDeparture(b, w)) {
      this.cfg.events.toast(PIER_T.noSafePath, 4);
      return false;
    }
    this.cfg.clock.skipTo(window[0]);
    this.shownAct = null;
    return true;
  }

  /** 안전하게 뜨는 마지막 자세 또는 시작 자세와 시간으로 복원한다. 유효 후보가 없으면 기존 상태를 보존한다. */
  recoverPier(): boolean {
    if (!this.mooring || !this.cfg.pier) return false;
    const p = this.cfg.pier;
    const { clock, model, heightAt, events } = this.cfg;
    const valid = (pose: Pose, t: number) => !sweptBoat(p.sites, pose, pose, level(model, t), heightAt, this.hullOptions(DRAFT, false)).blocked;
    const last = this.mooring.lastSafePose;
    let pose: Start | null = null;
    let t = clock.t;
    if (valid(last, t)) pose = last;
    else if (this.home && valid(this.home.pose, this.home.t)) {
      pose = this.home.pose;
      t = this.home.t;
    }
    if (!pose) return false;
    const home = this.home;
    clock.t = t;
    this.uiLock = false;
    this.reset(pose);
    this.home = home;
    events.toast(PIER_T.recovered, 4);
    return true;
  }

  /** 항구 바로 가기: 출발 상태와 관계없이 도착 자세만 검사한다. 실시간 세션·시계·캐시는 바꾸지 않는다.
   * 미리보기와 미래 물때 예측에 사용하며, 실제 이동은 아래 relocate에서 지금 시각으로 다시 검사한다.
   * 권역 안 선체 전체의 부유·충돌, 실제 하선 조건을 확인한다. */
  canRelocateTo(x: number, z: number, h: number, lv = level(this.cfg.model, this.cfg.clock.t),
    lvLater = level(this.cfg.model, this.cfg.clock.t + PORT.laterH), t = this.cfg.clock.t): boolean {
    if (![x, z, h, lv, lvLater, t].every(Number.isFinite) || Math.abs(x) > this.limit() || Math.abs(z) > this.limit()) return false;
    const { heightAt, pier } = this.cfg;
    const bottom = heightAt(x, z);
    if (!Number.isFinite(bottom) || lv - bottom < PORT.needNow || lvLater - bottom < PORT.needLater) return false;
    const pose = { x, z, h };
    const sites = pier?.sites ?? [];
    // 실제 잔교 접안 자리를 정할 때와 같은 조밀한 선체 표본으로 두 시각의 안전을 검사한다.
    // 움직이지 않는 도착 자세이므로 선체 바닥 최고 높이는 한 번만 잰다.
    if (pierBoatCollision(sites, pose) || harborHullBlocked(pose, pose, lv, this.cfg.pathBlocked) ||
        harborHullBlocked(pose, pose, lvLater, this.cfg.pathBlocked) ||
        (!!this.cfg.bridge && this.cfg.bridge.check(pose,Math.max(lv,lvLater),BRIDGE_HULLS.survey)!=='clear')) return false;
    const hullBottom = maxBoatBottom(pose, heightAt, this.limit(), true);
    if (!Number.isFinite(hullBottom) || Math.min(lv, lvLater) - hullBottom < DRAFT - 1e-6) return false;
    const approach = this.assessBoatBerth({ ...pose, v: 0 }, lv, t);
    if (approach) {
      // 접안 영역에서는 기존 행동 단추와 같은 접안 판정을 쓰며 해변 규칙으로 우회하지 않는다.
      if (approach.action !== 'land' || !pier || !this.clearDeparture(approach.berth, lv)) return false;
      const foot = supportAt(pier.sites, pier.terrainSurface, approach.berth.foot.x, approach.berth.foot.z,
        { kind: 'deck', pierId: approach.berth.pierId, y: PIER.DECK_Y });
      return foot.kind === 'deck' && foot.pierId === approach.berth.pierId;
    }
    return findDry(this.landDepthFrom(x, z, lv), x, z, WALK.landRange) !== null;
  }

  /** 최신 PortTravel 계획으로 물길을 확인한 호출자가 확정하는 한 번의 이동. 지도 쪽 일시 잠금 중에도 실행할 수 있으나
   * 사람이 걷거나 승하선/밀기/시간 건너뛰기 중이면 거부한다. 실패 시 어떤 상태도 바꾸지 않는다. */
  relocate(x: number, z: number, h: number): boolean {
    const { model, clock, heightAt } = this.cfg;
    if (this.mode !== 'boat' || this.missedOpen || this.boat.grounded || this.boat.push || clock.skipping || this.transferT > 0 ||
        ![this.boat.x, this.boat.z, this.boat.h, clock.t].every(Number.isFinite) ||
        Math.abs(this.boat.x) > this.limit() || Math.abs(this.boat.z) > this.limit()) return false;
    const lv = level(model, clock.t);
    if(this.cfg.bridge?.beneath(this.boat,this.bridgeHull))return false;
    const sourceDepth = lv - heightAt(this.boat.x, this.boat.z);
    if (!Number.isFinite(sourceDepth) || isGrounded(sourceDepth) ||
        !this.canRelocateTo(x, z, h, lv, level(model, clock.t + PORT.laterH), clock.t)) return false;

    // 움직이기 전에 모든 유효성 검사를 끝냈다. 보유 기록과 시계, 시작 지점은 그대로 둔다.
    this.resetForm();
    this.clearPierState();
    this.lastApproachSpeed = null;
    Object.assign(this.boat, newBoat(x, z, h));
    Object.assign(this.pl, { x, z, yaw: h });
    this.plAngle = h;
    this.shallowT = this.slowT = this.warnT = 0;
    this.refresh();
    this.lastRt = this.rt;
    this.clearWarn();
    return true;
  }

  /** '배에서 다시 시작': 물때 놓침 화면을 닫고 배로 돌아온다 */
  restartFromBoat(): void {
    this.resetForm();
    if (this.mooring) {
      if (!this.recoverPier()) this.cfg.events.toast(PIER_T.cannotRecover, 4);
      return;
    }
    if (this.cfg.pier || this.cfg.bridge) {
      this.refresh();
      const safe = (pose: Pose, t: number) => !sweptBoat(this.cfg.pier?.sites ?? [], pose, pose,
        level(this.cfg.model, t), this.cfg.heightAt, this.hullOptions(DRAFT, false)).blocked;
      if (!safe(this.boat, this.cfg.clock.t)) {
        if (!this.home || !safe(this.home.pose, this.home.t)) {
          this.cfg.events.toast(PIER_T.cannotRecover, 4);
          return;
        }
        this.cfg.clock.t = this.home.t;
        this.reset(this.home.pose);
        return;
      }
    }
    this.clearPierState();
    this.setMissed(false);
    this.clearWarn();
    this.mode = 'boat';
    this.resetRunMotion();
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
    if (this.missedOpen || this.cfg.clock.skipping || !Number.isFinite(to) || to <= this.cfg.clock.t || (!ignoreUiLock && this.uiLock)) return false;
    if (this.mode !== 'walk') {
      if(this.cfg.bridge?.beneath(this.boat,this.bridgeHull)){this.cfg.events.toast(DJ_ARCH_T.session01,4);return false;}
      return true;
    }
    const { model, clock, events } = this.cfg;
    if(this.cfg.blockWalkSkip?.(this.pl.x,this.pl.z)){events.toast(WALK_MSG.skipBlocked,4);return false;}
    if (!skipBlocked(model, clock.t, to, this.walkSupport.y)) return true;
    events.toast(WALK_MSG.skipBlocked, 4);
    return false;
  }
}
