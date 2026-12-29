import type { GfxPreference } from '../render/gfx/quality';
/**
 * 설정(시간 압축, 소리, 흔들림 줄이기, 성능 보기, 글자 크게, 작은 해도 보기, 레버 조종, 화면이 몸 따라 돌기, 달리기 켜고 끄기)과 기기 안 저장.
 * 저장은 이 기기의 localStorage에만 한다(AGENT_RULES 11: 개인정보 수집 없음). 쓸 수 없는 환경(사생활 보호 모드 등)에서도 놀이는 그대로 되고, 그 판만 기억한다.
 */

export interface Settings {
  gfx: GfxPreference;
  /** 시간 압축: 실제 1초가 바다의 몇 초인가(30·60·120) */
  comp: number;
  sound: boolean;
  /** 흔들림 줄이기: 물결·배·부표의 흔들림을 약하게 */
  calm: boolean;
  perf: boolean;
  /** 글자 크게: 안내·설정·항해록 글자를 키운다 */
  bigText: boolean;
  /** 작은 해도 보기: 놀이 화면 오른쪽 위에 작은 지도를 늘 띄운다(처음엔 켜짐) */
  miniMap: boolean;
  /** 배에 탄 때 다섯 칸 레버로 속도를 정한다(기본은 기존 조종). */
  lever: boolean;
  /** 걸을 때 몸 뒤로 따라 돌고, 배와 걸을 때 둘러본 시점이 다시 움직이면 돌아온다(처음엔 켜짐). */
  camFollow: boolean;
  /** 길게 누르기 어려운 사람을 위해 달리기 요청을 한 번씩 눌러 전환한다. */
  runToggle: boolean;
  seamarkEnabled: boolean;
  mooringEnabled: boolean;
  fogEnabled: boolean;
}

export const COMP_CHOICES: readonly number[] = [30, 60, 120];
export const SETTINGS_KEY = 'iiv-settings-v1';
export const DEFAULT_SETTINGS: Readonly<Settings> = { gfx: 'auto', comp: 60, sound: true, calm: false, perf: false, bigText: false, miniMap: true, lever: false, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true };

/** 저장소 중 쓰는 부분만(시험에서 바꿔 끼운다) */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** 저장된 글을 설정으로. 깨졌거나 모르는 값은 기본값으로 돌린다(칸마다 따로) */
export function parseSettings(raw: string | null | undefined): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS };
  if (!raw) return out;
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
  const r = o as Record<string, unknown>;
  if (r.gfx==='auto'||r.gfx==='low'||r.gfx==='mid'||r.gfx==='high') out.gfx=r.gfx;
  if (typeof r.comp === 'number' && COMP_CHOICES.includes(r.comp)) out.comp = r.comp;
  if (typeof r.sound === 'boolean') out.sound = r.sound;
  if (typeof r.calm === 'boolean') out.calm = r.calm;
  if (typeof r.perf === 'boolean') out.perf = r.perf;
  if (typeof r.bigText === 'boolean') out.bigText = r.bigText;
  if (typeof r.miniMap === 'boolean') out.miniMap = r.miniMap;
  if (typeof r.lever === 'boolean') out.lever = r.lever;
  if (typeof r.camFollow === 'boolean') out.camFollow = r.camFollow;
  if (typeof r.seamarkEnabled === 'boolean') out.seamarkEnabled = r.seamarkEnabled;
  if (typeof r.mooringEnabled === 'boolean') out.mooringEnabled = r.mooringEnabled;
  if (typeof r.fogEnabled === 'boolean') out.fogEnabled = r.fogEnabled;
  if (typeof r.runToggle === 'boolean') out.runToggle = r.runToggle;
  return out;
}

export const serializeSettings = (s: Settings): string =>
  JSON.stringify({ gfx: s.gfx, comp: s.comp, sound: s.sound, calm: s.calm, perf: s.perf, bigText: s.bigText, miniMap: s.miniMap, lever: s.lever, camFollow: s.camFollow, runToggle: s.runToggle, seamarkEnabled: s.seamarkEnabled, mooringEnabled: s.mooringEnabled, fogEnabled: s.fogEnabled });

/** 기기 저장소를 안전하게 얻는다(접근만 해도 예외가 나는 환경이 있다). 못 얻으면 null */
export function deviceStore(win: Pick<Window, 'localStorage'> | undefined = typeof window === 'undefined' ? undefined : window): KeyValueStore | null {
  try {
    return win?.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadSettings(store: KeyValueStore | null): Settings {
  try {
    return parseSettings(store?.getItem(SETTINGS_KEY));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** 저장에 성공했나(실패해도 예외는 없다) */
export function saveSettings(store: KeyValueStore | null, s: Settings): boolean {
  if (!store) return false;
  try {
    store.setItem(SETTINGS_KEY, serializeSettings(s));
    return true;
  } catch {
    return false;
  }
}

/** 흔들림 줄이기가 실제로 켜져야 하나: 설정이 켜져 있거나, 운영체제의 '동작 줄이기'가 켜져 있을 때 */
export const effectiveCalm = (s: Pick<Settings, 'calm'>, osReduceMotion: boolean): boolean => s.calm || osReduceMotion;

/** 운영체제의 '동작 줄이기' 설정을 읽고 바뀌는 것을 듣는다. 지원하지 않으면 늘 false */
export function watchReducedMotion(
  win: Pick<Window, 'matchMedia'> | undefined,
  onChange: (reduce: boolean) => void,
): { now: boolean; stop: () => void } {
  let mq: MediaQueryList | null = null;
  try {
    mq = win?.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  } catch {
    mq = null;
  }
  if (!mq) return { now: false, stop: () => undefined };
  const m = mq;
  const h = (e: MediaQueryListEvent) => onChange(e.matches);
  try {
    m.addEventListener('change', h);
  } catch {
    /* 오래된 브라우저: 바뀌는 것은 못 듣고 처음 값만 쓴다 */
  }
  return {
    now: m.matches,
    stop: () => {
      try {
        m.removeEventListener('change', h);
      } catch {
        /* 무시 */
      }
    },
  };
}

/** 지금 설정을 들고 있고, 바뀌면 저장하고 알린다 */
export class SettingsStore {
  private s: Settings;
  private readonly subs: Array<(s: Readonly<Settings>, changed: ReadonlyArray<keyof Settings>) => void> = [];
  /** 마지막 저장이 됐나(안 됐으면 설정 화면에 '이번 접속에서만 기억해요'를 보인다) */
  saved = true;

  constructor(private readonly store: KeyValueStore | null) {
    this.s = loadSettings(store);
    this.saved = store !== null;
  }

  get value(): Readonly<Settings> {
    return this.s;
  }

  onChange(f: (s: Readonly<Settings>, changed: ReadonlyArray<keyof Settings>) => void): void {
    this.subs.push(f);
  }

  /** 바꾼다. 실제로 달라진 칸이 있을 때만 저장하고 알린다 */
  set(patch: Partial<Settings>): void {
    const next: Settings = { ...this.s };
    const changed: Array<keyof Settings> = [];
    for (const k of Object.keys(patch) as Array<keyof Settings>) {
      const v = patch[k];
      if (v === undefined || v === next[k]) continue;
      (next as unknown as Record<string, unknown>)[k] = v;
      changed.push(k);
    }
    if (changed.length === 0) return;
    // 값 검사는 저장된 글을 읽을 때와 같은 규칙으로
    this.s = parseSettings(serializeSettings(next));
    this.saved = saveSettings(this.store, this.s);
    for (const f of this.subs) f(this.s, changed);
  }
}
