/** Local observation candidates only; the journal owns durable state transitions. */
import type { VisitAct, VisitBerth, VisitFrame } from '../ijak/visit';
import type { SoijakMemory, Target } from './memory';

export const SOIJAK_PIER_ID = 'soijak-pier';
export const SOIJAK_VISIT = {
  departureDistance: 65, departureSeconds: 2, plazaSeconds: .4,
  maxSailingSpeed: 24, maxFrame: .25,
} as const;

type Ticket = Target & { generation: number };
export type VisitRequest = Ticket & { kind: 'away' | 'answer' };
type XZ = { x: number; z: number };
type Candidate = Ticket & { elapsed: number; last: XZ | null };
type Departure = Candidate & { anchor: XZ; last: XZ };

const finitePosition = (p: XZ) => Number.isFinite(p.x) && Number.isFinite(p.z);
const distance = (a: XZ, b: XZ) => Math.hypot(a.x - b.x, a.z - b.z);
const continuousFrame = (dt: number) => Number.isFinite(dt) && dt > 0 && dt <= SOIJAK_VISIT.maxFrame;
const jump = (a: XZ, b: XZ, dt: number) => distance(a, b) >
  SOIJAK_VISIT.maxSailingSpeed * (continuousFrame(dt) ? dt : SOIJAK_VISIT.maxFrame) + .5;
function matches(c: Candidate, memory: SoijakMemory, phase: 'waiting' | 'away'): boolean {
  return memory.generation === c.generation && memory.reply?.phase === phase &&
    memory.reply.cardId === c.cardId && memory.reply.revision === c.revision &&
    memory.cards.some(card => card.id === c.cardId && card.revision === c.revision);
}
function issue(c: Candidate, kind: VisitRequest['kind']): VisitRequest {
  return { kind, generation: c.generation, cardId: c.cardId, revision: c.revision };
}

export class SoijakVisitMachine {
  private departure: Departure | null = null;
  private landing: Candidate | null = null;
  reset(): void { this.departure = null; this.landing = null; }
  /** A pause breaks continuity, but cannot grant a landing or a new origin. */
  pause(): void {
    if (this.departure) this.departure.elapsed = 0;
    if (this.landing) this.landing.elapsed = 0;
  }
  /** Only completed PlaySession actions may start a candidate. */
  act(kind: VisitAct, beforeBerth: VisitBerth | null, afterPierId: string | null,
    memory: SoijakMemory, landedAt?: XZ): void {
    if (!kind) return;
    this.reset();
    const r = memory.reply;
    if (!r || !memory.cards.some(c => c.id === r.cardId && c.revision === r.revision)) return;
    const ticket = { generation: memory.generation, cardId: r.cardId, revision: r.revision, elapsed: 0 };
    if (kind === 'board' && beforeBerth?.pierId === SOIJAK_PIER_ID && r.phase === 'waiting' &&
      finitePosition(beforeBerth.boat)) {
      const position = { ...beforeBerth.boat };
      this.departure = { ...ticket, anchor: position, last: position };
    } else if (kind === 'land' && afterPierId === SOIJAK_PIER_ID && r.phase === 'away' && !memory.pendingLetter) {
      this.landing = { ...ticket, last: landedAt && finitePosition(landedAt) ? { ...landedAt } : null };
    }
  }
  /** A ticket is consumed before being returned; a failed write is never retried per frame. */
  tick(f: VisitFrame, memory: SoijakMemory): VisitRequest | null {
    const d = this.departure;
    const validDt = continuousFrame(f.dt);
    if (d) {
      if (!matches(d, memory, 'waiting') || f.mode !== 'boat' || !finitePosition(f) || jump(d.last, f, f.dt)) {
        this.departure = null;
      } else {
        const previous = d.last;
        d.last = { x: f.x, z: f.z };
        if (!validDt || f.blocked || !f.moving || distance(previous, f) <= 1e-5 ||
          distance(previous, d.anchor) <= SOIJAK_VISIT.departureDistance ||
          distance(f, d.anchor) <= SOIJAK_VISIT.departureDistance) d.elapsed = 0;
        else {
          d.elapsed += f.dt;
          if (d.elapsed + 1e-9 >= SOIJAK_VISIT.departureSeconds) {
            this.departure = null;
            return issue(d, 'away');
          }
        }
      }
    }

    const l = this.landing;
    if (l) {
      // If the single holding slot is occupied at any point this landing cannot
      // deliver; making room later requires the next successful landing.
      if (!matches(l, memory, 'away') || memory.pendingLetter || f.mode !== 'walk' ||
        f.pierId !== SOIJAK_PIER_ID || !finitePosition(f) || (l.last && jump(l.last, f, f.dt))) {
        this.landing = null;
      } else {
        l.last = { x: f.x, z: f.z };
        if (!validDt || f.blocked || !f.ground || !f.inPlaza) l.elapsed = 0;
        else {
          l.elapsed += f.dt;
          if (l.elapsed + 1e-9 >= SOIJAK_VISIT.plazaSeconds) {
            this.landing = null;
            return issue(l, 'answer');
          }
        }
      }
    }
    return null;
  }
}
