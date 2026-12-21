import { SeamarkGuess, type SeamarkOverlay, type SeamarkSample } from '../play/seamark-guess';
import { MAP_T, SEAMARK_MAP_T as T } from './texts';
import type { SeaMapUi, XZ } from './sea-map';
import './map-sheet-seamark.css';

export type SampleAtPress = () => SeamarkSample | null;
export type PositionShown = (compared: boolean, close: boolean) => void;

export function seamarkMessage({ confirmed, picking, candidate, result }: SeamarkOverlay): string {
  if (picking) return candidate ? T.picked : T.prompt;
  if (!confirmed) return T.missing;
  const [hour, minute] = confirmed.clock.split(':');
  const time = minute ? T.time(hour, minute) : confirmed.clock;
  if (result === 'direct') return T.revealed(time);
  return result ? T.atStart(time) + '\n' + T[result] : T.last(time);
}

/** 핀과 짚기의 입력·초점을 나눈다. 조작을 시작하거나 공개할 때만 표본을 읽는다. */
export class MapSeamarkControls {
  private readonly state = new SeamarkGuess();
  private sample: SampleAtPress = () => null;
  private shown?: PositionShown;
  private readonly panel = document.createElement('div');
  private readonly message = document.createElement('p');
  private readonly start = this.button('mapGuessStart', T.start);
  private readonly compare = this.button('mapGuessCompare', T.compare);
  private readonly direct = this.button('mapReveal', T.direct);
  private readonly cancel = this.button('mapGuessCancel', T.cancel);
  private readonly here = document.querySelector<HTMLButtonElement>('#mapHere')!;
  private readonly pin = document.querySelector<HTMLButtonElement>('#mapPinAdd');
  private readonly legend = document.querySelector<HTMLElement>('#mapLegendPanel .symbol-player')!;
  private readonly guessLegend = document.createElement('li');
  private readonly keyboardHint = document.createElement('p');

  constructor(
    private readonly ui: SeaMapUi,
    private readonly canvas: HTMLCanvasElement,
    private readonly prepare: () => void,
  ) {
    this.panel.id = 'mapGuessControls';
    this.panel.hidden = true;
    this.message.id = 'mapGuessMessage';
    this.message.setAttribute('role', 'status');
    this.message.setAttribute('aria-atomic', 'true');
    const actions = document.createElement('div');
    actions.append(this.start, this.compare, this.direct, this.cancel);
    this.panel.append(this.message, actions);
    document.querySelector('#mapSeaPane .chart-foot')?.prepend(this.panel);
    this.guessLegend.innerHTML = `<b aria-hidden="true">◇</b>${T.guessed}`;
    this.guessLegend.hidden = true;
    this.legend.parentElement?.after(this.guessLegend);
    this.keyboardHint.textContent = T.keyboard;
    this.keyboardHint.hidden = true;
    document.getElementById('mapNote')?.before(this.keyboardHint);

    this.start.onclick = () => {
      if (!this.active || this.state.overlay.picking) return;
      const keepPin = document.getElementById('mapPinKeep');
      if (this.ui.onPlacePin || (keepPin && !keepPin.hidden)) {
        this.message.textContent = T.finishPin;
        this.canvas.focus({ preventScroll: true });
        return;
      }
      this.state.begin(this.sample());
      this.prepare();
      this.paint();
      this.canvas.focus({ preventScroll: true });
    };
    this.compare.onclick = () => {
      if (!this.active || !this.state.overlay.picking) return;
      const result = this.state.compare(this.sample());
      this.paint(!!result);
      if (!result) return;
      this.start.focus({ preventScroll: true });
      this.shown?.(true, result === 'near');
    };
    this.direct.onclick = () => {
      if (!this.active) return;
      const revealed = this.state.reveal(this.sample());
      this.prepare();
      this.paint(revealed);
      if (revealed) this.shown?.(false, false);
    };
    this.cancel.onclick = () => this.dismiss(true);
    ui.onCancelGuess = () => this.dismiss();
    window.addEventListener('blur', () => this.dismiss());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.dismiss(); });
  }

  private button(id: string, name: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = id;
    button.className = 'btn';
    button.textContent = name;
    return button;
  }

  get active(): boolean { return !this.panel.hidden; }

  configure(active: boolean, sample: SampleAtPress, shown: PositionShown): void {
    this.sample = sample;
    this.shown = shown;
    if (this.active === active) {
      if (active && this.state.sync(sample())) this.paint();
      return;
    }
    this.panel.hidden = !active;
    this.here.lastElementChild!.textContent = active ? T.here : MAP_T.chartUi.here;
    this.legend.textContent = active ? '⚓' : '➤';
    this.legend.parentElement!.lastChild!.textContent = active ? T.legend : MAP_T.chartUi.here;
    this.guessLegend.hidden = !active;
    this.keyboardHint.hidden = !active;
    this.reset();
  }

  reset(): void {
    this.state.reset(this.active ? this.sample() : null);
    this.paint();
  }

  dismiss(focus = false): boolean {
    const { picking, result } = this.state.overlay;
    if (!picking && !result) return false;
    this.state.cancel();
    this.paint();
    if (focus) this.start.focus({ preventScroll: true });
    return true;
  }

  private readonly place = (point: XZ | null): void => {
    const chosen = this.state.choose(point && { x: point[0], z: point[1] }, this.sample());
    this.paint();
    if (chosen) this.compare.focus({ preventScroll: true });
    else if (this.state.overlay.picking) this.message.textContent = T.outside;
  };

  private paint(focusResult = false): void {
    const overlay = this.state.overlay;
    const { picking, confirmed, candidate } = overlay;
    this.ui.cancelInteractions();
    this.ui.setSeamark(this.active ? overlay : null, focusResult);
    this.ui.onPlaceGuess = picking ? this.place : undefined;
    this.here.disabled = this.active && !confirmed;
    this.start.hidden = picking;
    this.compare.hidden = !picking;
    this.cancel.hidden = !picking && !candidate;
    this.cancel.textContent = picking ? T.cancel : T.clearLine;
    this.compare.disabled = !candidate;
    this.message.textContent = this.active ? seamarkMessage(overlay) : '';
    if (this.pin) this.pin.disabled = picking;
    this.canvas.classList.toggle('guessing', picking);
    if (picking) this.canvas.setAttribute('aria-description', T.keyboard);
    else if (!this.ui.onPlacePin) this.canvas.removeAttribute('aria-description');
  }
}
