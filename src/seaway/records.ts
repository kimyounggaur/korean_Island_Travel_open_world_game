import { deviceStore, type KeyValueStore } from '../settings/settings';
import type { CourseId } from './courses';

export const SEAWAY_DONE_KEY = 'iiv:seaway-done:v1';
export type DoneCourseId = CourseId;
const DONE_ORDER: readonly DoneCourseId[] = ['bar', 'compass', 'ink', 'fog'];
const doneId = (v: unknown): v is DoneCourseId => v === 'bar' || v === 'compass' || v === 'ink' || v === 'fog';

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
  private clearPending = false;

  constructor(storage: KeyValueStore | null = deviceStore()) {
    this.store = storage;
    this.saved = !!storage;
    try { this.seen = parseDone(storage?.getItem(SEAWAY_DONE_KEY) ?? null); }
    catch {
      this.seen = new Set();
      this.saved = false;
    }
  }

  /** Canonical order, not completion order. Refresh persisted records so a
   * second sea open in another tab does not leave a stale book. */
  get ids(): ReadonlySet<DoneCourseId> {
    if (this.saved && this.store) {
      try { this.refresh(); }
      catch { this.saved = false; }
    }
    return new Set(this.ordered());
  }
  get persistent(): boolean { return this.saved; }
  add(id: CourseId): boolean {
    if (!doneId(id)) return this.saved;
    // A second tab may have completed another route or explicitly cleared the book.
    // Merge after a storage failure so unsaved session records are not discarded.
    try { if (this.store && !this.clearPending) this.refresh(); }
    catch {
      this.seen.add(id);
      return this.saved = false;
    }
    this.seen.add(id);
    return this.write();
  }
  clear(): boolean {
    this.seen.clear();
    this.clearPending = true;
    return this.write();
  }
  private ordered(): DoneCourseId[] { return DONE_ORDER.filter(id => this.seen.has(id)); }
  private refresh(): void {
    const disk = parseDone(this.store!.getItem(SEAWAY_DONE_KEY));
    if (this.saved) this.seen.clear();
    for (const id of disk) this.seen.add(id);
  }
  private write(): boolean {
    try {
      if (!this.store) return this.saved = false;
      this.store.setItem(SEAWAY_DONE_KEY, JSON.stringify(this.ordered()));
      this.clearPending = false;
      return this.saved = true;
    } catch { return this.saved = false; }
  }
}
