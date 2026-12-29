import { describe, expect, it } from 'vitest';
import {
  COMP_CHOICES,
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  SettingsStore,
  deviceStore,
  effectiveCalm,
  loadSettings,
  parseSettings,
  saveSettings,
  serializeSettings,
  watchReducedMotion,
  type KeyValueStore,
} from './settings';

function memStore(init: Record<string, string> = {}): KeyValueStore & { data: Record<string, string>; writes: number } {
  const o = {
    data: { ...init },
    writes: 0,
    getItem: (k: string) => (k in o.data ? o.data[k] : null),
    setItem: (k: string, v: string) => {
      o.data[k] = v;
      o.writes++;
    },
  };
  return o;
}

describe('설정 읽기', () => {
  it('저장된 글이 없거나 깨졌으면 기본값', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{깨진')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('[1,2]')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('null')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('7')).toEqual(DEFAULT_SETTINGS);
  });

  it('기본값: 시간 60배, 소리 켬, 작은 해도 켬, 화면이 몸 따라 돌기 켬, 나머지 꺼짐', () => {
    expect(DEFAULT_SETTINGS).toEqual({ comp: 60, sound: true, calm: false, perf: false, bigText: false, miniMap: true, lever: false, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const });
    expect(COMP_CHOICES).toEqual([30, 60, 120]);
  });

  it('칸마다 따로 검사: 잘못된 칸만 기본값으로', () => {
    const s = parseSettings(JSON.stringify({ comp: 45, sound: 'no', calm: true, perf: 1, bigText: true, extra: 9 }));
    expect(s).toEqual({ comp: 60, sound: true, calm: true, perf: false, bigText: true, miniMap: true, lever: false, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const });
    expect(parseSettings(JSON.stringify({ comp: 120 })).comp).toBe(120);
    expect(parseSettings(JSON.stringify({ comp: '120' })).comp).toBe(60);
  });

  it('작은 해도 보기: 다섯 칸짜리 옛 저장 글은 켬으로 읽고, 글자·숫자가 들어 있으면 켬으로 돌린다', () => {
    // 이 칸이 생기기 전에 저장된 글(다섯 칸)도 그대로 읽혀야 한다
    const old = parseSettings(JSON.stringify({ comp: 30, sound: false, calm: true, perf: true, bigText: true }));
    expect(old).toEqual({ comp: 30, sound: false, calm: true, perf: true, bigText: true, miniMap: true, lever: false, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const });
    expect(parseSettings(JSON.stringify({ miniMap: false })).miniMap).toBe(false);
    expect(parseSettings(JSON.stringify({ miniMap: true })).miniMap).toBe(true);
    expect(parseSettings(JSON.stringify({ miniMap: 'no' })).miniMap).toBe(true);
    expect(parseSettings(JSON.stringify({ miniMap: 0 })).miniMap).toBe(true);
    expect(parseSettings(JSON.stringify({ miniMap: null })).miniMap).toBe(true);
  });

  it('레버 조종: 여섯 칸짜리 이전 저장값·잘못된 값은 꺼짐으로 읽고 나머지는 보존한다', () => {
    const old = { comp: 30, sound: false, calm: true, perf: true, bigText: true, miniMap: false };
    expect(parseSettings(JSON.stringify(old))).toEqual({ ...old, lever: false, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const });
    for (const lever of [null, 0, 'true', {}]) {
      expect(parseSettings(JSON.stringify({ ...old, lever }))).toEqual({ ...old, lever: false, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const });
    }
    expect(parseSettings(JSON.stringify({ ...old, lever: false }))).toEqual({ ...old, lever: false, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const });
    expect(parseSettings(JSON.stringify({ ...old, lever: true }))).toEqual({ ...old, lever: true, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const });
    expect(parseSettings('{깨진').lever).toBe(false);
  });

  it('화면이 몸 따라 돌기: 일곱 칸짜리 이전 설정에서는 켬을 추가하고 레버·작은 해도 등은 보존한다', () => {
    const old = { comp: 30, sound: false, calm: true, perf: true, bigText: true, miniMap: false, lever: true };
    expect(parseSettings(JSON.stringify(old))).toEqual({ ...old, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const });
    for (const camFollow of [null, 0, 'false', {}]) {
      expect(parseSettings(JSON.stringify({ ...old, camFollow, extra: 9 }))).toEqual({ ...old, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const });
    }
    expect(parseSettings(JSON.stringify({ ...old, camFollow: false }))).toEqual({ ...old, camFollow: false, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const });
    expect(parseSettings(JSON.stringify({ ...old, camFollow: true }))).toEqual({ ...old, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const });
    expect(parseSettings('{깨진').camFollow).toBe(true);
  });

  it('저장하고 읽으면 같다', () => {
    const s = { comp: 30, sound: false, calm: true, perf: true, bigText: true, miniMap: false, lever: true, camFollow: false, runToggle: true, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true, gfx: 'auto' as const };
    expect(parseSettings(serializeSettings(s))).toEqual(s);
  });

  it('달리기 켜고 끄기: 여덟 칸짜리 이전 설정·비 boolean은 꺼짐, 실행 중 선택은 저장하지 않는다', () => {
    const { runToggle: _, ...old } = { ...DEFAULT_SETTINGS, lever: true, camFollow: false, bigText: true };
    expect(parseSettings(JSON.stringify(old))).toEqual({ ...old, runToggle: false });
    for (const runToggle of [null, 1, 0, 'true', 'false', {}, []]) {
      expect(parseSettings(JSON.stringify({ ...old, runToggle }))).toEqual({ ...old, runToggle: false });
    }
    expect(parseSettings(JSON.stringify({ ...old, runToggle: true, runLatch: true }))).toEqual({ ...old, runToggle: true });
    expect(parseSettings(JSON.stringify({ ...old, runToggle: false }))).toEqual({ ...old, runToggle: false });
    const store = memStore({ [SETTINGS_KEY]: JSON.stringify(old) });
    const settings = new SettingsStore(store);
    const got: string[][] = [];
    settings.onChange((_s, changed) => got.push([...changed]));
    settings.set({ runToggle: true });
    settings.set({ runToggle: true });
    expect(store.writes).toBe(1);
    expect(got).toEqual([['runToggle']]);
    expect(new SettingsStore(store).value).toEqual({ ...old, runToggle: true });
  });

  it('연습 안개 설정은 이전 저장값에 켜짐을 추가하고 독립적으로 저장한다', () => {
    const old=memStore({[SETTINGS_KEY]:JSON.stringify({miniMap:false,sound:false})});
    const store=new SettingsStore(old);
    expect(store.value.fogEnabled).toBe(true);
    store.set({fogEnabled:false});
    const saved=new SettingsStore(old).value;
    expect(saved.fogEnabled).toBe(false);
    expect(saved.miniMap).toBe(false);
    expect(saved.sound).toBe(false);
    expect(parseSettings(JSON.stringify({fogEnabled:'false'})).fogEnabled).toBe(true);
  });

  it('저장 글에는 설정 열세 칸만 들어간다(다른 정보 없음)', () => {
    const raw = serializeSettings({ ...DEFAULT_SETTINGS });
    expect(Object.keys(JSON.parse(raw)).sort()).toEqual(['bigText', 'calm', 'camFollow', 'comp', 'fogEnabled', 'gfx', 'lever', 'miniMap', 'mooringEnabled', 'perf', 'runToggle', 'seamarkEnabled', 'sound']);
  });
});

