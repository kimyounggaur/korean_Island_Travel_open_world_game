import type { SeaMapUi } from './sea-map';
import { ChartPins, PIN_COLORS, PIN_STYLE, type MapPin, type PinColor } from './chart-pins';
import { CHART_PIN_T as T } from './texts';
import { esc } from './html';
import './chart-pins.css';

const swatch = (color: PinColor) =>
  `<span aria-hidden="true" style="color:${PIN_STYLE[color].hex}">${PIN_STYLE[color].shape}</span> ${T.colors[color]}`;

/** 핀 색 선택, 색별 보기, 단일 삭제. 핀을 꽂는 동안에만 지도 탭을 가로챈다. */
export class MapPinPanel {
  private readonly drawer = document.createElement('details');
  private readonly banner = document.createElement('div');
  private store?: ChartPins;
  private color: PinColor = 'red';
  private filter: PinColor | 'all' = 'all';

  constructor(private readonly ui: SeaMapUi, private readonly canvas: HTMLCanvasElement,
    private readonly update: (pins: readonly MapPin[]) => void, private readonly begin: () => void) {
    const buttons = (action: 'filter' | 'color') => PIN_COLORS.map(color =>
      `<button type="button" class="btn" data-pin-${action}="${color}">${swatch(color)}</button>`).join('');
    this.drawer.id = 'mapPinPanel';
    this.drawer.hidden = true;
    this.drawer.className = 'chart-drawer';
    this.drawer.innerHTML = `<summary>${T.title}</summary>
      <div class="chart-drawer-content">
        <h3 id="pinColorTitle">${T.choose}</h3>
        <div class="pin-choices" role="group" aria-labelledby="pinColorTitle">${buttons('color')}</div>
        <button id="mapPinAdd" type="button" class="btn">${T.newPin}</button>
        <h3 id="pinFilterTitle">${T.filters}</h3>
        <div class="pin-choices" role="group" aria-labelledby="pinFilterTitle">
          <button type="button" class="btn" data-pin-filter="all">${T.all}</button>${buttons('filter')}
        </div>
        <ol id="mapPins" class="inclist"></ol>
        <p id="mapPinsEmpty" hidden>${T.empty}</p>
        <p class="pin-key-help">${T.keyboard}</p>
        <p>${T.local}</p>
      </div>`;
    document.querySelector('#mapSeaPane .chart-drawers')?.prepend(this.drawer);
    this.banner.id = 'mapPinPlacing';
    this.banner.hidden = true;
    this.banner.innerHTML = `<span role="status"></span><button type="button" class="btn">${T.cancel}</button>`;
    canvas.parentElement?.append(this.banner);
    this.banner.querySelector('button')!.onclick = () => this.cancel(true);
    ui.onCancelPlace = () => this.cancel();
    this.drawer.querySelector<HTMLButtonElement>('#mapPinAdd')!.onclick = () => this.place();
    this.drawer.querySelectorAll<HTMLButtonElement>('[data-pin-color]').forEach(b => {
      b.onclick = () => { this.color = b.dataset.pinColor as PinColor; this.paintChoices(); };
    });
    this.drawer.querySelectorAll<HTMLButtonElement>('[data-pin-filter]').forEach(b => {
      b.onclick = () => { this.filter = b.dataset.pinFilter as PinColor | 'all'; this.publish(); };
    });
    document.querySelectorAll<HTMLDetailsElement>('#mapSeaPane .chart-drawer').forEach(d => {
      d.addEventListener('toggle', () => { if (d.open) this.cancel(); });
    });
    window.addEventListener('blur', () => this.cancel());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.cancel(); });
    window.addEventListener('storage', e => {
      if (this.store && (!e.key || e.key.startsWith(this.store.prefix))) {
        this.store.refresh();
        this.publish();
      }
    });
  }

  setRegion(region: string): void {
    if (this.store?.region === region) return;
    this.cancel();
    this.store = new ChartPins(region);
    this.filter = 'all';
    this.drawer.hidden = false;
    this.publish();
  }

  private paintChoices(): void {
    this.drawer.querySelectorAll<HTMLButtonElement>('[data-pin-color],[data-pin-filter]').forEach(b => {
      const {pinColor, pinFilter} = b.dataset;
      b.setAttribute('aria-pressed', String(pinColor ? pinColor === this.color : pinFilter === this.filter));
    });
  }

  private publish(): void {
    const pins = this.store?.visible(this.filter) ?? [];
    this.paintChoices();
    this.drawer.querySelector<HTMLElement>('#mapPinsEmpty')!.hidden = pins.length > 0 || this.filter === 'all';
    this.update(pins);
  }

  private place(): void {
    if (!this.store) return;
    this.drawer.open = false;
    this.begin();
    this.ui.cancelInteractions();
    this.canvas.focus({preventScroll: true});
    const status = this.banner.querySelector('span')!;
    status.textContent = T.placement(T.colors[this.color]);
    this.banner.hidden = false;
    this.canvas.parentElement?.classList.add('pin-mode');
    this.canvas.setAttribute('aria-description', T.keyboard);
    this.ui.onPlacePin = point => {
      if (!point || !this.store) { status.textContent = T.outside; return; }
      const pin = this.store.add(point[0], point[1], this.color);
      if (this.filter !== 'all') this.filter = pin.color;
      this.cancel();
      this.publish();
      this.ui.select('pin', pin.id);
    };
  }

  cancel(focus = false): boolean {
    if (!this.ui.onPlacePin) return false;
    this.ui.onPlacePin = undefined;
    this.ui.cancelInteractions();
    this.banner.hidden = true;
    this.canvas.parentElement?.classList.remove('pin-mode');
    this.canvas.removeAttribute('aria-description');
    if (focus) this.drawer.querySelector('summary')?.focus({preventScroll: true});
    return true;
  }

  showCard(info: HTMLElement, pin: MapPin, name: string): void {
    const current = info.firstElementChild;
    if (current?.getAttribute('data-pin-card') === pin.id && current.textContent === name) return;
    const temporary = this.store?.isTemporary(pin.id) ? `<p>${T.temporary}</p>` : '';
    info.innerHTML = `<h3 data-pin-card="${esc(pin.id)}">${esc(name)}</h3>${temporary}
      <div class="chart-card-actions"><button type="button" class="btn" id="mapPinDelete">${T.remove}</button>
      <button type="button" class="btn" id="mapPinKeep" hidden>${T.cancel}</button></div><p role="status"></p>`;
    const remove = info.querySelector<HTMLButtonElement>('#mapPinDelete')!;
    const keep = info.querySelector<HTMLButtonElement>('#mapPinKeep')!;
    keep.onclick = () => { keep.hidden = true; remove.textContent = T.remove; remove.focus(); };
    remove.onclick = () => {
      if (keep.hidden) { keep.hidden = false; remove.textContent = T.confirm; keep.focus(); return; }
      if (!this.store?.remove(pin.id)) { info.querySelector('p[role]')!.textContent = T.failed; return; }
      this.publish();
      this.drawer.querySelector('summary')?.focus({preventScroll: true});
    };
  }
}
