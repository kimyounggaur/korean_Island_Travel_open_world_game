import type { Scene } from 'three';
import type { IjakLayout } from '../ijak/layout';
import type { Journal } from '../journal/journal';
import { noteTarget, type HintId, type NoteId, type RouteProfile } from '../journal/record-box';
import type { PlaySession } from '../play/session';
import { WALK } from '../play/walk';
import { BoardPanel,type BoardSnapshot } from '../ui/board-panel';
import type { MapHint } from '../ui/sea-map';
import { VILLAGE_T as T } from '../ui/texts';
import { Dwell, makeTargets, visibleHints, type HintTarget, type Point, type Sample } from './hints';
import { BoardModels } from './models';
import { ACTIVE_VILLAGE_ROUTE, villageRouteViewpoints } from './routes';
import type { BoardSpot, LoopSpots } from '../ijak/spots';
import { boardNotes, hintCards, hintName, isZone, noteState, type BoardId, type VillageContext } from './notes';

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
  asks?:boolean;
  doyun?:boolean;
  yeonok?:boolean;
  chain?:boolean;
  route?:RouteProfile;
  syncLocks: () => void;
  walkGate: (x:number,z:number,toX:number,toZ:number) => string;
  neap: () => boolean;
  fogNote?: () => boolean;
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
  private restore?: {id:BoardId;generation:number;snapshot:BoardSnapshot};

  constructor(private readonly d: Options) {
    this.boards = d.boards;
    // Requests, notes and first-paper placement share the approved profile.
    // A stale override must not expose an unapproved lookout as a destination.
    const route=d.route===ACTIVE_VILLAGE_ROUTE.profile?d.route:ACTIVE_VILLAGE_ROUTE.profile;
    this.targets = makeTargets(d.layout,villageRouteViewpoints(d.viewpoints,route));
    this.state = {memory:d.journal.villageMemory,tides:d.tides,asks:d.asks,doyun:d.doyun,yeonok:d.yeonok,chain:d.chain,route,available:new Set(this.targets.keys())};
    this.sites = Object.values(d.boards).filter(b => b.valid && boardNotes(b.id,this.state).length);
    this.models = new BoardModels(d.scene,this.sites);
    this.panel = new BoardPanel({
      syncLocks:d.syncLocks, neap:d.neap, fogNote:d.fogNote,
      route:this.state.route,
      read:n => this.read(n),
      map:n => {
        const target=noteTarget(n,this.state.route);
        if(!target||!this.prompt||!this.panel.isOpen)return;
        this.restore={id:this.prompt.target,generation:this.state.memory.generation,snapshot:this.panel.snapshot(n)};
        this.openHint(target);
      },
      card:n => {
        const target=noteTarget(n,this.state.route);
        if (!target||noteState(n,this.state.memory,this.state.route)==='unread') return;
        this.close();
        d.card(hintCards[target]);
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
      const before={...this.state,memory:old};
      const changed=this.sites.some(site=>{
        const a=boardNotes(site.id,before),b=boardNotes(site.id,this.state);
        return String(a)!==String(b)||b.some(n=>noteState(n,old,this.state.route)!==noteState(n,memory,this.state.route));
      });
      if (!changed&&old.generation===memory.generation) return;
      const oldVisible=new Set(this.annotations.map(h=>h.id));
      this.index();
      for (const p of this.open) {
        if (!oldVisible.has(p.id)) this.dwell.open(p,this.sample);
      }
      this.panel.refresh(memory,this.prompt?boardNotes(this.prompt.target,this.state):undefined);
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
    this.restore=undefined;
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
    const result = await this.d.journal.updateVillage({type:'readNote',id,target:noteTarget(id,this.state.route)},this.state.memory);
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
  /** Consume the original map request. Validate the current walking location even if no frame advanced while it was open. */
  resumeAfterMap(p:PlaySession,blocked:boolean):boolean {
    const r=this.restore;this.restore=undefined;
    if(!r||r.generation!==this.state.memory.generation||blocked||this.isOpen)return false;
    const support=p.mode==='walk'?p.walkSupport:null;
    const ground=support?.kind==='ground'&&p.lv-support.y<=WALK.maxDepth;
    const at:Sample={...p.at,mode:p.mode,ground,blocked:!!p.warnOn||!!p.missedOpen};
    const prompt=nearbyBoard(this.sites,at,this.d.walkGate,r.id);
    if(prompt?.target!==r.id)return false;
    this.prompt=prompt;
    this.panel.open(r.id,boardNotes(r.id,this.state),this.state.memory,r.snapshot);
    return this.isOpen;
  }
  cancelMapRestore():void {this.restore=undefined;}
  close(): void { this.panel.close(); }
  reset(): void {
    this.life++;
    this.cancelMapRestore();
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
