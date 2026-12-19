/**
 * 게임 소리(Web Audio). 첫 누름(터치·클릭·키) 뒤에만 켜진다: 브라우저가 그 전에는 소리를 허락하지 않는다.
 * 소리를 끄면 전체 크기를 0으로 한다. 컴퓨터나 폰이 소리를 못 내거나 켜지 못해도 놀이는 그대로 된다(모든 호출이 조용히 넘어간다).
 * 아이폰은 무음 스위치가 켜져 있으면 들리지 않을 수 있다(설정 화면에 안내).
 */
import { MASTER_GAIN, seaNoise, shutterNoise, toneNotes } from './synth';

/** 시험에서 바꿔 끼울 수 있게 Web Audio 중 쓰는 부분만 적은 모양 */
export interface AudioParamLike {
  value: number;
  setValueAtTime(v: number, t: number): unknown;
  linearRampToValueAtTime(v: number, t: number): unknown;
  exponentialRampToValueAtTime(v: number, t: number): unknown;
  setTargetAtTime(v: number, t: number, tc: number): unknown;
  cancelScheduledValues?(t: number): unknown;
}
export interface NodeLike {
  connect(n: unknown): unknown;
}
export interface GainLike extends NodeLike {
  gain: AudioParamLike;
}
export interface OscLike extends NodeLike {
  type: string;
  frequency: { value: number };
  start(t?: number): void;
  stop(t?: number): void;
}
export interface BufLike {
  getChannelData(ch: number): Float32Array;
}
export interface SrcLike extends NodeLike {
  buffer: unknown;
  loop: boolean;
  start(t?: number): void;
}
export interface CtxLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: string;
  readonly destination: unknown;
  createGain(): GainLike;
  createOscillator(): OscLike;
  createBuffer(ch: number, len: number, rate: number): BufLike;
  createBufferSource(): SrcLike;
  createBiquadFilter(): NodeLike & { type: string; frequency: { value: number } };
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close?(): Promise<void> | void;
}

export type CtxFactory = () => CtxLike | null;
export type FormBeat = 'start' | 'rise' | 'return';

const speedGain = (mix: number, q: number): number => {
  const unit = (v: number) => Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
  return 0.75 * unit(mix) * unit(q);
};

const defaultFactory: CtxFactory = () => {
  try {
    const w = window as unknown as { AudioContext?: new () => CtxLike; webkitAudioContext?: new () => CtxLike };
    const C = w.AudioContext ?? w.webkitAudioContext;
    return C ? new C() : null;
  } catch {
    return null;
  }
};

export class GameAudio {
  private ctx: CtxLike | null = null;
  private master: GainLike | null = null;
  private waveG: GainLike | null = null;
  private seaBuf: BufLike | null = null;
  private speedG: GainLike | null = null;
  private speedTarget = 0;
  private speedTried = false;
  private beatOscs: { osc: OscLike; until: number }[] = [];
  private shutterBuf: BufLike | null = null;
  private masterTarget = 0;
  private on: boolean;
  private tried = false;
  private hidden = false;

  constructor(
    enabled = true,
    private readonly factory: CtxFactory = defaultFactory,
  ) {
    this.on = enabled;
  }

  /** 소리가 켜져 있나(설정) */
  get enabled(): boolean {
    return this.on;
  }

  /** 소리를 낼 준비가 됐나(첫 누름 뒤 + 켜는 데 성공) */
  get ready(): boolean {
    return this.ctx !== null;
  }

  /** 첫 손길 듣기를 그만두어도 되는가(소리를 못 내는 기기이거나, 꺼져 있거나, 실제로 소리가 돌기 시작함) */
  get settled(): boolean {
    if (this.tried && !this.ctx) return true;
    if (!this.ctx) return false;
    return !this.on || this.ctx.state === 'running';
  }

  get state(): string {
    return this.ctx?.state ?? 'none';
  }

  /** 지금 전체 크기(시험·표시용) */
  get masterGain(): number {
    return this.master ? this.masterTarget : 0;
  }

