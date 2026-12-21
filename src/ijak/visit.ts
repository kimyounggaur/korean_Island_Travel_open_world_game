import type { Greeting } from './greeting';

export const IJAK_PIER_ID = 'ijak-pier';
export const IJAK_VISIT = {
  departureDistance: 65,
  departureSeconds: 2,
  plazaSeconds: 0.4,
  // The fastest existing craft is 16.8 m/s. Allow a little numerical margin;
  // discontinuities cannot be treated as valid travel.
  maxSailingSpeed: 24,
} as const;

type XZ = { x: number; z: number };
export type VisitAct = 'land' | 'board' | 'push' | null;
export interface VisitBerth { pierId: string; boat: XZ }
export interface VisitFrame extends XZ {
  /** Actual frame/physics elapsed seconds, never the game clock. */
  dt: number;
  mode: 'boat' | 'walk';
  /** A valid travel movement under normal player controls, from the session. */
  moving: boolean;
  /** Scene lock, warning, skipped time, hidden, or any existing interaction. */
  blocked: boolean;
  ground: boolean;
  inPlaza: boolean;
  pierId: string | null;
}

/** Shared geometry for the greeting and resident requests. Each feature keeps
 * its own timer, revision and durable result. Pauses break the interval without
 * discarding embarkation. Teleports or leaving the boat invalidate it. */
export function departureStep(frame:VisitFrame, anchor:XZ, previous:XZ):'cancel'|'pause'|'advance' {
  if(frame.mode!=='boat'||!Number.isFinite(frame.x)||!Number.isFinite(frame.z))return 'cancel';
  const dt=frame.dt;
  const continuous=Number.isFinite(dt)&&dt>0&&dt<=.25;
  const delta=Math.hypot(frame.x-previous.x,frame.z-previous.z);
  if(delta>IJAK_VISIT.maxSailingSpeed*(continuous?dt:.25)+.5)return 'cancel';
  if(!continuous||frame.blocked||!frame.moving||delta<=1e-5)return 'pause';
  const far=(v:XZ)=>Math.hypot(v.x-anchor.x,v.z-anchor.z)>IJAK_VISIT.departureDistance;
  return far(frame)&&far(previous)?'advance':'pause';
}

export function inReturnPlaza(f:VisitFrame):boolean {
  return f.mode==='walk' && f.pierId===IJAK_PIER_ID && f.ground && f.inPlaza && !f.blocked &&
    Number.isFinite(f.x) && Number.isFinite(f.z) && Number.isFinite(f.dt) && f.dt>0 && f.dt<=.25;
}

interface Departure {
  revision: number;
  anchor: XZ;
  last: XZ;
  elapsed: number;
}
interface Landing {
  revision: number;
  serial: number;
  elapsed: number;
}

/** Only action results from PlaySession and continuous subsequent frames can arm an answer. */
export class VisitMachine {
  private departure: Departure | null = null;
  private landing: Landing | null = null;
  private serial = 0;

  /** This data is session-local. Resets never change the last durable greeting state. */
  reset(): void {
    this.departure = null;
    this.landing = null;
  }

  /** The chart/help may pause frame delivery completely. Keep the candidate,
   * but break its required uninterrupted movement or safe-plaza interval. */
  pause(): void {
    if (this.departure) this.departure.elapsed = 0;
    if (this.landing) this.landing.elapsed = 0;
  }

  act(kind: VisitAct, beforeBerth: VisitBerth | null, afterPierId: string | null, greeting: Greeting | null): void {
    if (kind !== 'board' && kind !== 'land') return;
    this.reset();
    if (!greeting) return;
    if (kind === 'board' && beforeBerth?.pierId === IJAK_PIER_ID && greeting.phase === 'waiting') {
      const pos = { ...beforeBerth.boat };
      if (Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
        this.departure = { revision: greeting.revision, anchor: pos, last: pos, elapsed: 0 };
      }
    } else if (kind === 'land' && afterPierId === IJAK_PIER_ID && greeting.phase === 'away') {
      this.landing = { revision: greeting.revision, serial: ++this.serial, elapsed: 0 };
    }
  }

  /** A return value is a one-time request to atomically commit a new phase.
   * If that write conflicts or fails, the controller keeps the durable value
   * and resets transient candidates. We never retry a consumed trigger. */
  tick(f: VisitFrame, greeting: Greeting | null): 'away' | 'answer' | null {
    const d = this.departure;
    if (d) {
      const step=departureStep(f,d.anchor,d.last);
      if (!greeting || greeting.revision !== d.revision || greeting.phase !== 'waiting' || step==='cancel') {
        this.departure = null;
      } else {
        d.last = { x: f.x, z: f.z };
        d.elapsed = step==='advance' ? d.elapsed+f.dt : 0;
        if (d.elapsed + 1e-9 >= IJAK_VISIT.departureSeconds) {
          this.departure = null;
          return 'away';
        }
      }
    }

    const l = this.landing;
    if (l) {
      if (!greeting || greeting.revision !== l.revision || greeting.phase !== 'away' ||
          f.mode !== 'walk' || f.pierId !== IJAK_PIER_ID) {
        this.landing = null;
      } else if (!inReturnPlaza(f)) {
        l.elapsed = 0;
      } else {
        l.elapsed += f.dt;
        if (l.elapsed + 1e-9 >= IJAK_VISIT.plazaSeconds) {
          this.landing = null;
          return 'answer';
        }
      }
    }
    return null;
  }
}
