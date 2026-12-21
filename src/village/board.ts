import type { Scene } from 'three';
import type { IjakLayout } from '../ijak/layout';
import type { Journal } from '../journal/journal';
import { noteTargets, type HintId, type NoteId } from '../journal/record-box';
import type { PlaySession } from '../play/session';
import { WALK } from '../play/walk';
import { BoardPanel } from '../ui/board-panel';
import type { MapHint } from '../ui/sea-map';
import { VILLAGE_T as T } from '../ui/texts';
import { Dwell, makeTargets, visibleHints, type HintTarget, type Point, type Sample } from './hints';
import { BoardModels } from './models';
import type { BoardSpot, LoopSpots } from '../ijak/spots';
import { boardNotes, hintCards, hintName, isZone, type BoardId, type VillageContext } from './notes';

export interface BoardAction {
  id: 'board';
  label: string;
  target: BoardId;
  distance: number;
}
interface Options {
  journal: Journal;
  scene: Scene;
  layout: IjakLayout | null;
  viewpoints: readonly (Point & {id:string})[];
  boards: LoopSpots['boards'];
  tides: boolean;
  syncLocks: () => void;
  walkGate: (x:number,z:number,toX:number,toZ:number) => string;
  neap: () => boolean;
  label: () => string;
  map: (id:HintId) => void;
  card: (id:BoardId) => void;
  notify: (message:string,id:HintId) => void;
  onChange: () => void;
}

/** Keep an already visible prompt through the wider ring, never through a wall. */
export function nearbyBoard(sites: readonly BoardSpot[], at: Sample, gate: Options['walkGate'], previous?: BoardId): BoardAction | null {
  if (at.mode !== 'walk' || !at.ground || at.blocked) return null;
  for (const site of sites) {
    const distance = Math.hypot(site.x-at.x,site.z-at.z);
    if (site.valid && distance <= (previous === site.id ? 5 : 3.5) && gate(at.x,at.z,site.x,site.z) === 'ok') {
      return {id:'board',label:T.show,target:site.id,distance};
    }
  }
  return null;
}

export class VillageController {
  readonly boards: Options['boards'];
  private readonly targets: Map<HintId,HintTarget>;
  private readonly sites: BoardSpot[];
  private readonly models: BoardModels;
  private readonly panel: BoardPanel;
  private readonly unsub: () => void;
  private readonly dwell = new Dwell();
  private open: HintTarget[] = [];
  private annotations: MapHint[] = [];
  private prompt: BoardAction | null = null;
  private sample?: Sample;
  private readonly state: VillageContext;
  private life = 0;

  constructor(private readonly d: Options) {
    this.boards = d.boards;
    this.targets = makeTargets(d.layout,d.viewpoints);
    this.state = {memory:d.journal.villageMemory,tides:d.tides,available:new Set(this.targets.keys())};
    this.sites = Object.values(d.boards).filter(b => b.valid && boardNotes(b.id,this.state).length);
    this.models = new BoardModels(d.scene,this.sites);
    this.panel = new BoardPanel({
      syncLocks:d.syncLocks, neap:d.neap,
      read:n => this.read(n),
      map:n => this.openHint(noteTargets[n]),
      card:n => {
        if (!this.state.memory.read.includes(n)) return;
        this.close();
        d.card(hintCards[noteTargets[n]]);
      },
    });
    this.index();
    this.unsub = d.journal.onChange(() => {
      const old = this.state.memory, memory = d.journal.villageMemory;
      if (memory.generation !== old.generation) this.reset();
      else if (memory.version === old.version) return;
      this.state.memory = memory;
      // Resident dialogue and neap reminders use this record too. Keep scroll
      // positions and keyboard focus intact when the visible notes have not changed.
      if (old.generation === memory.generation && old.read.length === memory.read.length &&
          old.read.every(n => memory.read.includes(n) && old.hints[noteTargets[n]] === memory.hints[noteTargets[n]])) return;
      this.index();
      for (const p of this.open) {
        if (!old.hints[p.id]) this.dwell.open(p,this.sample);
      }
      this.panel.refresh(memory);
      d.onChange();
    });
  }
  private index(): void {
    this.annotations = visibleHints(this.state,this.targets);
    this.open = [...this.targets.values()].filter(p => this.state.memory.hints[p.id] === 'open'
      && this.annotations.some(h => h.id === p.id));
  }
  get context(): VillageContext { return this.state; }
  get hints(): MapHint[] { return this.annotations; }
  hasBoard(id: BoardId): boolean { return this.sites.some(b => b.id === id); }
  get isOpen(): boolean { return this.panel.isOpen; }
  get action(): BoardAction | null { return this.isOpen ? null : this.prompt; }
  openBoard(): void {
    const id = this.action?.target;
    if (id) this.panel.open(id,boardNotes(id,this.state),this.state.memory);
  }
  openHint(id: HintId): void {
    if (!this.annotations.some(h => h.id === id)) return;
    this.close();
    this.d.map(id);
  }
  private async read(id: NoteId): Promise<boolean> {
    if (!this.isOpen || !this.prompt || !boardNotes(this.prompt.target,this.state).includes(id)) return false;
    const epoch = this.life;
    const result = await this.d.journal.updateVillage({type:'readNote',id},this.state.memory);
    return epoch === this.life && result.ok && result.memory.read.includes(id);
  }
  private async visit(id: HintId, level: number): Promise<void> {
    const epoch = this.life;
    const stamp = {clock:this.d.label(),level,title:T.stampName(hintName(id))};
    const result = await this.d.journal.updateVillage({type:'visitHint',id,stamp},this.state.memory);
    if (epoch !== this.life) return;
    this.dwell.resolve(id,result.ok);
    if (result.ok && result.changed) this.d.notify(isZone(id) ? T.found : T.checked,id);
  }
  tick(p: PlaySession, dt: number, blocked: boolean): void {
    const {x,z} = p.at;
    const support = p.mode === 'walk' ? p.walkSupport : null;
    const ground = support?.kind === 'ground' && p.lv - support.y <= WALK.maxDepth;
    const sample = this.sample = {x,z,mode:p.mode,ground,blocked:blocked || p.missedOpen || p.warnOn};
    this.models.tick(sample);
    const next = nearbyBoard(this.sites,sample,this.d.walkGate,this.prompt?.target);
    if (this.isOpen && (!next || next.target !== this.prompt?.target)) this.close();
    this.prompt = next;
    sample.blocked ||= this.isOpen || p.uiLock;
    for (const id of this.dwell.tick(sample,dt,this.open)) void this.visit(id,p.lv);
  }
  close(): void { this.panel.close(); }
  reset(): void {
    this.life++;
    this.close();
    this.prompt = null;
    this.sample = undefined;
    this.dwell.reset();
  }
  dispose(): void {
    this.unsub();
    this.reset();
    this.panel.dispose();
    this.models.dispose();
  }
}