  /** 첫 누름에서 부른다. 이미 켰거나 켜지 못하면 아무 일도 없다. */
  unlock(): void {
    if (this.tried && !this.ctx) return;
    if (this.ctx) {
      if (this.on && !this.hidden && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      return;
    }
    this.tried = true;
    let c: CtxLike | null = null;
    try {
      c = this.factory();
    } catch {
      c = null;
    }
    if (!c) return;
    try {
      const master = c.createGain();
      this.masterTarget = this.on ? MASTER_GAIN : 0;
      master.gain.value = this.masterTarget;
      master.connect(c.destination);
      // 파도 소리: 2초짜리 잡음을 되풀이하고 낮은 소리만 통과
      const len = Math.floor(c.sampleRate * 2);
      const buf = c.createBuffer(1, len, c.sampleRate);
      buf.getChannelData(0).set(seaNoise(len));
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 650;
      const waveG = c.createGain();
      waveG.gain.value = 0;
      src.connect(f);
      f.connect(waveG);
      waveG.connect(master);
      src.start();
      const shLen = Math.floor(c.sampleRate * 0.06);
      const shBuf = c.createBuffer(1, shLen, c.sampleRate);
      shBuf.getChannelData(0).set(shutterNoise(shLen));
      this.shutterBuf = shBuf;
      this.ctx = c;
      this.master = master;
      this.waveG = waveG;
      this.seaBuf = buf;
      if (this.hidden) void c.suspend().catch(() => undefined);
      else if (this.on && c.state === 'suspended') void c.resume().catch(() => undefined);
    } catch {
      try {
        void c.close?.();
      } catch {
        /* 닫기 실패는 무시 */
      }
      this.ctx = null;
      this.master = null;
      this.waveG = null;
      this.seaBuf = null;
      this.shutterBuf = null;
      this.masterTarget = 0;
    }
  }

  /** 소리를 켜고 끈다(설정). 끄면 전체 크기가 부드럽게 0이 된다. */
  setEnabled(v: boolean): void {
    this.on = v;
    this.masterTarget = v ? MASTER_GAIN : 0;
    if (!v) {
      this.silenceSpeedboat();
      this.stopFormBeats();
    }
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues?.(now);
      this.master.gain.setTargetAtTime(this.masterTarget, now, 0.03);
      if (v && !this.hidden && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    }
  }

  private silenceSpeedboat(): void {
    if (!this.speedG || !this.ctx) return;
    try {
      const p = this.speedG.gain, now = this.ctx.currentTime;
      p.cancelScheduledValues?.(now);
      p.setValueAtTime(0, now);
    } catch { /* 마스터 크기와 화면 숨김은 그대로 적용한다 */ }
    this.speedTarget = 0;
  }

  /** 알림음: 음 높이(Hz) 목록을 차례로 */
  tone(freqs: readonly number[], dur = 0.18, type: 'sine' | 'square' | 'triangle' = 'sine', vol = 0.16): void {
    this.playNotes(freqs, dur, type, vol, false);
  }

  private playNotes(freqs: readonly number[], dur: number, type: 'sine' | 'square' | 'triangle', vol: number, form: boolean): void {
    const c = this.ctx;
    const m = this.master;
    if (!c || !m || !this.on) return;
    try {
      const now = c.currentTime;
      for (const n of toneNotes(freqs, dur, vol)) {
        if (!(n.vol > 0) || !(n.dur > 0)) continue;
        const d = Math.max(0.02, n.dur);
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type;
        o.frequency.value = n.freq;
        const st = now + n.start;
        g.gain.setValueAtTime(0, st);
        g.gain.linearRampToValueAtTime(n.vol, st + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, st + d);
        o.connect(g);
        g.connect(m);
        o.start(st);
        o.stop(st + d + 0.05);
        if (form) this.beatOscs.push({ osc: o, until: st + d + 0.05 });
      }
    } catch {
      /* 소리가 안 나도 놀이는 계속 */
    }
  }

  /** 찰칵 */
  shutter(): void {
    const c = this.ctx;
    const m = this.master;
    if (!c || !m || !this.on) return;
    try {
      let b = this.shutterBuf;
      if (!b) {
        const len = Math.floor(c.sampleRate * 0.06);
        b = c.createBuffer(1, len, c.sampleRate);
        b.getChannelData(0).set(shutterNoise(len));
        this.shutterBuf = b;
      }
      const n = c.createBufferSource();
      n.buffer = b;
      n.loop = false;
      const g = c.createGain();
      g.gain.value = 0.25;
      n.connect(g);
      g.connect(m);
      n.start();
    } catch {
      /* 소리가 안 나도 놀이는 계속 */
    }
  }

  /** 파도 소리 크기(0~1). 물가 가까이일수록 크게 */
  setWave(level: number): void {
    if (!this.ctx || !this.waveG) return;
    this.waveG.gain.setTargetAtTime(Math.max(0, level), this.ctx.currentTime, 0.4);
  }

  /** 변신 배의 물 가르는 소리. 기존 바다 잡음에서 높은 대역만 한 번 더 통과시킨다. */
  setSpeedboat(mix: number, q: number): void {
    const c = this.ctx, m = this.master;
    if (!c || !m || !this.seaBuf) return;
    const target = this.on && !this.hidden && c.state === 'running' ? speedGain(mix, q) : 0;
    try {
      // 처음 필요한 때에만 소스를 만든다. 일반 탐사선에서는 추가 오디오 경로도 없다.
      if (target > 0 && !this.speedG && !this.speedTried) {
        this.speedTried = true;
        const src = c.createBufferSource();
        src.buffer = this.seaBuf;
        src.loop = true;
        const filter = c.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 1100;
        const g = c.createGain();
        g.gain.value = 0;
        src.connect(filter);
        filter.connect(g);
        g.connect(m);
        src.start();
        this.speedG = g;
      }
      if (this.speedG && target !== this.speedTarget) {
        this.speedTarget = target;
        const p = this.speedG.gain;
        p.cancelScheduledValues?.(c.currentTime);
        // 탭 숨기기·음소거에는 즉시 무음, 주행이나 정지 전환은 짧게 보간.
        if (target === 0 && (!this.on || this.hidden || c.state !== 'running')) p.setValueAtTime(0, c.currentTime);
        else p.setTargetAtTime(target, c.currentTime, 0.12);
      }
    } catch {
      /* 추가 소리를 낼 수 없어도 기존 배 항해에는 영향이 없다. */
    }
  }

  /** 성공한 변신 사건에서만 부른다. 진행도를 읽어 프레임마다 재생하지 않는다. */
  formBeat(kind: FormBeat): void {
    const c = this.ctx;
    if (!this.on || this.hidden || !c || c.state !== 'running') return;
    // 전개 시작과 떠오름이 가까운 시각에 일어나도 각각의 음은 끝까지 울린다.
    this.beatOscs = this.beatOscs.filter(({ until }) => until > c.currentTime);
    const notes = kind === 'start' ? [392, 523] : kind === 'rise' ? [659] : [523, 392];
    this.playNotes(notes, 0.12, 'sine', 0.09, true);
  }

  private stopFormBeats(): void {
    if (this.ctx) {
      const now = this.ctx.currentTime;
      for (const { osc, until } of this.beatOscs) {
        if (until > now) {
          try { osc.stop(now); } catch { /* 이미 멈춘 음 */ }
        }
      }
    }
    this.beatOscs = [];
  }

  /** 화면이 가려지면 소리를 멈추고, 돌아오면 켠다 */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    const c = this.ctx;
    if (!c) return;
    if (hidden) {
      this.silenceSpeedboat();
      this.stopFormBeats();
      void c.suspend().catch(() => undefined);
    }
    else if (this.on) void c.resume().catch(() => undefined);
  }
}

/**
 * 첫 누름(터치·클릭·키)에서 f를 부르고, done()이 참이 되면 듣기를 그만둔다.
 * 아이폰 사파리는 pointerdown으로 소리가 풀리지 않을 수 있어 done을 주면 running이 될 때까지 이어 듣는다.
 */
export function onFirstGesture(
  target: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  f: () => void,
  done: () => boolean = () => true,
): () => void {
  const evs = ['pointerdown', 'touchend', 'keydown', 'click'] as const;
  const stop = () => {
    for (const e of evs) target.removeEventListener(e, handler, true);
  };
  const handler = () => {
    f();
    if (done()) stop();
  };
  for (const e of evs) target.addEventListener(e, handler, true);
  return stop;
}
