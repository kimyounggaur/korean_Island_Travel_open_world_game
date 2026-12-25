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
  get borrowCompass(): boolean { return this.selected?.rule === 'compass' && this.next?.id === 'soijak-pier'; }

  select(course: Course, initial?: ReachFrame): Stop[] {
    if (course.stops.length < 2 || (course.region === 'deokjeok' && course.id !== 'ink')) return [];
    this.selected = course;
    return this.reset(initial);
  }

  reset(initial?: ReachFrame): Stop[] {
    this.reached.clear();
    this.tracker.reset();
    return initial ? this.mark(s => atStop(s, initial)) : [];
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
