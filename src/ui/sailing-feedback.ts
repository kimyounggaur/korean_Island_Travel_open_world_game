import type { Journal } from '../journal/journal';
import type { SeamanshipDelta, Skill } from '../journal/seamanship';
import type { SailingFeatures } from '../play/sailing-features';
import type { IjakController } from '../ijak/controller';
import type { Toaster } from './toast';
import { SAILING_T as T } from './texts';

/** One short message per burst of facts. A resident speaks only after a successful
 * claim in the same generation. There is no count or uncompleted-deed list in the HUD. */
export class SailingFeedback {
  private memory;
  private pending?: { text: string; until: number; ready: number; promoted: boolean };
  private speaking = false;
  private lifecycle = 0;
  private active: string | null = null;
  private temporary = false;
  constructor(private journal: Journal, private toast: Toaster, private features: SailingFeatures,
    private allowed: () => boolean, private village: () => IjakController | undefined) {
    this.memory = journal.seamanship;
    journal.onChange(() => {
      const next = journal.seamanship;
      if (next.generation !== this.memory.generation) this.reset(true);
      this.memory = next;
    });
  }
  knows(skill: Skill): boolean {
    const level = this.memory.best[skill];
    return level === 'fluent' || level === 'familiar';
  }
  reset(removed = false): void {
    this.lifecycle++;
    this.pending = undefined;
    if (removed && this.active && document.getElementById('toast')?.textContent === this.active) this.toast.clear();
    this.active = null;
  }
  persist = (delta: SeamanshipDelta): void => {
    const token = this.lifecycle;
    void this.journal.updateSeamanship(delta).then(result => {
      if (!result.ok || result.memory.generation !== this.journal.seamanshipGeneration || token !== this.lifecycle) return;
      if (!result.changed) return;
      const now = performance.now();
      const skill = result.promoted.find(k => result.memory.best[k] !== 'learning');
      let text = skill ? T.gain(T.skill[skill], result.memory.best[skill] === 'fluent') : T.entry;
      const hasNotes = !!delta.notes && Object.keys(delta.notes).length > 0;
      if (result.temporary && !this.temporary) {
        text = T.temporary;
        this.temporary = true;
      } else if (!result.added.length && !hasNotes) return;
      else if (!skill && this.pending?.promoted) text = this.pending.text;
      this.pending = {text, ready:now+650, until:now+15000, promoted:!!skill || !!this.pending?.promoted};
    }).catch(() => { if (this.allowed()) this.toast.showIfIdle(T.temporary); });
  };
  tick(): void {
    const now = performance.now();
    if (this.pending && now > this.pending.until) this.pending = undefined;
    if (!this.allowed() || this.toast.busy || this.toast.waiting || this.speaking) return;
    if (this.pending) {
      if (now < this.pending.ready) return;
      this.active = this.pending.text;
      this.toast.showIfIdle(this.active);
      this.pending = undefined;
      return;
    }
    const scene = this.village();
    if (!this.journal.seamanshipWritable || !scene || !this.features.residentsAvailable) return;
    for (const skill of ['dock','tide','nav','rope'] as const) {
      if (!this.knows(skill) || (skill === 'nav' && !this.features.seamarkAvailable)
          || (skill === 'rope' && !this.features.mooringAvailable)) continue;
      const level = this.memory.best[skill];
      const id = 'resident:' + skill + ':' + level;
      if (this.memory.delivered.includes(id)) continue;
      const who = skill === 'nav' ? (scene.residentNear('chorong') ? 'chorong' : 'yeonok')
        : skill === 'tide' ? 'haneul' : 'doyun';
      if (!scene.residentNear(who)) continue;
      const generation = this.memory.generation, token = this.lifecycle;
      this.speaking = true;
      void this.journal.updateSeamanship({generation, delivered:[id]}).then(r => {
        if (!r.changed || !r.ok || generation !== this.journal.seamanshipGeneration || token !== this.lifecycle ||
            !this.allowed() || !scene.residentNear(who)) return;
        const speech = T.resident[who === 'chorong' ? 'chorong' : skill][level === 'fluent' ? 1 : 0];
        if (this.toast.showIfIdle(speech, 4)) this.active = speech;
      }).catch(() => {}).finally(() => {this.speaking = false;});
      break;
    }
  }
}
