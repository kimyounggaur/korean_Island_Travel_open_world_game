/**
 * 게임 소리(Web Audio). 첫 누름(터치·클릭·키) 뒤에만 켜진다: 브라우저가 그 전에는 소리를 허락하지 않는다.
 * 소리를 끄면 전체 크기를 0으로 한다. 컴퓨터나 폰이 소리를 못 내거나 켜지 못해도 놀이는 그대로 된다(모든 호출이 조용히 넘어간다).
 * 아이폰은 무음 스위치가 켜져 있으면 들리지 않을 수 있다(설정 화면에 안내).
 */
import { MASTER_GAIN, seaNoise, shutterNoise, toneNotes } from './synth';
import { concertEvents, isConcertMotif, type ConcertMotif } from '../deokjeok/concert';
import { returnEvents, type ReturnTimbre } from '../archipelago/music';
import { SOIJAK_PHRASE } from '../soijak/ambience';
import { isSoundRecipe, mixGains, type SoundRecipe, type Weather } from '../seungbong/listen';
import { renderAmbience, renderRecipe, renderNote } from '../seungbong/sound';
import type { ScoreNote } from '../seungbong/score';
import { GREETING, greetingEvents, isNoteKey, type GreetingEvent, type GreetingTimbre } from '../ijak/greeting';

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
  disconnect?(): void;
}
export interface GainLike extends NodeLike {
  gain: AudioParamLike;
}
export interface OscLike extends NodeLike {
  onended?: (() => void) | null;
  type: string;
  frequency: { value: number };
  start(t?: number): void;
  stop(t?: number): void;
}
export interface BufLike {
  getChannelData(ch: number): Float32Array;
}
export interface SrcLike extends NodeLike {
  onended?: (() => void) | null;
  buffer: unknown;
  loop: boolean;
  start(t?: number, offset?: number): void;
  stop?(t?: number): void;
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
  onstatechange?: (() => void) | null;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close?(): Promise<void> | void;
}

export type CtxFactory = () => CtxLike | null;
export type FormBeat = 'start' | 'rise' | 'return';
export type SoijakEffect = 'pencil' | 'fold' | 'clip' | 'mailbox';

interface GreetingVoice {
  osc: OscLike;
  gain: GainLike;
  until: number;
}

interface SeungbongVoice {
  src: SrcLike;
  gain: GainLike;
  kind: 'sea' | 'air' | 'recipe' | 'note';
  until: number;
  response: boolean;
}
const SB_MAX_VOICES = 8;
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

export type MungapClip = 'festival' | 'wind' | 'soil';

