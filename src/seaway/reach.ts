import type { Stop } from './courses';

export const REACH_SECONDS = .4;

export interface ReachFrame {
  mode: 'boat' | 'walk';
  x: number;
  z: number;
  /** Actual support height under a walking person, not a water-relative position. */
  ground: number;
  water: number;
  mooredPierId: string | null;
  /** Menus, safety warnings, paused gameplay and time skips suppress visits. */
  blocked: boolean;
  /** The walker is standing on a valid support (not a transfer or animation). */
  grounded: boolean;
}

/** This excludes island shores and all raised walking surfaces in the same radius. */
export function atSandbar(stop: Stop, f: ReachFrame): boolean {
  return stop.kind === 'bar' && f.mode === 'walk' && f.grounded &&
    Number.isFinite(f.ground) && f.ground <= (stop.crest ?? -Infinity) + .1 &&
    Math.hypot(f.x - stop.x, f.z - stop.z) <= (stop.radius ?? 0);
}

export function atStop(stop: Stop, f: ReachFrame): boolean {
  if (stop.kind === 'activity' || f.blocked || !Number.isFinite(f.x) || !Number.isFinite(f.z)) return false;
  if (stop.kind === 'berth') return f.mode === 'walk' && !!stop.pierId && f.mooredPierId === stop.pierId;
  if (stop.kind === 'bar') return atSandbar(stop, f);
  const near = Math.hypot(f.x - stop.x, f.z - stop.z) <= (stop.radius ?? 0);
  if (stop.kind === 'boat') return f.mode === 'boat' && near;
  return f.mode === 'walk' && f.grounded && near;
}

/** Require uninterrupted contact. A berth is an actual session mooring, not a distance guess. */
export class ReachTracker {
  private readonly dwell = new Map<string, number>();

  reset(): void { this.dwell.clear(); }

  hit(stop: Stop, f: ReachFrame, dt: number): boolean {
    if (!atStop(stop, f)) {
      this.dwell.delete(stop.id);
      return false;
    }
    if (stop.kind === 'berth') return true;
    const elapsed = (this.dwell.get(stop.id) ?? 0) + (Number.isFinite(dt) && dt > 0 ? dt : 0);
    this.dwell.set(stop.id, elapsed);
    return elapsed + 1e-9 >= REACH_SECONDS;
  }
}
