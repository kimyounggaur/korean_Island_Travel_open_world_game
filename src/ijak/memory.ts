/** 항해록의 대이작도 메타 기록. 사진 주소, 실제 시각·위치, 임시 재생 상태는 저장하지 않는다. */
import { validateGreeting, type Greeting } from './greeting';

export const IJAK_MEMORY_KEY = 'ijak:memory:v1';
export const IJAK_BUOY = 'buoy-keunpulan' as const;
export type TideSlot = 'low' | 'high';
export type FrameRef =
  | { kind: 'sketch'; tide: TideSlot }
  | { kind: 'slot'; vp: typeof IJAK_BUOY; slot: TideSlot }
  | { kind: 'pinned'; id: string; tag: string };
export interface IjakDisplay { left: FrameRef; right: FrameRef }
export type GreetingMemory = Greeting;
export interface IjakMemory {
  schema: 1;
  version: number;
  /** 전체 삭제 세대. 이전 탭의 늦은 쓰기가 삭제 기록을 복원하지 못하게 한다. */
  generation: number;
  greeting: GreetingMemory | null;
  display: IjakDisplay;
}
export type IjakChanges = { greeting?: GreetingMemory | null; display?: IjakDisplay };
export interface IjakWriteResult { ok: boolean; persisted: boolean; memory: IjakMemory }
export interface DecodedIjak { memory: IjakMemory; writable: boolean }

const counter = (v: unknown): number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0;
export const defaultDisplay = (): IjakDisplay => ({
  left: { kind: 'sketch', tide: 'high' }, right: { kind: 'sketch', tide: 'low' },
});
export function defaultIjak(version = 0, generation = 0): IjakMemory {
  return { schema: 1, version, generation, greeting: null, display: defaultDisplay() };
}
const asObject = (raw: unknown): Record<string, unknown> | null =>
  raw !== null && typeof raw === 'object' ? raw as Record<string, unknown> : null;
const isTide = (v: unknown): v is TideSlot => v === 'low' || v === 'high';
export function isTag(v: unknown): v is string {
  return typeof v === 'string' && /^[0-9a-z-]{16,128}$/i.test(v);
}
export function decodeFrame(raw: unknown, fallback: TideSlot): FrameRef {
  const r = asObject(raw);
  if (r) {
    if (r.kind === 'sketch' && isTide(r.tide)) return { kind: 'sketch', tide: r.tide };
    if (r.kind === 'slot' && r.vp === IJAK_BUOY && isTide(r.slot)) return { kind: 'slot', vp: IJAK_BUOY, slot: r.slot };
    if (r.kind === 'pinned' && typeof r.id === 'string' && /^p\d+$/.test(r.id) && isTag(r.tag)) return { kind: 'pinned', id: r.id, tag: r.tag };
  }
  return { kind: 'sketch', tide: fallback };
}
export function decodeDisplay(raw: unknown): IjakDisplay {
  const r = asObject(raw);
  return { left: decodeFrame(r?.left, 'high'), right: decodeFrame(r?.right, 'low') };
}
export function decodeIjak(raw: unknown): DecodedIjak {
  const r = asObject(raw);
  const version = counter(r?.version), generation = counter(r?.generation);
  if (r && r.schema !== 1) {
    // 알 수 없는 새 스키마를 조용히 덮어쓰지 않는다.
    return { memory: defaultIjak(version, generation), writable: !(typeof r.schema === 'number' && r.schema > 1) };
  }
  return {
    memory: { ...defaultIjak(version, generation), greeting: validateGreeting(r?.greeting), display: decodeDisplay(r?.display) },
    writable: version < Number.MAX_SAFE_INTEGER,
  };
}
export function cloneIjak(m: IjakMemory): IjakMemory {
  return {
    ...m,
    greeting: m.greeting ? { ...m.greeting, keys: [...m.greeting.keys], gapsMs: [...m.greeting.gapsMs] } : null,
    display: { left: { ...m.display.left }, right: { ...m.display.right } },
  };
}
const same = <T>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b);
/** CAS 충돌 시에는 독립적인 필드 변경만 병합한다. 전체 삭제 이전의 세대는 무조건 거절한다. */
export function mergeIjak(current: IjakMemory, expected: IjakMemory, changes: IjakChanges): IjakMemory | null {
  if (current.generation !== expected.generation || current.version < expected.version || current.version >= Number.MAX_SAFE_INTEGER) return null;
  if (changes.greeting !== undefined && !same(current.greeting, expected.greeting)) return null;
  if (changes.display !== undefined && !same(current.display, expected.display)) return null;
  const greeting = changes.greeting === undefined ? current.greeting : validateGreeting(changes.greeting);
  if (changes.greeting && !greeting) return null;
  return cloneIjak({
    ...current, version: current.version + 1, greeting,
    display: changes.display === undefined ? current.display : decodeDisplay(changes.display),
  });
}
export function clearedIjak(previous: IjakMemory): IjakMemory {
  return defaultIjak(previous.version < Number.MAX_SAFE_INTEGER ? previous.version + 1 : 0,
    previous.generation < Number.MAX_SAFE_INTEGER ? previous.generation + 1 : 0);
}
