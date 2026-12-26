import type { ActivityId, Course, Stop, StopId } from './courses';
import { atStop, ReachTracker, type ReachFrame } from './reach';

export type RunStatus = 'idle' | 'going' | 'complete';

/** Session-only voyage. Nothing in this object writes a device record or setting. */
export class SeawayRun {
  private selected: Course | null = null;
  private readonly reached = new Set<StopId>();
  private readonly tracker = new ReachTracker();

  get course(): Course | null { return this.selected; }
  get visited(): ReadonlySet<StopId> { return this.reached; }
  get next(): Stop | null { return this.selected?.stops.find(s => !this.reached.has(s.id)) ?? null; }
  get status(): RunStatus { return this.selected ? (this.next ? 'going' : 'complete') : 'idle'; }
  /** The fog renderer reads the current phase; all progress remains owned by the route. */
  get fogSegment(): 'outbound' | 'return' | null {
    if (this.selected?.id !== 'fog') return null;
    return this.next?.id === 'buoy' ? 'outbound'
      : this.next?.id === 'ijak-pier' ? 'return' : null;
  }
  get borrowCompass(): boolean {
    return this.fogSegment !== null || (this.selected?.rule === 'compass' && this.next?.id === 'soijak-pier');
  }

  select(course: Course, initial?: ReachFrame): Stop[] {
    if (course.stops.length < 2 || (course.region === 'deokjeok' && course.id !== 'ink')) return [];
    this.selected = course;
    return this.reset(initial);
  }

  reset(initial?: ReachFrame): Stop[] {
    this.reached.clear();
    this.tracker.reset();
    // Selecting a fog route while already moored or near the buoy cannot count
    // as a completed live observation or return.
    return initial && this.selected?.id !== 'fog' ? this.mark(s => atStop(s, initial)) : [];
  }

  quit(): void {
    this.selected = null;
    this.reset();
  }

  tick(f: ReachFrame, dt: number): Stop[] {
    if (this.status !== 'going') return [];
    if (f.blocked) {
      this.tracker.reset();
      return [];
    }
    // Only fog is ordered. The original routes still accept out-of-order stops.
    // A berth visit must not be counted in the same frame as the buoy.
    if (this.selected?.id === 'fog') {
      const next = this.next;
      return next ? this.mark(s => s === next && this.tracker.hit(s, f, dt)) : [];
    }
    return this.mark(s => this.tracker.hit(s, f, dt));
  }

  /** Called only after a successful in-session activity, never on proximity,
   * opening a draft panel, or loading an existing record. */
  recordActivity(id: ActivityId): Stop[] {
    if (this.status !== 'going' || this.selected?.id !== 'ink' || this.selected.region !== 'deokjeok') return [];
    return this.mark(s => s.kind === 'activity' && s.id === id);
  }

  private mark(test: (stop: Stop) => boolean): Stop[] {
    const hits: Stop[] = [];
    for (const s of this.selected?.stops ?? []) {
      if (!this.reached.has(s.id) && test(s)) {
        this.reached.add(s.id);
        hits.push(s);
      }
    }
    return hits;
  }
}
