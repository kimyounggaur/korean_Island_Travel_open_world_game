/** 개인 핀은 항해록 삭제와 별개로 선택한 하나만 지운다. 각 탭에서 서로 다른 핀을 써도 덮어쓰지 않는다. */
export const PIN_COLORS = ['red', 'blue', 'green'] as const;
export type PinColor = typeof PIN_COLORS[number];
export const PIN_STYLE = {
  red: { hex: '#a13932', shape: '●' },
  blue: { hex: '#225588', shape: '◆' },
  green: { hex: '#176449', shape: '▲' },
} as const;
export interface MapPin {
  id: string;
  region: string;
  x: number;
  z: number;
  color: PinColor;
}

function device(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

export class ChartPins {
  readonly prefix: string;
  private readonly records = new Map<string, MapPin>();
  private readonly temporary = new Set<string>();
  constructor(readonly region: string, private readonly storage = device()) {
    this.prefix = `iiv:chart-pin:v1:${encodeURIComponent(region)}:`;
    this.refresh();
  }

  refresh(): void {
    if (!this.storage) return;
    const incoming = new Map<string, MapPin>();
    try {
      for (let i = 0; i < this.storage.length; i++) {
        const key = this.storage.key(i);
        if (!key?.startsWith(this.prefix)) continue;
        const raw = this.storage.getItem(key);
        if (!raw) continue;
        let p: MapPin;
        try { p = JSON.parse(raw); } catch { continue; }
        if (p?.region === this.region && typeof p.id === 'string' && /^pin-[a-z0-9-]+$/.test(p.id) &&
          key === this.prefix + p.id && PIN_COLORS.includes(p.color) && Number.isFinite(p.x) && Number.isFinite(p.z)) {
          incoming.set(p.id, p);
        }
      }
    } catch { return; }
    for (const id of this.records.keys()) if (!this.temporary.has(id)) this.records.delete(id);
    incoming.forEach((p, id) => this.records.set(id, p));
  }

  visible(color: PinColor | 'all'): MapPin[] {
    return Array.from(this.records.values()).filter(p => color === 'all' || p.color === color)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  isTemporary(id: string): boolean { return this.temporary.has(id); }

  add(x: number, z: number, color: PinColor): MapPin {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !PIN_COLORS.includes(color)) throw new RangeError('invalid pin');
    const id = `pin-${Date.now().toString(36)}-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
    const pin = { id, region: this.region, x, z, color };
    this.records.set(id, pin);
    if (this.storage) {
      try { this.storage.setItem(this.prefix + id, JSON.stringify(pin)); return pin; } catch { /* 기기 저장 불가 */ }
    }
    this.temporary.add(id);
    return pin;
  }

  remove(id: string): boolean {
    if (!this.records.has(id)) return false;
    if (!this.temporary.delete(id)) {
      try { this.storage?.removeItem(this.prefix + id); } catch { return false; }
    }
    return this.records.delete(id);
  }
}
