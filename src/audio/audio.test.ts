import { describe, expect, it, vi } from 'vitest';
import { GameAudio, onFirstGesture, type CtxLike, type GainLike, type OscLike, type SrcLike } from './audio';
import { greetingEvents } from '../ijak/greeting';
import { MASTER_GAIN, seaNoise, shoreDistance, shutterNoise, toneNotes, waveGain } from './synth';

function param(v = 0) {
  const calls: string[] = [];
  let val = v;
  return {
    get value() {
      return val;
    },
    set value(x: number) {
      val = x;
      calls.push(`setval ${x}`);
    },
    calls,
    setValueAtTime: (x: number) => calls.push(`set ${x}`),
    linearRampToValueAtTime: (x: number) => calls.push(`lin ${x}`),
    exponentialRampToValueAtTime: (x: number) => calls.push(`exp ${x}`),
    setTargetAtTime: (x: number) => {
      calls.push(`target ${x}`);
    },
    cancelScheduledValues: (t: number) => {
      calls.push(`cancel ${t}`);
    },
  };
}

function fakeCtx(state = 'running') {
  const log = {
    oscs: [] as { freq: number; type: string; start?: number; stops: (number | undefined)[] }[],
    gains: [] as (GainLike & { gain: ReturnType<typeof param> })[], sources: 0,
    sourceNodes: [] as SrcLike[], sourceStarts: [] as (number|undefined)[], sourceStops: [] as (number|undefined)[], filters: [] as { type: string; frequency: { value: number } }[],
    resumed: 0, suspended: 0, closed: 0,
  };
  const ctx: CtxLike & { _state: string } = {
    _state: state,
    currentTime: 1,
    sampleRate: 8000,
    get state() {
      return this._state;
    },
    destination: {},
    createGain: () => {
      const g = { gain: param(1), connect: () => undefined };
      log.gains.push(g);
      return g;
    },
    createOscillator: () => {
      const rec = { freq: 0, type: '', start: undefined as number | undefined, stops: [] as (number | undefined)[] };
      log.oscs.push(rec);
      const o: OscLike = {
        set type(t: string) {
          rec.type = t;
        },
        get type() {
          return rec.type;
        },
        frequency: {
          set value(f: number) {
            rec.freq = f;
          },
          get value() {
            return rec.freq;
          },
        },
        connect: () => undefined,
        start: (t?: number) => {
          rec.start = t;
        },
        stop: (t?: number) => { rec.stops.push(t); },
      };
      return o;
    },
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => {
      log.sources++;
      const source = { buffer: null, loop: false, connect: () => undefined, start: (t?:number) => {log.sourceStarts.push(t);}, stop: (t?:number) => {log.sourceStops.push(t);} };
      log.sourceNodes.push(source);
      return source;
    },
    createBiquadFilter: () => {
      const filter = { type: '', frequency: { value: 0 }, connect: () => undefined };
      log.filters.push(filter);
      return filter;
    },
    resume: () => {
      log.resumed++;
      ctx._state = 'running';
      return Promise.resolve();
    },
    suspend: () => {
      log.suspended++;
      ctx._state = 'suspended';
      return Promise.resolve();
    },
    close: () => {
      log.closed++;
      return Promise.resolve();
    },
  };
  return { ctx, log };
}

