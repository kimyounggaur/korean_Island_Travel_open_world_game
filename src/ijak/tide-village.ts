import type { Camera } from 'three';
import type { Journal } from '../journal/journal';
import type { GameClock } from '../play/clock';
import type { PlaySession } from '../play/session';
import type { IjakScene } from '../render/ijak-scene';
import type { TideModel } from '../tide/model';
import { forecastAt, type TidePhase } from '../tide/reading';
import type { IjakLayout } from './layout';
import type { LoopSpots } from './spots';
import {
  RESIDENTS, ResidentSpeech, placeResident, residentLine, residentTarget,
  type Placements, type ResidentLine, type Speaker,
} from './residents';
import './tide-village.css';

interface TideVillageDeps {
  layout: IjakLayout;
  scene: Pick<IjakScene, 'setTideResidents'>;
  ground(x: number, z: number): number;
  journal: Journal;
  clock: GameClock;
  model: TideModel;
  crest: number;
  camera: Camera;
  spots: LoopSpots;
  blocked(): boolean;
}

/** This status region never owns input or the music reply's lifetime. */
class ResidentBubble {
  private readonly el = document.createElement('aside');
  private readonly avoid = ['ijak-context', 'stick', 'acts', 'keys'].map(id => document.getElementById(id));
  private readonly resize = new ResizeObserver(() => this.position());

  constructor() {
    this.el.id = 'ijak-tide-line';
    this.el.className = 'ijak-reply';
    this.el.hidden = true;
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-live', 'polite');
    this.el.setAttribute('aria-atomic', 'true');
    document.body.append(this.el);
    for (const item of [...this.avoid, document.body, this.el]) if (item) this.resize.observe(item);
  }

  private position(): void {
    if (this.el.hidden) return;
    const line = this.el.getBoundingClientRect();
    let limit = innerHeight;
    for (const item of this.avoid) {
      const box = item?.getBoundingClientRect();
      if (box && box.height && box.right > line.left && box.left < line.right) limit = Math.min(limit, box.top);
    }
    this.el.style.bottom = Math.max(4, Math.min(innerHeight - line.height - 4, innerHeight - limit + 8)) + 'px';
  }

  show(line: ResidentLine): boolean {
    const name = document.createElement('b');
    name.className = 'ijak-speaker';
    name.textContent = RESIDENTS.find(r => r.id === line.speaker)!.name;
    const words = document.createElement('p');
    words.textContent = line.text;
    this.el.replaceChildren(name, words);
    this.el.dataset.speaker = line.speaker;
    this.el.hidden = false;
    this.position();
    if (this.el.getClientRects().length) return true;
    this.hide();
    return false;
  }

  hide(): void { if (!this.el.hidden) this.el.hidden = true; }
  dispose(): void { this.resize.disconnect(); this.el.remove(); }
}

/** Companion to the island controller. Only simulation steps commit poses or speech. */
export class TideVillage {
  private placed: Placements = {};
  private pending: Placements = {};
  private phase?: TidePhase;
  private elapsed = 0;
  private skipping = false;
  private speech = new ResidentSpeech();
  private readonly lastExtra = new Map<Speaker, boolean>();
  private readonly bubble = new ResidentBubble();
  private readonly reply = document.getElementById('ijak-reply');
  private readonly unsubscribe: () => void;
  private readonly visibility = () => { if (document.hidden) this.silence(); };

  constructor(private readonly d: TideVillageDeps) {
    let generation = d.journal.villageMemory.generation;
    this.unsubscribe = d.journal.onChange(() => {
      const current = d.journal.villageMemory.generation;
      if (current === generation) return;
      generation = current;
      this.silence();
      this.lastExtra.clear();
      this.speech = new ResidentSpeech();
    });
    document.addEventListener('visibilitychange', this.visibility);
  }

  tick(p: PlaySession, dt: number, calm: boolean, restActive: boolean, phase: TidePhase): void {
    const { clock, layout, ground, spots, scene, camera } = this.d;
    const hour = clock.hourOfDay(), skip = restActive || clock.skipping;
    const force = this.skipping || this.phase === undefined;
    this.skipping = skip;
    if (!skip || this.phase === undefined) {
      this.phase = phase;
      this.elapsed += Math.min(.1, Math.max(0, dt));
      const placed: Placements = {}, pending: Placements = {};
      for (const { id } of RESIDENTS) {
        const target = residentTarget(layout, spots.residents, ground, id, hour, phase, this.elapsed, calm);
        if (!target) continue;
        const committed = placeResident(this.placed[id], target, p.at, camera.position, force);
        placed[id] = committed;
        if (committed.station !== target.station) pending[id] = target;
      }
      this.placed = placed;
      this.pending = pending;
      scene.setTideResidents(placed);
    }
    const blocked = skip || p.mode !== 'walk' || p.uiLock || p.warnOn || p.missedOpen ||
      document.hidden || this.reply?.hidden === false || this.d.blocked();
    const speaker = this.speech.advance(dt, p.at, this.placed, blocked);
    if (!this.speech.active) this.bubble.hide();
    if (speaker) this.speak(speaker, phase, hour, p.lv);
  }

  private speak(speaker: Speaker, phase: TidePhase, hour: number, water: number): void {
    const { model, clock, crest, journal } = this.d;
    const heard = journal.villageMemory.heard;
    const preferExtra = this.lastExtra.has(speaker) ? !this.lastExtra.get(speaker) : heard.includes(`${speaker}-${phase}`);
    const willExpose = phase === 'ebb' && (speaker === 'yeonok' || speaker === 'haneul') &&
      forecastAt(model, clock.t, crest).exposed;
    const line = residentLine(speaker, phase, hour, clock.t, this.placed, preferExtra, water < crest, willExpose);
    if (!this.bubble.show(line)) return;
    this.speech.shown(line);
    this.lastExtra.set(speaker, line.id === `${speaker}-extra`);
    if (line.id && !heard.includes(line.id)) void journal.updateVillage({ type: 'hearLine', id: line.id });
  }

  silence(): void { this.speech.active = null; this.bubble.hide(); }

  state() {
    const hour = this.d.clock.hourOfDay();
    return { placed: this.placed, pending: this.pending, phase: this.phase,
      dawn: hour >= 4 && hour < 7, speech: this.speech.active };
  }

  reset(): void {
    this.silence();
    this.speech = new ResidentSpeech();
    this.lastExtra.clear();
    this.placed = {};
    this.pending = {};
    this.elapsed = 0;
    this.skipping = false;
    this.phase = undefined;
    this.d.scene.setTideResidents(null);
  }

  dispose(): void {
    this.reset();
    this.unsubscribe();
    this.bubble.dispose();
    document.removeEventListener('visibilitychange', this.visibility);
  }
}
