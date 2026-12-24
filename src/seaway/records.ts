import { deviceStore, type KeyValueStore } from '../settings/settings';
import type { CourseId } from './courses';

export const SEAWAY_DONE_KEY = 'iiv:seaway-done:v1';
export type DoneCourseId = Exclude<CourseId, 'ink'>;
const doneId = (v: unknown): v is DoneCourseId => v === 'bar' || v === 'compass';

export function parseDone(raw: string | null): Set<DoneCourseId> {
  try {
    const o: unknown = raw === null ? [] : JSON.parse(raw);
    return new Set(Array.isArray(o) ? o.filter(doneId) : []);
  } catch { return new Set(); }
}

/** Completed course identifiers only. Failed storage leaves a functioning in-session book. */
export class SeawayRecords {
  private readonly seen: Set<DoneCourseId>;
  private readonly store: KeyValueStore | null;
  private saved: boolean;

  constructor(storage: KeyValueStore | null = deviceStore()) {
    this.store = storage;
    this.saved = !!storage;
    try { this.seen = parseDone(storage?.getItem(SEAWAY_DONE_KEY) ?? null); }
    catch {
      this.seen = new Set();
      this.saved = false;
    }
  }

  /** Canonical order, not completion order. */
  get ids(): ReadonlySet<DoneCourseId> { return new Set((['bar','compass'] as const).filter(id => this.seen.has(id))); }
  get persistent(): boolean { return this.saved; }
  add(id: CourseId): boolean {
    if (!doneId(id)) return this.saved;
    this.seen.add(id);
    return this.write();
  }
  clear(): boolean {
    this.seen.clear();
    return this.write();
  }
  private write(): boolean {
    try {
      if (!this.store) return this.saved = false;
      this.store.setItem(SEAWAY_DONE_KEY, JSON.stringify([...this.ids]));
      return this.saved = true;
    } catch { return this.saved = false; }
  }
}
