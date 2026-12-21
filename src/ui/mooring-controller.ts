import type { Mooring, PlaySession } from '../play/session';
import type { GameClock } from '../play/clock';
import type { MooringSlack } from '../play/mooring-hands';
import { MooringWater } from '../play/mooring-water';
import type { TideModel } from '../tide/model';
import { MOORING_T as T } from './texts';
import './mooring-shell.css';

export type MooringEvent =
  | { type: 'MOORING_FINISHED'; mooringId: number; pierId: string; landedAt: number;
      rate: number; method: 'manual' | 'default'; slack: MooringSlack | null }
  | { type: 'PRACTICE_FINISHED'; mentor: 'doyun' | 'training' };

interface Dependencies {
  model: TideModel;
  clock: Pick<GameClock, 't' | 'skipping'>;
  play: () => PlaySession | null | undefined;
  calm: () => boolean;
  quick?: () => boolean;
  doyunVisible?: () => boolean;
  syncLocks: () => void;
  toast: (message: string) => void;
  finish: (event: MooringEvent) => void;
}
interface Stay {
  id: number;
  mooring: Mooring;
  water: MooringWater;
  chosen: MooringSlack | null;
}
interface Opening {
  stay: Stay | null;
  mooring: Mooring | null;
  dialog: HTMLDialogElement;
  lesson: boolean;
  closed?: () => void;
  origin: HTMLElement | null;
  dispose?: () => void;
  closing: boolean;
}
const piers = new Set(['ijak-pier', 'soijak-pier', 'seungbong-pier', 'practice-pier']);

// A key held through dialog removal must not activate the restored focus.
function consumeUntilRelease(code: string): void {
  const lifetime = new AbortController();
  const options = {capture:true, signal:lifetime.signal};
  window.addEventListener('keydown', e => {
    if (code !== e.code) return;
    if (!e.repeat) { lifetime.abort(); return; }
    e.preventDefault();
    e.stopImmediatePropagation();
  }, options);
  window.addEventListener('keyup', e => {if (code === e.code) lifetime.abort();}, options);
  // Capture would also catch the button losing focus when the dialog closes.
  window.addEventListener('blur', () => lifetime.abort(), {signal:lifetime.signal});
}

// Some mobile browsers suppress the first compatibility click after a circular
// drag. End a single, stationary button tap here and cancel that synthetic click.
function wireTaps(dialog: HTMLDialogElement): void {
  let tap: {button:HTMLButtonElement; x:number; y:number} | null = null;
  dialog.addEventListener('touchstart', e => {
    const button = e.target instanceof Element ? e.target.closest('button') : null;
    const t = e.touches[0];
    tap = button && e.touches.length === 1 ? {button, x:t.clientX, y:t.clientY} : null;
  }, {passive:true});
  dialog.addEventListener('touchcancel', () => { tap = null; });
  dialog.addEventListener('touchend', e => {
    const pending = tap;
    tap = null;
    if (!pending || e.touches.length || !e.cancelable) return;
    e.preventDefault();
    const t = e.changedTouches[0];
    if (!t || Math.hypot(t.clientX-pending.x,t.clientY-pending.y) > 14) return;
    if (pending.button.contains(document.elementFromPoint(t.clientX,t.clientY))) pending.button.click();
  }, {passive:false});
}

export class MooringController {
  private serial = 0;
  private stay: Stay | null = null;
  private active: Opening | null = null;
  private discardFrame = false;

  constructor(private readonly d: Dependencies) {}

  get isOpen(): boolean { return this.active !== null; }
  get slack(): MooringSlack | null {
    return this.stay?.water.appearance(this.stay.chosen) ?? null;
  }

  /** Invoke synchronously after a confirmed land action. Never force a transfer. */
  land(): boolean {
    const p = this.d.play(), m = p?.mooring;
    if (!p || !m || m === this.stay?.mooring || this.isOpen || p.mode !== 'walk' ||
        !m.berth.enabled || !piers.has(m.berth.pierId) || p.walkSupport.kind !== 'deck' ||
        p.walkSupport.pierId !== m.berth.pierId || p.uiLock || p.warnOn || p.missedOpen ||
        this.d.clock.skipping) return false;
    this.stay = {id: ++this.serial, mooring:m, chosen:null, water:new MooringWater(this.d.model,m.landedAt)};
    return this.open(this.stay);
  }
  lesson(onClose?: () => void): boolean {
    const p = this.d.play();
    if (!p || this.isOpen || p.mode !== 'walk' || p.uiLock || p.warnOn || p.missedOpen ||
        this.d.clock.skipping || this.d.doyunVisible?.() === false) return false;
    return this.open(null, onClose);
  }
  private valid(a: Opening): boolean {
    const p = this.d.play();
    return p?.mode === 'walk' && p.mooring === a.mooring &&
      (a.lesson ? this.d.doyunVisible?.() !== false : this.stay === a.stay);
  }
  pauseFrame(): boolean {
    const a = this.active;
    if (a) {
      const p = this.d.play();
      if (!p || !this.valid(a)) this.complete(a, null, true);
      else if (p.warnOn || p.missedOpen || this.d.clock.skipping) this.complete(a, null);
      return true;
    }
    if (!this.discardFrame) return false;
    this.discardFrame = false;
    return true;
  }
  tick(): void {
    const s = this.stay;
    if (!s || this.isOpen) return;
    const p = this.d.play();
    if (!p || s.mooring !== p.mooring || p.mode !== 'walk') { this.reset(); return; }
    s.water.advance(this.d.clock.t);
    if (s.chosen !== 'tight' || !s.water.dropped || p.warnOn || p.missedOpen || p.uiLock || this.d.clock.skipping) return;
    // Opposite ladders are closer together than BOARD_R. Use the same side
    // test as boarding, including when water is still too shallow to board.
    const {pierId} = s.mooring.berth;
    const assessment = p.pierAssessment();
    const near = assessment?.berth === s.mooring.berth && assessment.reason !== 'align' && assessment.reason !== 'locked';
    if (s.water.takeNotice(s.chosen,near)) this.d.toast(pierId === 'ijak-pier' && this.d.doyunVisible?.() ? T.doyun : T.loosened);
  }