export class GameAudio {
  private mungapClip: HTMLAudioElement | null = null;
  private mungapClipEpoch = 0;
  private mungapClipUrl: string | null = null;
  private onStateChange?: () => void;
  private ctx: CtxLike | null = null;
  private master: GainLike | null = null;
  private waveG: GainLike | null = null;
  private sbVoices = new Set<SeungbongVoice>();
  private sbNoteCache = new Map<string, BufLike>();
  private sbRecipeVoice: SeungbongVoice | null = null;
  private sbAmbience: { sea: SeungbongVoice; air: SeungbongVoice } | null = null;
  private sbGain = 0;
  private requestedWave = 0;
  private sbScoreBase: number | null = null;
  private sbDucked = false;
  private sbAmbientWeather: Weather = 'clear';
  private seaBuf: BufLike | null = null;
  private speedG: GainLike | null = null;
  private speedTarget = 0;
  private speedTried = false;
  private greetingVoices = new Set<GreetingVoice>();
  private musicalOwner: 'greeting' | 'deokjeok' | 'archipelago' | null = null;
  private returnWaves=new Set<{src:SrcLike;gain:GainLike;filter:NodeLike;until:number}>();
  private soijakVoices = new Set<GreetingVoice>();
  private pencilTimes: number[] = [];
  private beatOscs: { osc: OscLike; gain: GainLike; until: number }[] = [];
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
      if (this.on && !this.hidden && this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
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
      c.onstatechange = () => {
        if (this.ctx === c && this.on && !this.hidden && c.state !== 'running') this.onStateChange?.();
      };
      if (this.hidden) void c.suspend().catch(() => undefined);
      else if (this.on && c.state !== 'running') void c.resume().catch(() => undefined);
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
      this.cancelGreeting();
      this.cancelSoijak();
      this.cancelSeungbong();
    }
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues?.(now);
      this.master.gain.setTargetAtTime(this.masterTarget, now, 0.03);
      if (v && !this.hidden && this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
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
    if (!c || !m || !this.on || this.hidden || c.state !== 'running') return;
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
        o.onended = () => {
          try { o.disconnect?.(); g.disconnect?.(); } catch { /* 이미 끊긴 연결 */ }
        };
        o.start(st);
        o.stop(st + d + 0.05);
        if (form) this.beatOscs.push({ osc: o, gain: g, until: st + d + 0.05 });
      }
    } catch {
      /* 소리가 안 나도 놀이는 계속 */
    }
  }

  /** Five wood bars sustain a little longer than the short strike itself.
   * The response uses softly sustained harmonics an octave lower.
   * Only this channel is cancelled when the scene leaves or a new preview starts.
   */
  private greetingVoice(freq: number, start: number, duration: number, timbre: GreetingTimbre): void {
    const c = this.ctx!, m = this.master!;
    const wood = timbre === 'wood';
    const attack = wood ? 0.004 : 0.024;
    const parts = wood ? [
      { ratio: 1, gain: .12, decay: 1, type: 'sine' },
      { ratio: 2.76, gain: .032, decay: .41, type: 'sine' },
      { ratio: 3.99, gain: .012, decay: .22, type: 'sine' },
    ] : [
      { ratio: 1, gain: .085, decay: 1, type: 'triangle' },
      { ratio: 2, gain: .018, decay: 1, type: 'sine' },
      { ratio: 3.006, gain: .009, decay: 1, type: 'sine' },
    ];
    for (const part of parts) {
      if (part.ratio * freq >= c.sampleRate / 2) continue;
      const osc = c.createOscillator(), gain = c.createGain();
      const dur = Math.max(.015, duration * part.decay);
      const until = start + dur + .025;
      const voice = { osc, gain, until };
      // Add before creating connections, so a partial WebAudio failure is
      // still cleaned up by the outer catch block.
      this.greetingVoices.add(voice);
      osc.type = part.type;
      osc.frequency.value = freq * part.ratio;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(part.gain, start + Math.min(attack, dur * .3));
      if (!wood) gain.gain.linearRampToValueAtTime(part.gain * .74, start + dur * .72);
      gain.gain.exponentialRampToValueAtTime(.0001, start + dur);
      osc.connect(gain);
      gain.connect(m);
      osc.onended = () => this.releaseGreetingVoice(voice);
      osc.start(start);
      osc.stop(until);
    }
  }

  private releaseGreetingVoice(voice: GreetingVoice): void {
    this.greetingVoices.delete(voice);
    if (!this.greetingVoices.size && !this.returnWaves.size) this.musicalOwner = null;
    try { voice.osc.onended = null; voice.osc.disconnect?.(); } catch { /* already disconnected */ }
    try { voice.gain.disconnect?.(); } catch { /* already disconnected */ }
  }

  /** Cancel nodes even if their scheduled start time is still in the future. */
  cancelGreeting(): void {
    this.cancelMungapClip();
    if(this.musicalOwner==='archipelago'){this.cancelArchipelagoReturn();return;}
    this.musicalOwner = null;
    const now = this.ctx?.currentTime ?? 0;
    for (const voice of this.greetingVoices) {
      try {
        voice.gain.gain.cancelScheduledValues?.(now);
        voice.gain.gain.setValueAtTime(0, now);
        voice.osc.stop(now);
      } catch { /* a node may already have ended */ }
      this.releaseGreetingVoice(voice);
    }
  }

  onInterrupted(fn: () => void): void {
    this.onStateChange = fn;
  }

  /** Original recorded assets; playback is optional and never starts on its own. */
  async playMungapClip(kind: MungapClip): Promise<boolean> {
    if (!this.on || this.hidden || typeof Audio === 'undefined') return false;
    this.cancelMungapClip();
    this.cancelGreeting();
    const epoch = ++this.mungapClipEpoch;
    let clip: HTMLAudioElement | null = null;
    try {
      const rawUrl = import.meta.env.BASE_URL + 'audio/mungap/' + kind + '.mp3';
      let url = rawUrl;
      if (import.meta.env.MODE === 'offline') {
        const res = await fetch(rawUrl);
        if (!res.ok) throw new Error('Missing mungap clip');
        const blob = await res.blob();
        if (epoch !== this.mungapClipEpoch || !this.on || this.hidden) return false;
        this.mungapClipUrl = URL.createObjectURL(blob);
        url = this.mungapClipUrl;
      }
      clip = new Audio(url);
      clip.volume = MASTER_GAIN * (kind === 'festival' ? .8 : .65);
      this.mungapClip = clip;
      clip.onended = () => { if (this.mungapClip === clip) this.cancelMungapClip(); };
      await clip.play();
      return epoch === this.mungapClipEpoch && this.mungapClip === clip;
    } catch {
      if (epoch === this.mungapClipEpoch) this.cancelMungapClip();
      return false;
    }
  }
  cancelMungapClip(): void {
    this.mungapClipEpoch++;
    const clip = this.mungapClip;
    this.mungapClip = null;
    if (clip) {
      clip.onended = null;
      try { clip.pause(); clip.removeAttribute('src'); clip.load(); } catch { /* already stopped */ }
    }
    if (this.mungapClipUrl) {
      URL.revokeObjectURL(this.mungapClipUrl);
      this.mungapClipUrl = null;
    }
  }

  /** No sound is scheduled if the browser is muted, hidden or still locked.
   * The exact same event array is also used for visual playback.
   */
  playGreeting(events: readonly GreetingEvent[], timbre: GreetingTimbre, leadMs: number = GREETING.leadMs): boolean {
    this.cancelGreeting();
    const c = this.ctx;
    if (!this.on || this.hidden || !c || !this.master || c.state !== 'running' ||
        !events.length || events.length > GREETING.maxNotes || !Number.isFinite(leadMs) ||
        leadMs < 0 || leadMs > 1000) return false;
    // The pure timeline is the authority. Reject malformed calls rather than
    // scheduling far-future or non-finite audio events.
    let previous = 0;
    for (let i = 0; i < events.length; i++) {
      const n = events[i];
      const gap = n.startMs - previous;
      if (!isNoteKey(n.key) || !Number.isFinite(n.startMs) ||
          (i === 0 ? n.startMs !== 0 : gap < GREETING.minGapMs || gap > GREETING.maxGapMs) ||
          !Number.isFinite(n.freq) || n.freq < 200 || n.freq > 1800 ||
          !Number.isFinite(n.durationMs) || n.durationMs <= 0 || n.durationMs > GREETING.tailMs) return false;
      previous = n.startMs;
    }
    try {
      this.musicalOwner = 'greeting';
      this.cancelSoijak();
      const base = c.currentTime + leadMs / 1000;
      for (const n of events) this.greetingVoice(n.freq, base + n.startMs / 1000, n.durationMs / 1000, timbre);
      return true;
    } catch {
      this.cancelGreeting();
      return false;
    }
  }

  /** Original 12-second D10 performance: single musical owner on the existing master.
   * Visual timeline is independent, so a failed or muted audio context never blocks play.
   */
  playDeokjeokConcert(motif: ConcertMotif = 'default'): boolean {
    this.cancelGreeting();
    const c = this.ctx;
    if (!isConcertMotif(motif) || !this.on || this.hidden || !c || !this.master || c.state !== 'running') return false;
    try {
      this.cancelSoijak();
      this.musicalOwner = 'deokjeok';
      const base = c.currentTime;
      for (const event of concertEvents(motif)) {
        this.greetingVoice(event.freq, base + event.startMs / 1000, event.durationMs / 1000, 'wood');
      }
      return true;
    } catch {
      this.cancelGreeting();
      return false;
    }
  }

  cancelDeokjeokConcert(): void {
    if (this.musicalOwner === 'deokjeok') this.cancelGreeting();
  }

  /** Four-bar return song uses the same unlocked context/master and musical owner.
   * The visual panel starts from the returned AudioContext time. */
  playArchipelagoReturn(mask:number):number|null {
    const events=returnEvents(mask);
    this.cancelGreeting();
    this.cancelSoijak();
    const c=this.ctx;
    if(!events.length||!c||!this.master||!this.on||this.hidden||c.state!=='running')return null;
    const base=c.currentTime;
    try {
      this.musicalOwner='archipelago';
      for(const event of events){
        const st=base+event.startMs/1000,duration=event.durationMs/1000;
        if(event.timbre==='wave')this.archipelagoWave(st,duration);
        else this.archipelagoVoice(event.timbre,event.freq,st,duration);
      }
      return base;
    }catch{this.cancelArchipelagoReturn();return null;}
  }
  get archipelagoAudioTime():number|null {return this.ctx?.state==='running'&&this.musicalOwner==='archipelago'?this.ctx.currentTime:null;}
  private archipelagoVoice(timbre:Exclude<ReturnTimbre,'wave'>,freq:number,start:number,duration:number):void{
    const c=this.ctx!,m=this.master!;
    const colors={
      wood:[[1,.12,1,'sine'],[2.76,.027,.41,'sine']],
      flute:[[1,.075,1,'sine'],[2,.01,1,'sine']],
      strings:[[1,.063,1,'triangle'],[2,.012,1,'sine']],
      ceramic:[[1,.085,1,'sine'],[3.01,.022,.39,'sine']]
    } as const;
    const attack=timbre==='strings'?.07:timbre==='flute'?.034:.006;
    for(const [ratio,amplitude,decay,type] of colors[timbre]){
      const osc=c.createOscillator(),gain=c.createGain(),dur=duration*decay,until=start+dur;
      const voice={osc,gain,until};this.greetingVoices.add(voice);
      osc.type=type;osc.frequency.value=freq*ratio;
      gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(amplitude,start+attack);
      if(timbre==='flute'||timbre==='strings')gain.gain.linearRampToValueAtTime(amplitude*.72,start+dur*.72);
      gain.gain.exponentialRampToValueAtTime(.0001,until);
      osc.connect(gain);gain.connect(m);
      osc.onended=()=>this.releaseGreetingVoice(voice);
      osc.start(start);osc.stop(until);
    }
  }
  private archipelagoWave(start:number,duration:number):void {
    const c=this.ctx!,m=this.master!;
    const src=c.createBufferSource(),gain=c.createGain(),filter=c.createBiquadFilter();
    const until=start+duration,voice={src,gain,filter,until};
    this.returnWaves.add(voice);
    const length=Math.ceil(c.sampleRate*duration);
    const buf=c.createBuffer(1,length,c.sampleRate);buf.getChannelData(0).set(seaNoise(length));
    src.buffer=buf;src.loop=false;filter.type='lowpass';filter.frequency.value=360;
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(.11,start+Math.min(.35,duration/3));
    gain.gain.linearRampToValueAtTime(.04,start+duration*.73);
    gain.gain.linearRampToValueAtTime(0,until);
    src.connect(filter);filter.connect(gain);gain.connect(m);
    src.onended=()=>this.releaseArchipelagoWave(voice);
    src.start(start);src.stop?.(until);
  }
  private releaseArchipelagoWave(voice:{src:SrcLike;gain:GainLike;filter:NodeLike;until:number}):void {
    const owned=this.returnWaves.delete(voice);
    if(owned&&!this.greetingVoices.size&&!this.returnWaves.size&&this.musicalOwner==='archipelago')this.musicalOwner=null;
    try{voice.src.onended=null;voice.src.disconnect?.();}catch{/* ended */}
    try{voice.gain.disconnect?.();voice.filter.disconnect?.();}catch{/* ended */}
  }
  cancelArchipelagoReturn():void {
    if(this.musicalOwner!=='archipelago')return;
    this.musicalOwner=null;
    const now=this.ctx?.currentTime??0,end=now+.025;
    for(const voice of this.greetingVoices){
      this.greetingVoices.delete(voice);
      try{
        voice.gain.gain.cancelScheduledValues?.(now);
        voice.gain.gain.setTargetAtTime(0,now,.004);
        voice.gain.gain.setValueAtTime(0,end);
        voice.osc.onended=()=>{try{voice.osc.disconnect?.();voice.gain.disconnect?.();}catch{/* ended */}};
        voice.osc.stop(Math.min(end,voice.until));
      }catch{this.releaseGreetingVoice(voice);}
    }
    for(const voice of this.returnWaves){
      this.returnWaves.delete(voice);
      try{
        voice.gain.gain.cancelScheduledValues?.(now);
        voice.gain.gain.setTargetAtTime(0,now,.004);
        voice.gain.gain.setValueAtTime(0,end);
        if(voice.src.stop)voice.src.stop(Math.min(end,voice.until));
        else this.releaseArchipelagoWave(voice);
      }catch{this.releaseArchipelagoWave(voice);}
    }
  }

  /** A deliberate D5 stamp press is a short wooden impact; no timer is created. */
  tapDeokjeokStamp(): boolean {
    const c = this.ctx;
    if (!this.on || this.hidden || !c || !this.master || c.state !== 'running') return false;
    try {
      this.cancelGreeting();
      this.musicalOwner = 'greeting';
      this.greetingVoice(240, c.currentTime, 0.18, 'wood');
      return true;
    } catch {
      this.cancelGreeting();
      return false;
    }
  }

  /** A direct hit starts immediately on the same Web Audio context.
   * The panel cancels an active preview before recording a new hit.
   */
  tapGreeting(key: number): boolean {
    const c = this.ctx;
    if (!isNoteKey(key) || !c || !this.master || !this.on || this.hidden || c.state !== 'running') return false;
    try {
      this.cancelDeokjeokConcert();
      this.cancelArchipelagoReturn();
      this.cancelSoijak();
      for (const voice of this.greetingVoices) if (voice.until <= c.currentTime) this.releaseGreetingVoice(voice);
      // Bound the number of nodes if direct input comes from a rapid pointer sequence.
      while (this.greetingVoices.size >= 15) {
        const oldest = this.greetingVoices.values().next().value;
        if (!oldest) break;
        try { oldest.osc.stop(c.currentTime); } catch { /* ended */ }
        this.releaseGreetingVoice(oldest);
      }
      this.musicalOwner = 'greeting';
      const n = greetingEvents({ keys: [key], gapsMs: [0] }, 'wood')[0];
      this.greetingVoice(n.freq, c.currentTime, n.durationMs / 1000, 'wood');
      return true;
    } catch {
      this.cancelGreeting();
      return false;
    }
  }

  private releaseSoijakVoice(voice: GreetingVoice): void {
    this.soijakVoices.delete(voice);
    try { voice.osc.onended = null; voice.osc.disconnect?.(); } catch { /* already disconnected */ }
    try { voice.gain.disconnect?.(); } catch { /* already disconnected */ }
  }

  /** The island's independent channel includes all future phrase/effect nodes. */
  cancelSoijak(): void {
    const now = this.ctx?.currentTime ?? 0;
    for (const voice of this.soijakVoices) {
      try {
        voice.gain.gain.cancelScheduledValues?.(now);
        voice.gain.gain.setValueAtTime(0, now);
        voice.osc.stop(now);
      } catch { /* already ended */ }
      this.releaseSoijakVoice(voice);
    }
  }

  private soijakVoice(freq: number, start: number, duration: number, amplitude: number,
      type: 'sine' | 'triangle', attack: number, sustained = false): void {
    const c = this.ctx!, m = this.master!;
    if (freq >= c.sampleRate / 2) return;
    const osc = c.createOscillator(), gain = c.createGain();
    const until = start + duration;
    const voice = { osc, gain, until };
    this.soijakVoices.add(voice);
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(amplitude, start + Math.min(attack, duration * .3));
    if (sustained) gain.gain.linearRampToValueAtTime(amplitude * .82, start + duration * .76);
    gain.gain.exponentialRampToValueAtTime(.0001, until);
    osc.connect(gain);
    gain.connect(m);
    osc.onended = () => this.releaseSoijakVoice(voice);
    osc.start(start);
    osc.stop(until);
  }

  /** New phrase uses the same master, but never the Daeijak five-note scheduler. */
  playSoijakPhrase(kind: 'reply' | 'background'): boolean {
    this.cancelSoijak();
    const c = this.ctx;
    if (!this.on || this.hidden || !c || !this.master || c.state !== 'running') return false;
    // A background attempt must not interrupt an existing Daeijak greeting.
    for (const voice of this.greetingVoices) if (voice.until <= c.currentTime) this.releaseGreetingVoice(voice);
    if (kind === 'background' && (this.greetingVoices.size||this.returnWaves.size)) return false;
    this.cancelGreeting();
    try {
      const background = kind === 'background';
      const scale = background ? .38 : 1;
      const phrase = background ? SOIJAK_PHRASE.slice(0, 2) : SOIJAK_PHRASE;
      for (const note of phrase) {
        const st = c.currentTime + note.start;
        if (note.timbre === 'piano') {
          this.soijakVoice(note.freq, st, note.duration, .09 * scale, 'triangle', .007);
          this.soijakVoice(note.freq * 2, st, note.duration * .65, .027 * scale, 'sine', .005);
          this.soijakVoice(note.freq * 3.01, st, note.duration * .33, .012 * scale, 'sine', .003);
        } else {
          this.soijakVoice(note.freq, st, note.duration, .085 * scale, 'sine', .06, true);
          this.soijakVoice(note.freq * 2, st, note.duration, .016 * scale, 'sine', .06, true);
        }
      }
      return true;
    } catch { this.cancelSoijak(); return false; }
  }

  /** Short local craft sounds; pointer-heavy pencil events are limited to four
   * starts in any real second and all voices have an absolute node bound. */
  playSoijakEffect(kind: SoijakEffect): boolean {
    if(this.musicalOwner==='archipelago')return false;
    const c = this.ctx;
    if (!this.on || this.hidden || !c || !this.master || c.state !== 'running') return false;
    const now = c.currentTime;
    for (const voice of this.soijakVoices) if (voice.until <= now) this.releaseSoijakVoice(voice);
    if (this.soijakVoices.size >= 24) return false;
    if (kind === 'pencil') {
      this.pencilTimes = this.pencilTimes.filter(t => now - t < 1);
      if (this.pencilTimes.length >= 4) return false;
      this.pencilTimes.push(now);
    }
    try {
      const sounds = {
        pencil: [1900, .09, .014, 'triangle', .004],
        fold: [240, .22, .042, 'triangle', .022],
        clip: [1120, .08, .033, 'triangle', .004],
        mailbox: [310, .2, .06, 'sine', .008],
      } as const;
      const [freq, duration, vol, type, attack] = sounds[kind];
      this.soijakVoice(freq, now, duration, vol, type, attack);
      return true;
    } catch { this.cancelSoijak(); return false; }
  }

  /** 찰칵 */
  shutter(): void {
    this.cancelDeokjeokConcert();
    const c = this.ctx;
    const m = this.master;
    if (!c || !m || !this.on || this.hidden || c.state !== 'running') return;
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
      n.onended = () => {
        try { n.disconnect?.(); g.disconnect?.(); } catch { /* 이미 끊긴 연결 */ }
      };
      n.start();
    } catch {
      /* 소리가 안 나도 놀이는 계속 */
    }
  }

  /** 파도 소리 크기(0~1). 물가 가까이일수록 크게. 승봉도와 바닥음을 함께 틀지 않는다. */
  setWave(level: number): void {
    this.requestedWave = Number.isFinite(level) ? Math.max(0, level) : 0;
    if (!this.ctx || !this.waveG) return;
    try { this.waveG.gain.setTargetAtTime(this.requestedWave * (1 - this.sbGain), this.ctx.currentTime, 0.4); } catch { /* 소리가 안 나도 놀이는 계속 */ }
  }

  private sbAvailable(): boolean {
    return !!this.ctx && !!this.master && this.ctx.state === 'running' && this.on && !this.hidden;
  }
  private sbSampleRate(): number {
    return Math.min(96000, Math.max(8000, Math.round(this.ctx!.sampleRate)));
  }
  private sbBuffer(samples: Float32Array, rate = this.sbSampleRate()): BufLike {
    const c = this.ctx!;
    const buffer = c.createBuffer(1, samples.length, rate);
    buffer.getChannelData(0).set(samples);
    return buffer;
  }
  private releaseSb(v: SeungbongVoice, stop: boolean): void {
    if (!this.sbVoices.has(v)) return;
    this.sbVoices.delete(v);
    const now = this.ctx?.currentTime ?? 0;
    try { v.src.onended = null; } catch { /* unavailable on older nodes */ }
    if (stop) {
      try {
        v.gain.gain.cancelScheduledValues?.(now);
        v.gain.gain.setValueAtTime(0, now);
        v.src.stop?.(now);
      } catch { /* already ended; still disconnect below */ }
    }
    try { v.src.disconnect?.(); } catch { /* already detached */ }
    try { v.gain.disconnect?.(); } catch { /* already detached */ }
    if (v === this.sbRecipeVoice) {
      this.sbRecipeVoice = null;
      if (!this.sbAmbience) this.suppressWave(0);
    }
  }
  private suppressWave(share: number): void {
    this.sbGain = Math.min(1, Math.max(0, share));
    this.setWave(this.requestedWave);
  }
  private pruneSb(): void {
    if (!this.ctx) return;
    for (const v of this.sbVoices) if (v.until <= this.ctx.currentTime) this.releaseSb(v, false);
  }
  private sbVoice(buffer: BufLike, kind: SeungbongVoice['kind'], loop: boolean,
    vol: number, start: number, length: number, response = false, offset = 0): SeungbongVoice {
    const c = this.ctx!;
    this.pruneSb();
    if (this.sbVoices.size >= SB_MAX_VOICES) {
      // Keep the natural sound and scheduled response. Prefer retiring an old instrumental tail.
      const oldest = [...this.sbVoices].find(v => v.kind === 'note' && !v.response);
      if (oldest) this.releaseSb(oldest, true);
    }
    if (this.sbVoices.size >= SB_MAX_VOICES) throw new Error('Seungbong voice budget');
    const src = c.createBufferSource(), gain = c.createGain();
    const voice: SeungbongVoice = {src,gain,kind,response,until: loop ? Infinity : start + length - offset};
    this.sbVoices.add(voice);
    try {
      src.buffer = buffer; src.loop = loop; gain.gain.value = vol;
      src.connect(gain); gain.connect(this.master!);
      src.onended = () => this.releaseSb(voice, false);
      src.start(start, offset);
      return voice;
    } catch (e) { this.releaseSb(voice, true); throw e; }
  }
  private stopSbAmbience(): void {
    if (!this.sbAmbience) return;
    const {sea,air}=this.sbAmbience;
    this.sbAmbience = null;
    this.releaseSb(sea, true); this.releaseSb(air, true);
  }

  /** Live directional sea/air mix. Proximity is 0..1, fading in from the 12m edge. */
  setSeungbongAmbience(seaPct: number, proximity: number, weather: Weather = 'clear'): boolean {
    if (this.sbRecipeVoice) return true; // one owner of the nature layer
    if (!this.sbAvailable() || !Number.isFinite(proximity) || proximity <= 0) {
      this.stopSbAmbience(); this.suppressWave(0);
      return false;
    }
    const c = this.ctx!;
    try {
      if (this.sbAmbience && this.sbAmbientWeather !== weather) this.stopSbAmbience();
      if (!this.sbAmbience) {
        const rate = this.sbSampleRate();
        const ambient = renderAmbience(rate, weather);
        const sea = this.sbVoice(this.sbBuffer(ambient.sea, rate), 'sea', true, 0, c.currentTime, 10);
        try {
          const air = this.sbVoice(this.sbBuffer(ambient.air, rate), 'air', true, 0, c.currentTime, 10);
          this.sbAmbience = { sea, air };
        } catch (e) {
          this.releaseSb(sea,true); throw e;
        }
        this.sbAmbientWeather = weather;
      }
      const p = Math.min(1, Math.max(0, proximity));
      const {seaGain,airGain}=mixGains(seaPct);
      const mix = p * .50 * (this.sbDucked ? Math.SQRT1_2 : 1);
      const {sea,air}=this.sbAmbience;
      sea.gain.gain.setTargetAtTime(mix*seaGain,c.currentTime,.18);
      air.gain.gain.setTargetAtTime(mix*airGain,c.currentTime,.18);
      this.suppressWave(p);
      return true;
    } catch {
      this.cancelSeungbong();
      return false;
    }
  }

  /** Explicit preview/radio or returned sound. No synthesis when locked/muted.
   * Replaying with a positive offset resumes only unelapsed material. */
  playSeungbongRecipe(recipe: SoundRecipe, loop = false, offset = 0): boolean {
    this.cancelSeungbong();
    if (!this.sbAvailable() || !isSoundRecipe(recipe) || !Number.isFinite(offset) || offset < 0 || offset >= 10) return false;
    const c=this.ctx!;
    try {
      const rate = this.sbSampleRate();
      const buffer=this.sbBuffer(renderRecipe(recipe,rate),rate);
      this.sbRecipeVoice=this.sbVoice(buffer,'recipe',loop,1,c.currentTime,10,false,offset);
      this.suppressWave(1);
      return true;
    } catch { this.cancelSeungbong(); return false; }
  }

  /** The nature layer is only ducked by 3dB while instruments are present. */
  setSeungbongDucking(ducked: boolean): void {
    if (this.sbDucked === ducked) return;
    this.sbDucked = ducked;
    if (this.sbRecipeVoice && this.ctx) {
      try { this.sbRecipeVoice.gain.gain.setTargetAtTime(ducked ? Math.SQRT1_2 : 1,this.ctx.currentTime,ducked ? .04 : .35); }
      catch { /* output still follows master settings */ }
    }
  }
  /** Score notes are scheduled on the existing context, from an anchored base.
   * One premixed voice per note; no far-future bell reservation. */
  playSeungbongNotes(notes: readonly ScoreNote[]): boolean {
    if (!this.sbAvailable() || !notes.length || notes.length > 8) return false;
    const c=this.ctx!;
    for (const note of notes) {
      if (!Number.isFinite(note.delay) || note.delay<0 || note.delay>(note.response ? .051 : .101) ||
          !Number.isFinite(note.gain) || note.gain<0 || note.gain>.20 ||
          !Number.isFinite(note.time) || note.time<0 || note.time>10 ||
          !Number.isInteger(note.midi) || note.midi<48 || note.midi>84 ||
          !['marimba','handbell','pluck'].includes(note.instrument)) return false;
    }
    try {
      this.pruneSb();
      const noNotes = ![...this.sbVoices].some(x => x.kind === 'note');
      if (this.sbScoreBase === null || c.currentTime - this.sbScoreBase > 15 || (noNotes && notes[0].time === 0)) {
        this.sbScoreBase = c.currentTime + notes[0].delay - notes[0].time;
      }
      const rate = this.sbSampleRate();
      for (const n of notes) {
        const key=n.instrument+':'+n.midi;
        let buffer=this.sbNoteCache.get(key);
        const length=n.instrument==='handbell'?2:n.instrument==='marimba'?1.04:.66;
        if (!buffer) {
          buffer=this.sbBuffer(renderNote(n.midi,n.instrument,rate),rate);
          if (this.sbNoteCache.size>=12) this.sbNoteCache.delete(this.sbNoteCache.keys().next().value!);
          this.sbNoteCache.set(key,buffer);
        }
        const at=this.sbScoreBase+n.time;
        // If the audio clock was suspended or drifted, only future events survive.
        if (at<c.currentTime-.08) continue;
        this.sbVoice(buffer,'note',false,n.gain,Math.max(c.currentTime,at),length,n.response);
      }
      return true;
    } catch { this.cancelSeungbong(); return false; }
  }

  cancelSeungbongBell(): void {
    for (const v of this.sbVoices) if (v.response) this.releaseSb(v,true);
  }
  get seungbongVoiceCount(): number {
    this.pruneSb();
    return this.sbVoices.size;
  }
  /** Idempotent cancellation, also for hidden tabs and locked/muted scenes. */
  cancelSeungbong(): void {
    this.sbAmbience=null; this.sbRecipeVoice=null;
    for (const v of this.sbVoices) this.releaseSb(v,true);
    this.sbNoteCache.clear(); this.sbScoreBase=null; this.sbDucked=false;
    this.suppressWave(0);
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
      for (const { osc, gain, until } of this.beatOscs) {
        try {
          gain.gain.cancelScheduledValues?.(now);
          gain.gain.setValueAtTime(0, now);
        } catch { /* 이미 끊긴 연결 */ }
        if (until > now) {
          try { osc.stop(now); } catch { /* 이미 멈춘 음 */ }
        }
        try { osc.disconnect?.(); gain.disconnect?.(); } catch { /* 이미 끊긴 연결 */ }
      }
    }
    this.beatOscs = [];
  }

  /** 화면이 가려지면 소리를 멈추고, 돌아오면 켠다 */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) this.cancelMungapClip();
    const c = this.ctx;
    if (!c) return;
    if (hidden) {
      this.silenceSpeedboat();
      this.stopFormBeats();
      this.cancelGreeting();
      this.cancelSoijak();
      this.cancelSeungbong();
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
