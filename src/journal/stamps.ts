/**
 * 도장(발견 기록). 단계 6에서는 메모리에만 둔다. 단계 8에서 같은 모양을 IndexedDB에 저장한다.
 * 같은 id의 도장은 한 번만 찍힌다.
 */
export interface Stamp {
  id: string;
  title: string;
  /** 도장 찍은 때의 게임 안 시각 'HH:MM' */
  clock: string;
  /** 그때 물 높이(m) */
  level: number;
}

export class StampBook {
  private list: Stamp[] = [];
  private listeners: Array<(s: Stamp) => void> = [];

  has(id: string): boolean {
    return this.list.some((s) => s.id === id);
  }

  /** 새로 찍었으면 true, 이미 있으면 false */
  add(s: Stamp): boolean {
    if (!this.applyStored(s)) return false;
    for (const f of this.listeners) f(s);
    return true;
  }

  /** Already committed with a village record. Never enqueue another putStamp. */
  applyStored(s: Stamp): boolean {
    if (this.has(s.id)) return false;
    this.list.push({ ...s });
    return true;
  }

  all(): readonly Stamp[] {
    return this.list;
  }

  /** 저장된 도장을 불러올 때(알림 없이) */
  load(list: readonly Stamp[]): void {
    this.list = list.map((s) => ({ ...s }));
  }

  clear(): void {
    this.list = [];
  }

  /** 도장이 새로 찍힐 때마다 부른다(저장, 배지 표시 등) */
  onAdd(f: (s: Stamp) => void): void {
    this.listeners.push(f);
  }
}