  /** Invalidate the request before a late import or click can touch the next berth. */
  reset(): void {
    this.stay = null;
    this.discardFrame = false;
    if (this.active) this.complete(this.active, null, true);
  }

  private open(stay: Stay | null, closed?: () => void): boolean {
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = document.createElement('dialog');
    const a: Opening = {stay, mooring:this.d.play()?.mooring ?? null, dialog, lesson:!stay, origin, closed, closing:false};
    this.active = a;
    this.d.syncLocks();
    const header = document.createElement('header');
    const title = document.createElement('h2');
    const skip = document.createElement('button');
    const close = document.createElement('button');
    const body = document.createElement('div');
    const note = document.createElement('footer');
    dialog.id = 'mooringPanel';
    dialog.dataset.step = 'loading';
    title.textContent = stay ? T.title : T.lesson;
    title.id = 'mooringTitle';
    dialog.setAttribute('aria-labelledby',title.id);
    close.type = skip.type = 'button';
    close.className = 'mh-close';
    close.textContent = '×';
    close.setAttribute('aria-label', T.close);
    skip.className = 'mh-skip';
    skip.textContent = stay ? T.skip : T.quit;
    body.className = 'mh-body';
    body.textContent = T.loading;
    note.textContent = T.note;
    header.append(title,skip,close);
    dialog.append(header,body,note);
    const cancel = () => this.complete(a,null);
    close.onclick = skip.onclick = cancel;
    dialog.oncancel = e => { e.preventDefault(); cancel(); };
    dialog.onclose = cancel;
    dialog.onkeydown = e => {
      e.stopPropagation();
      if (['Enter','NumpadEnter','Space','Escape'].includes(e.code)) {
        if (e.repeat) e.preventDefault();
        else consumeUntilRelease(e.code);
      }
      if (e.key === 'Escape') { e.preventDefault(); if (!e.repeat) cancel(); }
      if (e.key === 'Tab') {
        const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:enabled')).filter(b => b.offsetWidth > 0);
        const next = buttons.indexOf(document.activeElement as HTMLButtonElement) + (e.shiftKey ? -1 : 1);
        if (next < 0 || next >= buttons.length) {
          e.preventDefault();
          buttons[next < 0 ? buttons.length-1 : 0]?.focus();
        }
      }
    };
    wireTaps(dialog);
    dialog.addEventListener('click',e => e.stopPropagation());
    document.body.append(dialog);
    try {
      dialog.showModal();
      skip.focus({preventScroll:true});
    } catch {
      // A rejected opening is resumed by the caller of lesson().
      a.closed = undefined;
      cancel();
      return false;
    }
    void import('./mooring-panel').then(({mountHands}) => {
      if (this.active !== a || a.closing) return;
      if (!dialog.open || !this.valid(a)) { cancel(); return; }
      a.dispose = mountHands({
        dialog, body, lesson: a.lesson, calm: this.d.calm(),
        quick: !!stay && stay.mooring.berth.pierId !== 'practice-pier' && !!this.d.quick?.(),
        velocity: stay?.water.velocity ?? NaN,
        done: value => this.complete(a, value),
      });
    }).catch(cancel);
    return true;
  }

  private complete(a: Opening, value: MooringSlack | 'lesson' | null, invalidated = false): void {
    if (a !== this.active || a.closing) return;
    a.closing = true;
    a.dialog.dataset.step = 'closing';
    const s = a.stay;
    invalidated ||= !this.valid(a);
    if (this.stay?.mooring !== this.d.play()?.mooring) this.stay = null;
    try {
      if (invalidated) return;
      if (s) {
        const pierId = s.mooring.berth.pierId;
        const slack = value === 'lesson' ? null : value;
        s.chosen = slack;
        if (pierId === 'practice-pier') {
          if (slack) this.d.finish({type:'PRACTICE_FINISHED',mentor:'training'});
        } else this.d.finish({type:'MOORING_FINISHED',mooringId:s.id,pierId,landedAt:s.mooring.landedAt,
          rate:s.water.velocity,method:slack ? 'manual' : 'default',slack});
        this.d.toast(slack ? T.finished : T.left);
      } else if (value === 'lesson') {
        this.d.finish({type:'PRACTICE_FINISHED',mentor:'doyun'});
        this.d.toast(T.learned);
      }
    } finally {
      a.dispose?.();
      a.dialog.onclose = null;
      if (a.dialog.open) a.dialog.close();
      a.dialog.remove();
      this.active = null;
      this.discardFrame = true;
      this.d.syncLocks();
      if (!invalidated) {
        a.closed?.();
        if (!document.querySelector('dialog[open]')) {
          const target = a.origin && a.origin !== document.body && a.origin.getClientRects().length &&
            !a.origin.matches(':disabled') ? a.origin : document.getElementById('bMap');
          target?.focus({preventScroll:true});
        }
      }
    }
  }
}
