/** 인천 명부와 분리한 김포 목록·관찰 카드·표식. */
import { NEIGHBOR_TOPICS, type NeighborItem } from '../data/neighbors';
import type { IncheonEls } from './incheon-chart';
import { toPx, type LabelBox, type View } from './chart-view';
import { NeighborCard } from './neighbor-card';
import { esc } from './html';
import { NEIGHBOR_GROUP, neighborCenter, neighborPoints, placeNeighborLabels, shouldSpread, type NeighborPoint } from './neighbor-view';
import { NEIGHBOR_MAP_T as T } from './texts';

const ink = '#554393';

export class NeighborMap {
  readonly points: NeighborPoint[];
  readonly card: NeighborCard;
  readonly panel: HTMLElement;
  readonly buttons = new Map<string, HTMLButtonElement>();
  visible: NeighborPoint[] = [];
  spread = false;
  private choices: { element: HTMLElement; scroll: number; focus: HTMLElement | null; hidden: boolean } | null = null;

  constructor(private readonly els: IncheonEls, readonly items: readonly NeighborItem[], select: (id: string) => void, close: () => void, redraw: () => void) {
    this.points = neighborPoints(items);
    this.card = new NeighborCard(els.info, { externalClose: true, onClose: close, onChange: redraw });
    this.panel = els.info.closest<HTMLElement>('#incSelection') ?? els.info;
    if (!items.length) return;
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.id = 'neighborJump';
    jump.textContent = T.jump(items.length);
    jump.addEventListener('click', () => select(NEIGHBOR_GROUP));
    els.list.parentElement?.prepend(jump);
    els.list.insertAdjacentHTML('afterend', '<h3>' + T.heading(items.length) + '</h3>' + this.list('neighborList'));
    const activate = (event: MouseEvent) => {
      const id = (event.target as HTMLElement)?.closest<HTMLButtonElement>('button[data-neighbor]')?.dataset.neighbor;
      if (id) select(id);
    };
    els.list.parentElement?.querySelector<HTMLElement>('#neighborList')?.addEventListener('click', activate);
    els.info.addEventListener('click', activate);
    if (!this.points.length) return;
    els.legend.insertAdjacentHTML('beforeend', '<li><i class="neighbor-key"></i>' + T.legend + '</li>');
    const labels = document.createElement('div');
    labels.id = 'neighborLabels';
    labels.addEventListener('click', activate);
    els.wrap.append(labels);
    for (const id of [...(this.points.length > 1 ? [NEIGHBOR_GROUP] : []), ...this.points.map(p => p.id)]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.neighbor = id;
      b.style.visibility = 'hidden';
      labels.append(b);
      this.buttons.set(id, b);
    }
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(redraw);
      observer.observe(this.panel);
      for (const b of this.buttons.values()) observer.observe(b);
    }
  }

  private list(id: string): string {
    return '<ol class="inclist" id="' + id + '">' + this.items.map(item =>
      '<li><button type="button" data-neighbor="' + esc(item.id) + '"><span class="nm">' + esc(item.label) +
      '</span><span class="meta small">' + esc(NEIGHBOR_TOPICS[item.topic]) + (item.at ? '' : ' · ' + T.list) + '</span></button></li>',
    ).join('') + '</ol>';
  }

  show(item?: NeighborItem): void {
    this.panel.hidden = false;
    this.panel.classList.add('neighbor-active');
    if (item) {
      const same = this.card.id === item.id;
      this.card.show(item);
      if (!same) {
        this.panel.scrollTop = 0;
        this.els.info.scrollTop = 0;
        this.card.focus();
      }
      return;
    }
    const prev = this.card.id;
    this.card.hide();
    const hint = this.points.length ? T.places(this.points.length, this.items.length) : T.pending;
    this.els.info.innerHTML = '<h3 tabindex="-1">' + T.heading(this.items.length) + '</h3><p>' + hint + '</p>' + this.list('neighborGroup');
    this.panel.scrollTop = 0;
    this.els.info.scrollTop = 0;
    const button = [...this.els.info.querySelectorAll<HTMLButtonElement>('button')].find(b => b.dataset.neighbor === prev);
    if (button) button.focus();
    else this.els.info.querySelector('h3')?.focus({ preventScroll: true });
  }

  get choosing(): boolean { return !!this.choices; }

  choose(options: { id: string; label: string }[], select: (id: string) => void): void {
    const element = document.createElement('section');
    this.choices = { element, scroll: this.panel.scrollTop, focus: document.activeElement as HTMLElement | null, hidden: !!this.panel.hidden };
    element.id = 'neighborCandidates';
    element.innerHTML = '<h3>' + T.choose + '</h3><ul class="inclist">' + options.map(({ id, label }) =>
      '<li><button type="button" data-choice="' + esc(id) + '">' + esc(label) + '</button></li>',
    ).join('') + '</ul>';
    element.addEventListener('click', e => {
      const id = (e.target as HTMLElement)?.closest<HTMLButtonElement>('button[data-choice]')?.dataset.choice;
      if (id) select(id);
    });
    this.els.info.hidden = true;
    this.panel.hidden = false;
    this.panel.append(element);
    this.panel.scrollTop = 0;
    element.querySelector('button')?.focus({ preventScroll: true });
  }

  dismiss(restoreFocus: boolean): boolean {
    if (!this.choices) return false;
    const { element, scroll, focus, hidden } = this.choices;
    this.choices = null;
    element.remove();
    this.els.info.hidden = false;
    this.panel.hidden = hidden;
    this.panel.scrollTop = scroll;
    if (restoreFocus) (focus?.isConnected ? focus : this.els.canvas).focus({ preventScroll: true });
    return true;
  }

  label(id: string): string {
    return this.items.find(item => item.id === id)?.label ?? T.cluster(this.points.length);
  }

  /** 4곳까지의 DOM을 유지하고 좌표·가시성만 바꾼다. 보이는 점만 탭 후보에 남긴다. */
  paint(ctx: CanvasRenderingContext2D, view: View, w: number, h: number, reserved: LabelBox[], protectedDots: LabelBox[], overview: boolean): void {
    const visible = this.points.filter(p => {
      const [x, y] = toPx(view, ...p.at);
      return x >= 0 && y >= 0 && x <= w && y <= h;
    });
    const selected = this.card.id;
    const measure = (points: NeighborPoint[]) => {
      const requests = points.map(p => {
        const button = this.buttons.get(p.id)!;
        const label = p.id === NEIGHBOR_GROUP ? T.cluster(visible.length) : this.label(p.id);
        if (button.textContent !== label) button.textContent = label;
        const suffix = p.id === selected ? T.selected : p.id === NEIGHBOR_GROUP ? T.group : '';
        button.setAttribute('aria-label', suffix ? label + ' · ' + suffix : label);
        if (p.id === selected) button.setAttribute('aria-current', 'true');
        else button.removeAttribute('aria-current');
        const [x, y] = toPx(view, ...p.at);
        return { id: p.id, x, y, w: button.offsetWidth, h: button.offsetHeight };
      });
      requests.sort((a, b) => Number(b.id === selected) - Number(a.id === selected));
      return placeNeighborLabels(requests, w, h, [...reserved, ...protectedDots]);
    };
    const expand = visible.length < 2 || (!overview && shouldSpread(visible, view.k, this.spread));
    let boxes = expand ? measure(visible) : [];
    this.spread = visible.length > 1 && expand && (this.spread || boxes.length === visible.length);
    this.visible = visible.length < 2 || this.spread ? visible : [neighborCenter(visible)];
    if (visible.length > 1 && !this.spread) boxes = measure(this.visible);
    for (const [id, b] of this.buttons) {
      const box = boxes.find(p => p.id === id);
      b.style.visibility = box ? 'visible' : 'hidden';
      if (box) {
        b.style.left = box.x + 'px';
        b.style.top = box.y + 'px';
        reserved.push(box);
      }
    }
    ctx.save();
    for (const p of this.visible) {
      const [x, y] = toPx(view, ...p.at);
      const box = boxes.find(b => b.id === p.id);
      if (box) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(Math.max(box.x, Math.min(x, box.x + box.w)), Math.max(box.y, Math.min(y, box.y + box.h)));
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
      reserved.push({ x: x - 9, y: y - 9, w: 18, h: 18 });
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = ink;
      ctx.strokeStyle = '#fff8ea';
      ctx.lineWidth = p.id === selected ? 2 : 1;
      ctx.fillRect(-5, -5, 10, 10);
      ctx.strokeRect(-5, -5, 10, 10);
      if (p.id === selected) {
        ctx.strokeStyle = ink;
        ctx.strokeRect(-7, -7, 14, 14);
      }
      ctx.restore();
    }
    ctx.restore();
  }
}