describe('소리 계산', () => {
  it('파도 소리: 물가에서 크고 깊은 바다에서 작고, 시작 화면에서는 0.4배', () => {
    const shore = waveGain(0, true);
    const deep = waveGain(10, true);
    expect(shore).toBeCloseTo(0.62, 5);
    expect(deep).toBeCloseTo(0.12, 5);
    expect(waveGain(2, true)).toBeGreaterThan(deep);
    expect(waveGain(2, true)).toBeLessThan(shore);
    expect(waveGain(0, false)).toBeCloseTo(shore * 0.4, 5);
    expect(waveGain(-5, true)).toBeCloseTo(shore, 5); // 음수(잘못된 값)도 가장 큰 값으로
  });

  it('물가 거리: 둘레에서 가장 얕은(깊이 0에 가까운) 곳', () => {
    // 동쪽(+x)으로 갈수록 얕아지는 바닥: 깊이 = 5 − x/10
    const d = (x: number) => 5 - x / 10;
    const v = shoreDistance(d, 0, 0, 25, 10);
    expect(v).toBeCloseTo(Math.abs(5 - 25 / 10), 1); // a=0: x=+25 → 2.5
    expect(shoreDistance(() => 7, 0, 0)).toBe(7);
    expect(shoreDistance(() => -3, 0, 0)).toBe(3);
  });

  it('알림음: 음마다 0.1초씩 늦게, 길이와 크기는 그대로', () => {
    const n = toneNotes([523, 659, 784], 0.22, 0.2);
    expect(n.map((x) => x.freq)).toEqual([523, 659, 784]);
    expect(n.map((x) => +x.start.toFixed(2))).toEqual([0, 0.1, 0.2]);
    expect(n.every((x) => x.dur === 0.22 && x.vol === 0.2)).toBe(true);
    expect(toneNotes([])).toEqual([]);
  });

  it('잡음: 길이가 맞고 값이 −1~1 안, 찰칵은 끝으로 갈수록 작아진다', () => {
    let s = 1;
    const rng = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    const sea = seaNoise(2000, rng);
    expect(sea.length).toBe(2000);
    expect(Math.max(...sea.map(Math.abs))).toBeLessThanOrEqual(1);
    expect(Math.max(...sea.map(Math.abs))).toBeGreaterThan(0.01);
    const sh = shutterNoise(1000, rng);
    const head = sh.slice(0, 200).reduce((a, b) => a + Math.abs(b), 0);
    const tail = sh.slice(800).reduce((a, b) => a + Math.abs(b), 0);
    expect(head).toBeGreaterThan(tail);
  });
});

