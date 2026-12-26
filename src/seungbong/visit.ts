/** 저장과 분리한 실제 승하선·연속 이동 판정. 프레임 시간은 바다 시간과 무관하다. */
import { activeSoundCard, playableRecipe, type SeungbongMemory, type SeungbongAction, type SoundPhase } from './memory';
export const SEUNGBONG_PIER_ID = 'seungbong-pier';
export const SEUNGBONG_VISIT = {
  departureDistance: 65, departureSeconds: 2, returnSeconds: .4,
  maxSailingSpeed: 24, maxWalkingSpeed: 6.5, maxFrameSeconds: .25,
} as const;

type XZ = { x: number; z: number };
export type VisitAct = 'land' | 'board' | 'push' | null;
export interface VisitBerth { pierId: string; boat: XZ }
export interface SeungbongVisitFrame extends XZ {
  dt: number;
  mode: 'boat' | 'walk';
  moving: boolean;
  blocked: boolean;
  ground: boolean;
  inReturnSite: boolean;
  pierId: string | null;
  /** 지도 이동, 복구 등 연속 여행으로 인정할 수 없는 위치 전환. */
  relocated?: boolean;
}
type PhaseAction = Extract<SeungbongAction, { type: 'phase' }>;
interface Candidate {
  id: string;
  soundRevision: number;
  generation: number;
  elapsed: number;
  last: XZ | null;
}
interface Departure extends Candidate { anchor: XZ; last: XZ }
const finite = (p: XZ): boolean => Number.isFinite(p.x) && Number.isFinite(p.z);
const distance = (a: XZ, b: XZ): number => Math.hypot(a.x - b.x, a.z - b.z);
const isContinuous = (dt: number): boolean => Number.isFinite(dt) && dt > 0 && dt <= SEUNGBONG_VISIT.maxFrameSeconds;
const position = (p: XZ): XZ => ({ x: p.x, z: p.z });

function matches(c: Candidate, memory: SeungbongMemory, phase: SoundPhase): boolean {
  const active = activeSoundCard(memory);
  return memory.generation === c.generation && !!active && playableRecipe(active.recipe) &&
    active.id === c.id && active.soundRevision === c.soundRevision && active.phase === phase;
}
const action = (c: Candidate, phase: 'away' | 'ready'): PhaseAction => ({ type: 'phase', id: c.id, soundRevision: c.soundRevision, phase });

export class SeungbongVisitMachine {
  private departure: Departure | null = null;
  private landing: Candidate | null = null;

  reset(): void { this.departure = null; this.landing = null; }
  pause(): void {
    if (this.departure) this.departure.elapsed = 0;
    if (this.landing) this.landing.elapsed = 0;
  }
  /** 반드시 성공한 PlaySession.doAct 결과에만 연결한다. */
  act(kind: VisitAct, beforeBerth: VisitBerth | null, afterPierId: string | null, memory: SeungbongMemory): void {
    if (kind !== 'board' && kind !== 'land') return;
    this.reset();
    const c = activeSoundCard(memory);
    if (!c || !playableRecipe(c.recipe)) return;
    const base = { id: c.id, soundRevision: c.soundRevision, generation: memory.generation, elapsed: 0 };
    if (kind === 'board' && beforeBerth?.pierId === SEUNGBONG_PIER_ID && c.phase === 'waiting' && finite(beforeBerth.boat)) {
      this.departure = { ...base, anchor: position(beforeBerth.boat), last: position(beforeBerth.boat) };
    } else if (kind === 'land' && afterPierId === SEUNGBONG_PIER_ID && c.phase === 'away') {
      this.landing = { ...base, last: null };
    }
  }

  /** 반환당 한 번만 전이 요청. 저장 실패 시 컨트롤러가 같은 장의 당시 결과를 재시도할 수 있다. */
  tick(f: SeungbongVisitFrame, memory: SeungbongMemory): PhaseAction | null {
    if (f.relocated || !finite(f)) { this.reset(); return null; }
    const continuous = isContinuous(f.dt);
    const d = this.departure;
    if (d) {
      const previous = d.last;
      const delta = distance(previous, f);
      if (f.mode !== 'boat' || !matches(d, memory, 'waiting') ||
          delta > SEUNGBONG_VISIT.maxSailingSpeed * (continuous ? f.dt : .25) + .5) this.departure = null;
      else {
        d.last = position(f);
        if (!continuous || f.blocked || !f.moving || delta <= 1e-5 ||
            distance(d.anchor, f) <= SEUNGBONG_VISIT.departureDistance ||
            distance(d.anchor, previous) <= SEUNGBONG_VISIT.departureDistance) d.elapsed = 0;
        else {
          d.elapsed += f.dt;
          if (d.elapsed + 1e-9 >= SEUNGBONG_VISIT.departureSeconds) {
            this.departure = null;
            return action(d, 'away');
          }
        }
      }
    }
    const l = this.landing;
    if (l) {
      if (f.mode !== 'walk' || f.pierId !== SEUNGBONG_PIER_ID || !matches(l, memory, 'away') ||
          (l.last !== null && distance(l.last, f) > SEUNGBONG_VISIT.maxWalkingSpeed * (continuous ? f.dt : .25) + .5)) this.landing = null;
      else {
        l.last = position(f);
        if (!continuous || f.blocked || !f.ground || !f.inReturnSite) l.elapsed = 0;
        else {
          l.elapsed += f.dt;
          if (l.elapsed + 1e-9 >= SEUNGBONG_VISIT.returnSeconds) {
            this.landing = null;
            return action(l, 'ready');
          }
        }
      }
    }
    return null;
  }
}
