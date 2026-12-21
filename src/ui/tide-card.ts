import { level, nextCrossing, nextExtreme, rate, springNeap, type TideModel } from '../tide';
import type { GameClock } from '../play/clock';
import { TIDE_T, SAILING_T } from './texts';

const TAU = Math.PI * 2;
const ARR = {
  dn: '<svg viewBox="0 0 24 24"><path d="M12 4v15M6 13l6 6 6-6"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 20V5M6 11l6-6 6 6"/></svg>',
};

/** 물 높이 표시: +1.2 m / −3.4 m (빼기는 '−' 글자, 반올림 뒤 부호 결정) */
export function fmtLevel(v: number): string {
  const r = Math.round(v * 10) / 10;
  return (r < 0 ? '−' : '+') + Math.abs(r).toFixed(1) + ' m';
}

export const compText = (comp: number): string => TIDE_T.comp(comp);

/** 왼쪽 위 '물때 카드'. 0단계 시안의 카드와 같은 모양으로 그린다. */
export class TideCard {
  crest: number | null;
  crestLabel: string;
  showExposure = false;
  private exposure?: { crest: number; at: number; t: number | null };
  private hint: HTMLElement | null = null;

  private updateExposure(clock: GameClock, water: number): void {
    const crest = this.crest;
    if (!this.showExposure || crest === null) {
      if (this.hint) this.hint.hidden = true;
      return;
    }
    if (!this.hint) {
      this.hint = document.createElement('div');
      this.hint.id = 'tideExposure';
      this.el.next.after(this.hint);
    }
    let text = '';
    if (water < crest) text = SAILING_T.exposed;
    else {
      const cache = this.exposure;
      if (!cache || cache.crest !== crest || clock.t < cache.at || clock.t > (cache.t ?? cache.at + 1)) {
        const t = nextCrossing(this.model, clock.t, crest, false);
        this.exposure = { crest, at: clock.t, t: t !== null && level(this.model, t+1/60) < crest ? t : null };
      }
      const t = this.exposure?.t;
      if (t != null) text = SAILING_T.emerges(clock.clockText(t));
    }
    this.hint.hidden = !text;
    if (this.hint.textContent !== text) this.hint.textContent = text;
  }
  private lastDir = 0;
  private readonly el: Record<'num' | 'st' | 'clock' | 'phase' | 'comp' | 'next', HTMLElement>;
  private readonly chart: HTMLCanvasElement;

  constructor(
    private model: TideModel,
    opts: { crest: number | null; crestLabel?: string },
  ) {
    this.crest = opts.crest;
    this.crestLabel = opts.crestLabel ?? TIDE_T.crest;
    const q = (id: string) => document.getElementById(id) as HTMLElement;
    this.el = { num: q('tnum'), st: q('tst'), clock: q('tclock'), phase: q('tphase'), comp: q('tcomp'), next: q('tnext') };
    this.chart = q('tchart') as HTMLCanvasElement;
  }

  setModel(m: TideModel): void {
    this.model = m;
    this.exposure = undefined;
  }

  update(clock: GameClock): void {
    const t = clock.t;
    const m = this.model;
    const lv = level(m, t);
    this.el.num.textContent = fmtLevel(lv);
    const dir = rate(m, t) < 0 ? -1 : 1;
    if (dir !== this.lastDir) {
      this.el.st.innerHTML = dir < 0 ? ARR.dn + TIDE_T.falling : ARR.up + TIDE_T.rising;
      this.lastDir = dir;
    }
    this.el.clock.textContent = clock.clockText();
    this.el.phase.textContent = springNeap(m, t)?.name ?? '';
    this.el.comp.textContent = compText(clock.comp);
    const nl = nextExtreme(m, t, 'low');
    const nh = nextExtreme(m, t, 'high');
    const parts: string[] = [];
    if (nl !== null) parts.push(TIDE_T.nextLow(clock.clockText(nl), fmtLevel(level(m, nl))));
    if (nh !== null) parts.push(TIDE_T.nextHigh(clock.clockText(nh), fmtLevel(level(m, nh))));
    this.el.next.textContent = parts.join(' · ');
    this.updateExposure(clock, lv);
    this.drawChart(t, lv);
  }

  private drawChart(t: number, lv: number): void {
    const tc = this.chart;
    const w = tc.clientWidth;
    const h = tc.clientHeight;
    if (!w || !h) return;
    const d = Math.min(2, devicePixelRatio || 1);
    const rw = Math.round(w * d);
    const rh = Math.round(h * d);
    if (tc.width !== rw || tc.height !== rh) {
      tc.width = rw;
      tc.height = rh;
    }
    const g = tc.getContext('2d');
    if (!g) return;
    const m = this.model;
    const C = this.crest;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, h);
    const t0 = t - 1.5;
    const span = 14;
    const Y = (v: number) => h / 2 - (v / 4.6) * (h / 2 - 3);
    const X = (x: number) => ((x - t0) / span) * w;
    if (C !== null) {
      g.save();
      g.beginPath();
      g.rect(0, Y(C), w, h);
      g.clip();
      g.fillStyle = 'rgba(243,221,176,.45)';
      g.beginPath();
      g.moveTo(0, Y(C));
      for (let i = 0; i <= 80; i++) {
        const tt = t0 + (span * i) / 80;
        g.lineTo(X(tt), Y(Math.min(level(m, tt), C)));
      }
      g.lineTo(w, Y(C));
      g.closePath();
      g.fill();
      g.restore();
      g.setLineDash([3, 3]);
      g.strokeStyle = 'rgba(243,221,176,.8)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, Y(C));
      g.lineTo(w, Y(C));
      g.stroke();
      g.setLineDash([]);
    }
    g.strokeStyle = '#8fe0d6';
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i <= 120; i++) {
      const tt = t0 + (span * i) / 120;
      const x = X(tt);
      const y = Y(level(m, tt));
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
    const nx = X(t);
    g.strokeStyle = 'rgba(255,248,234,.7)';
    g.beginPath();
    g.moveTo(nx, 0);
    g.lineTo(nx, h);
    g.stroke();
    g.fillStyle = '#ff6a3d';
    g.beginPath();
    g.arc(nx, Y(lv), 4, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,248,234,.85)';
    g.font = '10px "IBM Plex Sans KR",sans-serif';
    g.textAlign = 'right';
    if (C !== null) g.fillText(this.crestLabel, w - 2, Math.max(11, Y(C) - 3));
    g.textAlign = 'start';
  }
}