describe('게임 소리', () => {
  it('첫 누름(unlock) 전에는 소리가 없고, 부르면 준비된다', () => {
    const { ctx } = fakeCtx();
    const a = new GameAudio(true, () => ctx);
    expect(a.ready).toBe(false);
    a.tone([440]); // 조용히 넘어간다
    a.shutter();
    a.setWave(0.5);
    a.unlock();
    expect(a.ready).toBe(true);
    expect(a.masterGain).toBe(MASTER_GAIN);
  });

  it('알림음은 음 개수만큼 소리를 만들고 종류를 지킨다', () => {
    const { ctx, log } = fakeCtx();
    const a = new GameAudio(true, () => ctx);
    a.unlock();
    a.tone([880, 880], 0.12, 'square');
    expect(log.oscs.map((o) => [o.freq, o.type])).toEqual([
      [880, 'square'],
      [880, 'square'],
    ]);
    expect(log.oscs[1].start! - log.oscs[0].start!).toBeCloseTo(0.1, 5);
  });

  it('소리를 끄면 전체 크기가 0이 되고 알림음·찰칵이 나지 않는다. 다시 켜면 돌아온다', () => {
    const { ctx, log } = fakeCtx();
    const a = new GameAudio(true, () => ctx);
    a.unlock();
    a.setEnabled(false);
    expect(a.enabled).toBe(false);
    expect(a.masterGain).toBe(0);
    const before = log.oscs.length;
    const srcBefore = log.sources;
    a.tone([440]);
    a.shutter();
    expect(log.oscs.length).toBe(before);
    expect(log.sources).toBe(srcBefore);
    a.setEnabled(true);
    expect(a.masterGain).toBe(MASTER_GAIN);
    a.tone([440]);
    expect(log.oscs.length).toBe(before + 1);
    a.shutter();
    expect(log.sources).toBe(srcBefore + 1);
  });

  it('꺼진 채로 시작하면 전체 크기 0으로 준비된다', () => {
    const { ctx } = fakeCtx();
    const a = new GameAudio(false, () => ctx);
    a.unlock();
    expect(a.ready).toBe(true);
    expect(a.masterGain).toBe(0);
  });

  it('소리를 켤 수 없는 기기에서는 모든 호출이 조용히 넘어간다', () => {
    const a = new GameAudio(true, () => null);
    a.unlock();
    a.unlock();
    expect(a.ready).toBe(false);
    expect(() => {
      a.tone([440]);
      a.shutter();
      a.setWave(1);
      a.setEnabled(false);
      a.setHidden(true);
    }).not.toThrow();
    const b = new GameAudio(true, () => {
      throw new Error('boom');
    });
    expect(() => b.unlock()).not.toThrow();
  });

  it('멈춰 있던 소리(suspended)는 켜는 순간 다시 이어진다', () => {
    const { ctx, log } = fakeCtx('suspended');
    const a = new GameAudio(true, () => ctx);
    a.unlock();
    expect(log.resumed).toBe(1);
    a.setHidden(true);
    expect(log.suspended).toBe(1);
    a.setHidden(false);
    expect(log.resumed).toBe(2);
    // 소리가 꺼져 있으면 화면에 돌아와도 이어 켜지 않는다
    a.setEnabled(false);
    a.setHidden(true);
    const r = log.resumed;
    a.setHidden(false);
    expect(log.resumed).toBe(r);
  });

  it('두 번 unlock해도 한 번만 만든다', () => {
    let made = 0;
    const { ctx } = fakeCtx();
    const a = new GameAudio(true, () => {
      made++;
      return ctx;
    });
    a.unlock();
    a.unlock();
    expect(made).toBe(1);
  });

  it('setEnabled는 gain.value를 바로 덮어쓰지 않고 cancelScheduledValues + setTargetAtTime으로 부드럽게 바꾼다', () => {
    const { ctx, log } = fakeCtx();
    const a = new GameAudio(true, () => ctx);
    a.unlock();
    const masterParam = log.gains[0].gain;
    masterParam.calls.length = 0;
    a.setEnabled(false);
    expect(a.masterGain).toBe(0);
    expect(masterParam.calls.some((c) => c.startsWith('setval'))).toBe(false);
    expect(masterParam.calls).toEqual(['cancel 1', 'target 0']);
  });

  it('소리가 꺼진 상태의 unlock은 suspended 컨텍스트를 resume하지 않고, 초기화 실패 시 close한다', () => {
    const { ctx, log } = fakeCtx('suspended');
    const a = new GameAudio(false, () => ctx);
    a.unlock();
    expect(log.resumed).toBe(0);

    let closed = false;
    const broken = {
      ...fakeCtx().ctx,
      createBufferSource() {
        throw new Error('fail');
      },
      close() {
        closed = true;
      },
    };
    const b = new GameAudio(true, () => broken);
    b.unlock();
    expect(closed).toBe(true);
    expect(b.ready).toBe(false);
  });

  it('쾌속정은 물 가르는 소리가 필요할 때만 같은 바다 버퍼를 한 번 더 돌린다', () => {
    const { ctx, log } = fakeCtx();
    const a = new GameAudio(true, () => ctx);
    a.setSpeedboat(1, 1); // 첫 손길 전
    a.unlock();
    a.setSpeedboat(0, 1);
    a.setSpeedboat(1, 0);
    a.setSpeedboat(1, Number.NaN);
    expect(log.sources).toBe(1);
    a.setSpeedboat(0.5, 0.5);
    expect(log.sources).toBe(2);
    expect(log.filters[1]).toMatchObject({ type: 'highpass', frequency: { value: 1100 } });
    expect(log.sourceNodes[1].loop).toBe(true);
    expect(log.sourceNodes[1].buffer).toBe(log.sourceNodes[0].buffer);
    const g = log.gains[2].gain;
    expect(g.calls.at(-1)).toBe('target 0.1875');
    a.setSpeedboat(1, 1);
    expect(g.calls.at(-1)).toBe('target 0.75');
    a.setSpeedboat(0, 0);
    expect(g.calls.at(-1)).toBe('target 0');
    a.setSpeedboat(1, 1);
    a.unlock();
    expect(log.sources).toBe(2);
  });

  it('변신음은 수락 사건에서 2·1·2음, 음소거나 가려진 화면에서는 과거 음도 남기지 않는다', () => {
    const { ctx, log } = fakeCtx();
    const a = new GameAudio(true, () => ctx);
    a.formBeat('start'); // 첫 손길 전
    a.unlock();
    a.formBeat('start');
    expect(log.oscs.map(o => o.freq)).toEqual([392, 523]);
    a.formBeat('rise');
    a.formBeat('return');
    expect(log.oscs.map(o => o.freq)).toEqual([392, 523, 659, 523, 392]);
    a.setSpeedboat(1, 1);
    const g = log.gains.at(-1)!.gain;
    a.setEnabled(false);
    expect(log.oscs.slice(-2).every(o => o.stops.at(-1) === ctx.currentTime)).toBe(true);
    expect(g.calls.at(-1)).toBe('set 0');
    a.formBeat('start');
    a.setSpeedboat(1, 1);
    expect(log.oscs).toHaveLength(5);
    expect(log.sources).toBe(2);
    expect(g.calls.at(-1)).toBe('set 0');
    a.setEnabled(true);
    expect(log.oscs).toHaveLength(5);
    a.setSpeedboat(1, 1);
    expect(g.calls.at(-1)).toBe('target 0.75');
    a.setHidden(true);
    expect(g.calls.at(-1)).toBe('set 0');
    a.formBeat('start');
    a.setSpeedboat(1, 1);
    expect(log.oscs).toHaveLength(5);
    a.setHidden(false);
    expect(log.oscs).toHaveLength(5);
    a.setSpeedboat(1, 1);
    expect(g.calls.at(-1)).toBe('target 0.75');
    expect(log.sources).toBe(2);
  });

  it('iOS interrupted 상태에서 unlock 및 setEnabled(true)가 resume을 호출한다', () => {
    const { ctx, log } = fakeCtx('interrupted');
    const a = new GameAudio(true, () => ctx);
    a.unlock();
    expect(log.resumed).toBe(1);
    ctx._state = 'interrupted';
    a.unlock();
    expect(log.resumed).toBe(2);
    ctx._state = 'interrupted';
    a.setEnabled(true);
    expect(log.resumed).toBe(3);
  });

  it('setWave(NaN/Infinity)는 예외를 던지지 않고, 숨김·미실행 상태의 tone/shutter는 무시되며 onended에서 disconnect한다', () => {
    const { ctx, log } = fakeCtx('suspended');
    const a = new GameAudio(true, () => ctx);
    a.unlock();
    expect(() => a.setWave(Number.NaN)).not.toThrow();
    expect(() => a.setWave(Number.POSITIVE_INFINITY)).not.toThrow();
    ctx._state = 'suspended';
    a.tone([440]);
    a.shutter();
    expect(log.oscs).toHaveLength(0);
    expect(log.sources).toBe(1);

    ctx._state = 'running';
    a.setHidden(true);
    a.tone([440]);
    a.shutter();
    expect(log.oscs).toHaveLength(0);
    expect(log.sources).toBe(1);

    let disconnected = 0;
    const origOsc = ctx.createOscillator.bind(ctx);
    let lastOsc: OscLike | undefined;
    ctx.createOscillator = () => {
      const o = origOsc();
      o.disconnect = () => { disconnected++; };
      lastOsc = o;
      return o;
    };
    const origGain = ctx.createGain.bind(ctx);
    ctx.createGain = () => {
      const g = origGain();
      g.disconnect = () => { disconnected++; };
      return g;
    };
    const origSrc = ctx.createBufferSource.bind(ctx);
    let lastSrc: SrcLike | undefined;
    ctx.createBufferSource = () => {
      const s = origSrc();
      s.disconnect = () => { disconnected++; };
      lastSrc = s;
      return s;
    };
    a.setHidden(false);
    a.tone([440]);
    lastOsc?.onended?.();
    expect(disconnected).toBe(2);
    a.shutter();
    lastSrc?.onended?.();
    expect(disconnected).toBe(4);
  });
});

