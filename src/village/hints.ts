import type { IjakLayout } from '../ijak/layout';
import { noteIds, noteTargets, type HintId } from '../journal/record-box';
import type { MapHint } from '../ui/sea-map';
import { VILLAGE_T as T } from '../ui/texts';
import { hintCards, hintName, isZone, noteAuthor, noteText, revealed, type VillageContext } from './notes';

export type Point = { x:number; z:number };
export interface HintTarget extends Point {
  id: HintId;
  mode: 'walk'|'boat';
  radius: number;
}

export function makeTargets(layout: IjakLayout | null, viewpoints: readonly (Point & {id:string})[]): Map<HintId,HintTarget> {
  const targets = new Map<HintId,HintTarget>();
  for (const id of new Set(noteIds.map(n => noteTargets[n]))) {
    const zone = isZone(id) ? layout?.zones[id] : null;
    const p = isZone(id) ? zone : viewpoints.find(v => v.id === id);
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const buoy = id === 'buoy-keunpulan';
    const radius = zone ? zone.radius + 2 : buoy ? 14 : 12;
    if (!Number.isFinite(radius) || radius <= 0) continue;
    targets.set(id, {id, x:p.x, z:p.z, radius, mode:buoy ? 'boat' : 'walk'});
  }
  return targets;
}

export function visibleHints(context: VillageContext, targets: ReadonlyMap<HintId,HintTarget>): MapHint[] {
  const hints: MapHint[] = [];
  for (const [id, ids] of revealed(context)) {
    const p = targets.get(id);
    if (!p) continue;
    const visited = context.memory.hints[id] === 'visited';
    const clue = isZone(id) ? T.clues[id] : '';
    hints.push({
      id, x:p.x, z:p.z, visited, spot:!isZone(id), cardId:hintCards[id],
      name: visited || !isZone(id) ? hintName(id) : clue,
      clue, notes:ids.map(n => ({author:noteAuthor(n),body:noteText(n)})),
    });
  }
  return hints;
}

export function inside(at: Point, p: HintTarget): boolean {
  return Math.hypot(at.x - p.x, at.z - p.z) <= p.radius;
}

export interface Sample extends Point {
  mode:'walk'|'boat';
  ground:boolean;
  blocked:boolean;
}

/** Timers advance once per active frame, never once per physics substep. */
export class Dwell {
  private timers = new Map<HintId,number>();
  private leaveFirst = new Set<HintId>();
  private pending = new Set<HintId>();
  private previous: Sample | null = null;

  open(p: HintTarget, at?: Point): void {
    this.timers.delete(p.id);
    if (at && inside(at,p)) this.leaveFirst.add(p.id);
  }
  resolve(id: HintId, ok: boolean): void {
    this.pending.delete(id);
    // A failed transaction is retried after a new visit, not every 400ms.
    if (!ok) this.leaveFirst.add(id);
  }
  reset(): void {
    this.previous = null;
    this.timers.clear(); this.leaveFirst.clear(); this.pending.clear();
  }
  tick(at: Sample, dt: number, open: readonly HintTarget[]): HintId[] {
    const prev = this.previous;
    this.previous = {...at};
    const jump = prev && Math.hypot(prev.x-at.x,prev.z-at.z) > (at.mode === 'walk' ? 6 : 25)*dt + 0.1;
    if (at.blocked || !(dt > 0 && dt <= .25) || jump || (prev && prev.mode !== at.mode)) {
      this.timers.clear();
      if (jump) for (const p of open) if (inside(at,p)) this.leaveFirst.add(p.id);
      return [];
    }
    const due: HintId[] = [];
    for (const p of open) {
      const id = p.id;
      if (!inside(at,p)) {
        this.timers.delete(id);
        this.leaveFirst.delete(id);
        continue;
      }
      if (this.leaveFirst.has(id) || this.pending.has(id) || p.mode !== at.mode || (p.mode === 'walk' && !at.ground)) {
        this.timers.delete(id);
        continue;
      }
      // Only count the time spent inside the circle on the entry segment.
      let step = dt;
      if (prev && !prev.blocked && !inside(prev,p)) {
        const dx = prev.x - at.x, dz = prev.z - at.z;
        const x = at.x-p.x, z = at.z-p.z;
        const a = dx*dx + dz*dz, b = dx*x + dz*z, c = x*x + z*z - p.radius*p.radius;
        step *= a > 0 ? Math.max(0, Math.min(1, (-b + Math.sqrt(Math.max(0,b*b-a*c))) / a)) : 0;
      }
      const elapsed = (this.timers.get(id) ?? 0) + step;
      if (elapsed + 1e-9 >= .4) {
        this.timers.delete(id);
        this.pending.add(id);
        due.push(id);
      } else this.timers.set(id,elapsed);
    }
    return due;
  }
}