describe('기기 저장', () => {
  it('저장소가 없거나 예외를 내도 놀이는 계속된다', () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(saveSettings(null, DEFAULT_SETTINGS)).toBe(false);
    const bad: KeyValueStore = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadSettings(bad)).toEqual(DEFAULT_SETTINGS);
    expect(saveSettings(bad, DEFAULT_SETTINGS)).toBe(false);
  });

  it('localStorage 접근만으로 예외가 나는 환경에서도 null을 돌려준다', () => {
    const win = {
      get localStorage(): Storage {
        throw new Error('SecurityError');
      },
    } as unknown as Pick<Window, 'localStorage'>;
    expect(deviceStore(win)).toBeNull();
    expect(deviceStore(undefined)).toBeNull();
  });

  it('저장하면 정해진 열쇠에 들어간다', () => {
    const m = memStore();
    expect(saveSettings(m, { ...DEFAULT_SETTINGS, sound: false })).toBe(true);
    expect(JSON.parse(m.data[SETTINGS_KEY]).sound).toBe(false);
    expect(loadSettings(m).sound).toBe(false);
  });
});

describe('흔들림 줄이기', () => {
  it('설정이 켜져 있거나 운영체제가 동작 줄이기를 켰으면 켜진다', () => {
    expect(effectiveCalm({ calm: false }, false)).toBe(false);
    expect(effectiveCalm({ calm: true }, false)).toBe(true);
    expect(effectiveCalm({ calm: false }, true)).toBe(true);
    expect(effectiveCalm({ calm: true }, true)).toBe(true);
  });

  it('운영체제 설정을 읽고 바뀜을 듣는다', () => {
    let handler: ((e: MediaQueryListEvent) => void) | null = null;
    let removed = 0;
    const mq = {
      matches: true,
      addEventListener: (_: string, h: (e: MediaQueryListEvent) => void) => {
        handler = h;
      },
      removeEventListener: () => {
        removed++;
      },
    } as unknown as MediaQueryList;
    const seen: boolean[] = [];
    const w = watchReducedMotion({ matchMedia: () => mq } as unknown as Pick<Window, 'matchMedia'>, (r) => seen.push(r));
    expect(w.now).toBe(true);
    handler!({ matches: false } as MediaQueryListEvent);
    expect(seen).toEqual([false]);
    w.stop();
    expect(removed).toBe(1);
  });

  it('지원하지 않는 환경에서는 늘 false', () => {
    expect(watchReducedMotion(undefined, () => undefined).now).toBe(false);
    const w = watchReducedMotion({ matchMedia: () => { throw new Error('x'); } } as unknown as Pick<Window, 'matchMedia'>, () => undefined);
    expect(w.now).toBe(false);
    expect(() => w.stop()).not.toThrow();
  });
});