describe('첫 누름 듣기', () => {
  function fakeTarget() {
    const ls = new Map<string, Set<() => void>>();
    return {
      addEventListener: (e: string, f: () => void) => {
        if (!ls.has(e)) ls.set(e, new Set());
        ls.get(e)!.add(f);
      },
      removeEventListener: (e: string, f: () => void) => {
        ls.get(e)?.delete(f);
      },
      fire: (e: string) => [...(ls.get(e) ?? [])].forEach((f) => f()),
      count: () => [...ls.values()].reduce((n, s) => n + s.size, 0),
    };
  }

  it('어느 쪽이든 첫 누름에서 한 번만 부르고 듣기를 그만둔다', () => {
    const t = fakeTarget();
    let n = 0;
    onFirstGesture(t as unknown as Window, () => n++);
    expect(t.count()).toBe(4);
    t.fire('keydown');
    t.fire('pointerdown');
    expect(n).toBe(1);
    expect(t.count()).toBe(0);
  });

  it('돌려준 함수로 미리 그만둘 수 있다', () => {
    const t = fakeTarget();
    let n = 0;
    const stop = onFirstGesture(t as unknown as Window, () => n++);
    stop();
    t.fire('click');
    expect(n).toBe(0);
    expect(t.count()).toBe(0);
  });

  it('done이 참이 될 때까지(예: iOS Safari에서 running이 될 때까지) 듣기를 유지한다', () => {
    const t = fakeTarget();
    let running = false;
    let calls = 0;
    onFirstGesture(
      t as unknown as Window,
      () => {
        calls++;
      },
      () => running,
    );
    t.fire('pointerdown');
    expect(calls).toBe(1);
    expect(t.count()).toBe(4);
    running = true;
    t.fire('touchend');
    expect(calls).toBe(2);
    expect(t.count()).toBe(0);
  });
});

