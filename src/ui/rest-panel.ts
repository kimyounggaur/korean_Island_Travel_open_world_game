import type { RestChoice, RestKind, RestMenu } from '../ijak/rest';
import type { GameClock } from '../play/clock';
import {FOG_T} from './texts';
import { REST_T as T } from './texts';
import { fmtLevel } from './tide-card';
import './rest.css';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, id = '', text = '') {
  const el = document.createElement(tag);
  if (id) el.id = id;
  if (text) el.textContent = text;
  return el;
}

/** Keep rest controls outside the context action row, which can be reconstructed during a frame. */
export class RestPanel {
  private readonly dialog = element('dialog', 'rest-dialog');
  private readonly options = element('div', 'rest-options');
  private readonly now = element('p', 'rest-now');
  private readonly notice = element('p', 'rest-notice');
  private readonly strip = element('div', 'rest-strip');
  private readonly stop = element('button', 'rest-stop', T.stop);
  private readonly caption = element('span', 'rest-caption');
  private readonly fade = element('div', 'rest-fade');
  private readonly cycles = element('span');
  private readonly close = element('button', 'rest-close', T.close);
  private origin: HTMLElement | null = null;

  constructor(
    private readonly clock: GameClock,
    private readonly select: (kind: RestKind) => void,
    cancel: () => void,
  ) {
    this.dialog.setAttribute('aria-labelledby', 'rest-title');
    this.dialog.setAttribute('aria-describedby', this.now.id);
    const header = element('header');
    header.append(element('h2', 'rest-title', T.title), this.close);
    this.notice.setAttribute('role', 'status');
    this.dialog.append(header, this.now, this.notice, this.options);
    this.close.type = this.stop.type = 'button';
    this.close.onclick = this.stop.onclick = cancel;
    this.dialog.oncancel = event => { event.preventDefault(); cancel(); };
    this.dialog.onclick = e => {
      if (e.target !== this.dialog) return;
      const r = this.dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) cancel();
    };
    this.strip.hidden = this.fade.hidden = true;
    this.caption.setAttribute('role', 'status');
    this.strip.append(this.caption, this.stop);
    this.cycles.setAttribute('role', 'status');
    this.fade.append(this.cycles);
    document.body.append(this.dialog, this.fade, this.strip);
  }

  private option(c: RestChoice): HTMLButtonElement {
    const button = element('button');
    button.type = 'button';
    button.dataset.restKind = c.kind;
    button.disabled = !c.enabled;
    const title = element('strong');
    if (c.kind === 'fog') {
      title.textContent = c.target === null ? FOG_T.wait : FOG_T.waitAt(this.clock.clockText(c.target));
      button.append(title, element('span', '', FOG_T.restNote));
      if (c.water !== undefined) button.append(element('span', '', T.level(fmtLevel(c.water))));
      if (c.boat) button.append(element('span', '', T.boat[c.boat]));
      button.onclick = () => this.select(c.kind);
      return button;
    }
    if (c.target !== null) title.textContent = T.until(c.kind, this.clock.clockText(c.target));
    button.append(title);
    const line = (s: string) => button.append(element('span', '', s));
    if (c.kind === 'board') line(T.board(T.span(c.minutes!)));
    else if (c.target === null) title.textContent = T.missing[c.kind];
    else {
      if (!c.enabled) line(T.soon[c.kind]);
      line(T.level(fmtLevel(c.water!)));
      if (c.kind === 'low') line(c.exposed ? T.exposed : T.submerged);
      if (c.boat) line(T.boat[c.boat]);
      if (c.neapHint) line(T.neap);
    }
    button.onclick = () => this.select(c.kind);
    return button;
  }

  show(menu: RestMenu, now: string): void {
    const refresh = this.dialog.open;
    this.options.replaceChildren(...menu.choices.map(c => this.option(c)));
    if (menu.shortWindow) {
      const { start, minutes } = menu.shortWindow;
      this.options.append(element('p', 'rest-short', T.shortWindow(this.clock.clockText(start), T.span(minutes))));
    }
    this.now.textContent = now;
    this.notice.textContent = refresh ? T.changed : '';
    if (!refresh) {
      this.origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.dialog.showModal();
    }
    this.dialog.scrollTop = 0;
    this.close.focus({ preventScroll: true });
  }

  closeMenu(): void { this.dialog.close(); }

  frame(caption: string, opacity: number, count: number | null): void {
    if (this.strip.hidden) {
      document.body.classList.add('rest-active');
      this.strip.hidden = false;
      this.stop.focus({ preventScroll: true });
    }
    if (this.caption.textContent !== caption) this.caption.textContent = caption;
    this.fade.hidden = opacity <= 0;
    this.fade.style.opacity = String(opacity);
    const message = count === null ? '' : T.cycles(count);
    if (this.cycles.textContent !== message) this.cycles.textContent = message;
  }

  hide(): void {
    this.closeMenu();
    document.body.classList.remove('rest-active');
    this.fade.hidden = this.strip.hidden = true;
    this.cycles.textContent = '';
    this.fade.style.opacity = '0';
    const origin = this.origin?.isConnected ? this.origin :
      document.querySelector<HTMLElement>('#ijak-context [data-action="rest"]');
    origin?.focus({ preventScroll: true });
    this.origin = null;
  }

  dispose(): void {
    this.dialog.remove();
    this.fade.remove();
    this.strip.remove();
  }
}