describe('설정 보관함', () => {
  it('저장된 값을 불러오고, 바꾸면 저장하고 알린다', () => {
    const m = memStore({ [SETTINGS_KEY]: JSON.stringify({ comp: 120, bigText: true }) });
    const st = new SettingsStore(m);
    expect(st.value.comp).toBe(120);
    expect(st.value.bigText).toBe(true);
    expect(st.saved).toBe(true);
    const got: string[][] = [];
    st.onChange((_s, ch) => got.push([...ch]));
    st.set({ sound: false, calm: true });
    expect(got).toEqual([['sound', 'calm']]);
    expect(m.writes).toBe(1);
    expect(loadSettings(m)).toMatchObject({ comp: 120, sound: false, calm: true, bigText: true });
  });

  it('작은 해도 보기를 끄면 저장하고 알리며, 다시 읽어도 꺼져 있다', () => {
    const m = memStore();
    const st = new SettingsStore(m);
    expect(st.value.miniMap).toBe(true);
    const got: string[][] = [];
    st.onChange((_s, ch) => got.push([...ch]));
    st.set({ miniMap: false });
    expect(got).toEqual([['miniMap']]);
    expect(m.writes).toBe(1);
    expect(JSON.parse(m.data[SETTINGS_KEY]).miniMap).toBe(false);
    expect(new SettingsStore(m).value.miniMap).toBe(false);
    st.set({ miniMap: true });
    expect(got).toEqual([['miniMap'], ['miniMap']]);
    expect(loadSettings(m).miniMap).toBe(true);
  });

  it('레버 조종만 저장하고 변경할 때만 알리며, 새 보관함에도 남는다', () => {
    const m = memStore();
    const st = new SettingsStore(m);
    const got: string[][] = [];
    st.onChange((_s, ch) => got.push([...ch]));
    expect(st.value.lever).toBe(false);
    st.set({ lever: false });
    expect(m.writes).toBe(0);
    expect(got).toEqual([]);
    st.set({ lever: true });
    expect(got).toEqual([['lever']]);
    expect(m.writes).toBe(1);
    expect(JSON.parse(m.data[SETTINGS_KEY])).toEqual({ ...DEFAULT_SETTINGS, lever: true });
    expect(new SettingsStore(m).value.lever).toBe(true);
    st.set({ lever: true });
    expect(m.writes).toBe(1);
    st.set({ lever: false });
    expect(got).toEqual([['lever'], ['lever']]);
    expect(loadSettings(m).lever).toBe(false);
  });

  it('레버 조종: 기기 저장 실패에도 이번 접속에서 바뀐다', () => {
    const st = new SettingsStore(null);
    const got: string[][] = [];
    st.onChange((_s, ch) => got.push([...ch]));
    st.set({ lever: true });
    expect(st.value.lever).toBe(true);
    expect(st.saved).toBe(false);
    expect(got).toEqual([['lever']]);
  });

  it('화면이 몸 따라 돌기와 레버 조종은 각각 변경만 알리고 네 가지 조합을 독립적으로 저장한다', () => {
    const m = memStore();
    const st = new SettingsStore(m);
    const got: string[][] = [];
    st.onChange((_s, ch) => got.push([...ch]));
    expect(st.value.camFollow).toBe(true);
    expect(st.value.lever).toBe(false);
    st.set({ camFollow: true });
    expect(m.writes).toBe(0);
    st.set({ camFollow: false });
    st.set({ lever: true });
    expect(loadSettings(m)).toEqual({ ...DEFAULT_SETTINGS, lever: true, camFollow: false });
    st.set({ camFollow: true });
    expect(loadSettings(m)).toEqual({ ...DEFAULT_SETTINGS, lever: true });
    st.set({ lever: false });
    expect(loadSettings(m)).toEqual(DEFAULT_SETTINGS);
    st.set({ camFollow: false });
    expect(new SettingsStore(m).value).toEqual({ ...DEFAULT_SETTINGS, camFollow: false });
    expect(got).toEqual([['camFollow'], ['lever'], ['camFollow'], ['lever'], ['camFollow']]);
    expect(m.writes).toBe(5);
  });

  it('화면이 몸 따라 돌기: 기기 저장 실패에도 지금 설정이 바뀐다', () => {
    const st = new SettingsStore(null);
    const got: string[][] = [];
    st.onChange((_s, ch) => got.push([...ch]));
    st.set({ camFollow: false });
    expect(st.value.camFollow).toBe(false);
    expect(st.value.lever).toBe(false);
    expect(st.saved).toBe(false);
    expect(got).toEqual([['camFollow']]);
  });

  it('달라지지 않았으면 저장도 알림도 없다', () => {
    const m = memStore();
    const st = new SettingsStore(m);
    let n = 0;
    st.onChange(() => n++);
    st.set({ sound: true, comp: 60 });
    st.set({});
    expect(n).toBe(0);
    expect(m.writes).toBe(0);
  });

  it('잘못된 시간 압축 값은 받지 않고 이전 값으로 둔다', () => {
    const st = new SettingsStore(memStore());
    st.set({ comp: 77 });
    expect(st.value.comp).toBe(60);
  });

  it('저장소를 못 쓰면 saved가 false이고 이번 접속에서는 계속 바뀐다', () => {
    const st = new SettingsStore(null);
    expect(st.saved).toBe(false);
    st.set({ calm: true });
    expect(st.value.calm).toBe(true);
    expect(st.saved).toBe(false);
  });

  it('저장이 예외를 내면 saved가 false로 바뀐다', () => {
    const bad: KeyValueStore = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    const st = new SettingsStore(bad);
    expect(st.saved).toBe(true);
    st.set({ perf: true });
    expect(st.saved).toBe(false);
    expect(st.value.perf).toBe(true);
  });
});

it('preserves graph quality preference safely',()=>{expect(parseSettings('{"gfx":"high"}').gfx).toBe('high');expect(parseSettings('{"gfx":"unsafe"}').gfx).toBe('auto');});