describe('대이작도 음판 소리', () => {
  it('실제 간격으로 합성하고 음소거 뒤에는 예약된 소리도 다시 울리지 않는다', () => {
    const { ctx, log } = fakeCtx();
    const a = new GameAudio(true, () => ctx);
    const notes = greetingEvents({ keys: [1, 3, 4, 5, 4], gapsMs: [0, 425, 425, 1070, 440] }, 'accordion');
    expect(a.playGreeting(notes, 'accordion')).toBe(false);
    a.unlock();
    expect(a.playGreeting(notes, 'accordion')).toBe(true);
    expect(log.oscs.length).toBe(15);
    for (const [i, n] of notes.entries()) {
      expect(log.oscs[i * 3].freq).toBe(n.freq);
      expect(log.oscs[i * 3].start! - 1.05).toBeCloseTo(n.startMs / 1000, 6);
    }
    a.setEnabled(false);
    expect(log.oscs.every(o => o.stops.at(-1) === ctx.currentTime)).toBe(true);
    a.setEnabled(true);
    expect(log.oscs.length).toBe(15);
  });

  it('숨긴 화면과 잠긴 컨텍스트에서 예약하지 않고, 숨길 때 이미 예약된 음도 제거한다', () => {
    const { ctx, log } = fakeCtx();
    const a = new GameAudio(true, () => ctx);
    a.unlock();
    const notes = greetingEvents({ keys: [5], gapsMs: [0] }, 'wood');
    expect(a.playGreeting(notes, 'wood')).toBe(true);
    a.setHidden(true);
    expect(log.oscs.every(o => o.stops.at(-1) === ctx.currentTime)).toBe(true);
    expect(a.playGreeting(notes, 'wood')).toBe(false);
    expect(a.tapGreeting(1)).toBe(false);
    a.setHidden(false);
    expect(log.oscs.length).toBe(3);
    expect(a.tapGreeting(2)).toBe(true);
    expect(log.oscs[3].start).toBe(ctx.currentTime);
    a.cancelGreeting();
    expect(log.oscs.slice(3).every(o => o.stops.at(-1) === ctx.currentTime)).toBe(true);
  });

  it('새 듣기는 이전 소리만 끄고, 다른 경고음은 그대로 둔다', () => {
    const { ctx, log } = fakeCtx();
    const a = new GameAudio(true, () => ctx);
    a.unlock();
    a.tone([440]);
    const warning = log.oscs[0];
    const notes = greetingEvents({ keys: [2, 5], gapsMs: [0, 1000] }, 'wood');
    a.playGreeting(notes, 'wood');
    const previous = log.oscs.slice(1);
    a.playGreeting(notes, 'wood');
    expect(previous.every(o => o.stops.at(-1) === ctx.currentTime)).toBe(true);
    expect(warning.stops.at(-1)).toBeGreaterThan(ctx.currentTime);
  });
});

describe('덕적도 창작 공연 · 기존 마스터와 취소 가능한 예약', () => {
  it('정확한 타격 시각에만 예약하고 12초 안에 마지막 음이 끝난다', () => {
    const {ctx, log} = fakeCtx();
    const audio = new GameAudio(true, () => ctx);
    expect(audio.playDeokjeokConcert('reed')).toBe(false);
    audio.unlock();
    expect(audio.playDeokjeokConcert('reed')).toBe(true);
    const starts = [...new Set(log.oscs.map(o => o.start! - ctx.currentTime))];
    expect(starts).toEqual([0, .75, 1.5, 3, 3.75, 4.5, 5.25, 6, 7.125, 8.25, 9, 9.75, 10.5]);
    expect(log.oscs.every(o => o.stops[0]! - ctx.currentTime <= 12)).toBe(true);
  });

  it('명시 취소·탭 숨김·음소거·촬영·다른 연주 모두 아직 시작하지 않은 예약음까지 정리한다', () => {
    for (const reason of ['cancel','hidden','mute','photo','greeting','tap']) {
      const {ctx, log} = fakeCtx();
      const audio = new GameAudio(true, () => ctx);
      audio.unlock();
      expect(audio.playDeokjeokConcert('pine')).toBe(true);
      const scheduled = [...log.oscs];
      if (reason === 'cancel') audio.cancelDeokjeokConcert();
      if (reason === 'hidden') audio.setHidden(true);
      if (reason === 'mute') audio.setEnabled(false);
      if (reason === 'photo') audio.shutter();
      if (reason === 'greeting') audio.playGreeting(greetingEvents({keys:[1],gapsMs:[0]}, 'wood'), 'wood');
      if (reason === 'tap') audio.tapGreeting(1);
      expect(scheduled.every(o => o.stops.includes(ctx.currentTime))).toBe(true);
      const count = log.oscs.length;
      audio.setHidden(false);
      audio.setEnabled(true);
      expect(log.oscs.length).toBe(count); // no replay of cancelled scheduled voices
    }
  });

  it('도장을 누르면 음악이 아니라 짧은 나무 타격 한 번만 난다', () => {
    const {ctx, log}=fakeCtx();
    const audio=new GameAudio(true,()=>ctx);
    audio.unlock();
    expect(audio.tapDeokjeokStamp()).toBe(true);
    expect(log.oscs).toHaveLength(3); // one strike, its partials
    expect(log.oscs.every(o=>o.start===ctx.currentTime&&o.stops[0]!<=ctx.currentTime+.21)).toBe(true);
    audio.setEnabled(false);
    expect(audio.tapDeokjeokStamp()).toBe(false);
    expect(log.oscs).toHaveLength(3);
  });

  it('기존 대이작도 연주의 취소까지 무심코 수행하지 않는다', () => {
    const {ctx, log} = fakeCtx();
    const audio = new GameAudio(true, () => ctx);
    audio.unlock();
    audio.playGreeting(greetingEvents({keys:[1],gapsMs:[0]}, 'wood'), 'wood');
    audio.cancelDeokjeokConcert();
    expect(log.oscs.every(o => !o.stops.includes(ctx.currentTime))).toBe(true);
  });
});

describe('섬 사이 음악 전환', () => {
  it('덕적도 음악을 시작하면 예약된 소이작도 음악을 정리한다', () => {
    const {ctx, log} = fakeCtx(); const audio = new GameAudio(true, () => ctx); audio.unlock();
    expect(audio.playSoijakPhrase('reply')).toBe(true);
    const prior = log.oscs.slice();
    expect(audio.playDeokjeokConcert('pine')).toBe(true);
    expect(prior.every(o => o.stops.includes(ctx.currentTime))).toBe(true);
  });
});

describe('소이작도 네 음과 짧은 종이 효과', () => {
  it('사용자 활성화 이전·무음·숨김에서 예약 없고 답장은 네 시작점, 피아노 배경 두 시작점', () => {
    const {ctx, log} = fakeCtx();
    const a = new GameAudio(true,()=>ctx);
    expect(a.playSoijakPhrase('reply')).toBe(false);
    a.unlock();
    expect(a.playSoijakPhrase('reply')).toBe(true);
    expect([...new Set(log.oscs.map(o=>o.start))]).toEqual([1,1.75,4,4.75]);
    expect(Math.max(...log.oscs.flatMap(o=>o.stops as number[]))).toBe(6.25);
    a.cancelSoijak();
    expect(log.oscs.every(o=>o.stops.at(-1)===1)).toBe(true);
    log.oscs.length=0;
    expect(a.playSoijakPhrase('background')).toBe(true);
    expect([...new Set(log.oscs.map(o=>o.start))]).toEqual([1,1.75]);
    a.setEnabled(false);
    expect(log.oscs.every(o=>o.stops.at(-1)===1)).toBe(true);
    expect(a.playSoijakPhrase('reply')).toBe(false);
    a.setEnabled(true); a.setHidden(true);
    expect(a.playSoijakPhrase('reply')).toBe(false);
    const count = log.oscs.length; a.setHidden(false);
    expect(log.oscs.length).toBe(count);
  });
  it('대이작도 답례에서 소이작도 미래 예약만 정리, 기존 경고음 별도 유지', () => {
    const {ctx,log}=fakeCtx(); const a=new GameAudio(true,()=>ctx); a.unlock();
    a.tone([880,880]); const warning=log.oscs.slice();
    a.playSoijakPhrase('reply'); const local=log.oscs.slice(warning.length);
    a.playGreeting(greetingEvents({keys:[1],gapsMs:[0]},'wood'),'wood');
    expect(local.every(o=>o.stops.at(-1)===1)).toBe(true);
    expect(warning.every(o=>o.stops.length===1)).toBe(true);
    expect(a.playSoijakPhrase('background')).toBe(false);
  });
  it('연필은 1초 동안 4회, 다른 짧은 효과와 종료 예약', () => {
    const {ctx,log}=fakeCtx(); const a=new GameAudio(true,()=>ctx); a.unlock();
    for(let i=0;i<4;i++) expect(a.playSoijakEffect('pencil')).toBe(true);
    expect(a.playSoijakEffect('pencil')).toBe(false);
    expect(log.oscs.every(o=>o.stops[0]===1.09)).toBe(true);
    Object.assign(ctx,{currentTime:2});
    expect(a.playSoijakEffect('pencil')).toBe(true);
    for(const key of ['fold','clip','mailbox'] as const) expect(a.playSoijakEffect(key)).toBe(true);
    expect(log.oscs.slice(-3).map(o=>+(o.stops[0]!-o.start!).toFixed(2))).toEqual([.22,.08,.2]);
    a.setHidden(true);
    expect(log.oscs.slice(-4).every(o=>o.stops.at(-1)===2)).toBe(true);
  });
});

describe('덕적군도 귀항곡(Q65–68)',()=>{
  it('uses the same master and schedules all 16 masks with exactly the selected wave bars',()=>{
    for(let mask=0;mask<16;mask++){
      const {ctx,log}=fakeCtx();const a=new GameAudio(true,()=>ctx);a.unlock();
      expect(a.playArchipelagoReturn(mask)).toBe(1);
      const waveCount=4-[0,1,2,3].filter(i=>mask&(1<<i)).length;
      expect(log.sources).toBe(1+waveCount);
      expect(log.sourceStarts.slice(1)).toEqual([0,1,2,3].filter(i=>!(mask&(1<<i))).map(i=>1+i*3));
      expect(log.sourceStops).toEqual([0,1,2,3].filter(i=>!(mask&(1<<i))).map(i=>1+i*3+(i===3?2.85:3)));
      expect(log.oscs.length).toBeGreaterThanOrEqual(mask===0?0:2);
      for(const voice of log.oscs){expect(voice.start).toBeGreaterThanOrEqual(1);expect(voice.stops[0]).toBeLessThanOrEqual(12.85+1e-8);}
      a.cancelArchipelagoReturn();expect(a.archipelagoAudioTime).toBeNull();
      expect(log.oscs.every(v=>v.stops.at(-1)!<=1.025+1e-8)).toBe(true);
      expect(log.sourceStops.slice(waveCount).every(t=>t!<=1.025+1e-8)).toBe(true);
    }
  });
  it('visual fallback stays silent when disabled hidden or locked; other songs cancel future notes',()=>{
    const {ctx,log}=fakeCtx();const a=new GameAudio(false,()=>ctx);a.unlock();
    expect(a.playArchipelagoReturn(15)).toBeNull();expect(log.oscs).toHaveLength(0);
    a.setEnabled(true);expect(a.playArchipelagoReturn(15)).toBe(1);
    const old=[...log.oscs];expect(a.playDeokjeokConcert()).toBe(true);
    expect(old.every(v=>v.stops.at(-1)!<=1.025+1e-8)).toBe(true);
    expect(a.archipelagoAudioTime).toBeNull();
    a.setHidden(true);expect(a.playArchipelagoReturn(3)).toBeNull();
  });
});

describe('Mungap recorded media',()=>{
  it('plays only the requested local clip, cancels on mute, hide, replace and explicit stop',async()=>{
    const clips: Clip[]=[];
    class Clip {
      volume=1;onended:(()=>void)|null=null;
      play=vi.fn(async()=>undefined);pause=vi.fn();removeAttribute=vi.fn();load=vi.fn();
      constructor(readonly src:string){clips.push(this);}
    }
    vi.stubGlobal('Audio',Clip);
    try {
      const a=new GameAudio(false);
      expect(await a.playMungapClip('festival')).toBe(false);
      expect(clips).toHaveLength(0);
      a.setEnabled(true);expect(await a.playMungapClip('festival')).toBe(true);
      expect(clips[0].src).toMatch(/audio\/mungap\/festival\.mp3$/);
      expect(clips[0].volume).toBeLessThan(1);
      expect(await a.playMungapClip('wind')).toBe(true);
      expect(clips[0].pause).toHaveBeenCalledOnce();
      a.setHidden(true);expect(clips[1].pause).toHaveBeenCalledOnce();
      expect(await a.playMungapClip('soil')).toBe(false);
      a.setHidden(false);expect(await a.playMungapClip('soil')).toBe(true);
      a.setEnabled(false);expect(clips[2].pause).toHaveBeenCalledOnce();
      a.setEnabled(true);expect(await a.playMungapClip('wind')).toBe(true);
      a.cancelMungapClip();expect(clips[3].pause).toHaveBeenCalledOnce();
      a.cancelMungapClip();expect(clips[3].pause).toHaveBeenCalledOnce();
    } finally {vi.unstubAllGlobals();}
  });
  it('does not cancel replacement media after an earlier play rejects late',async()=>{
    let reject!:(reason:Error)=>void;
    const clips:Clip[]=[];
    class Clip {
      volume=1;onended:(()=>void)|null=null;pause=vi.fn();load=vi.fn();removeAttribute=vi.fn();
      constructor(readonly src:string){clips.push(this);}
      play(){return this.src.endsWith('festival.mp3')?new Promise<void>((_,r)=>{reject=r;}):Promise.resolve();}
    }
    vi.stubGlobal('Audio',Clip);
    try{
      const a=new GameAudio();
      const first=a.playMungapClip('festival');
      expect(await a.playMungapClip('wind')).toBe(true);
      reject(new Error('replaced'));expect(await first).toBe(false);
      expect(clips[0].pause).toHaveBeenCalledOnce();
      expect(clips[1].pause).not.toHaveBeenCalled();
      a.cancelMungapClip();
    }finally{vi.unstubAllGlobals();}
  });
});
