import { VILLAGE_COPY } from "../ui/texts";
import { nearestNavigator, orderActions, type Candidate, type NavigatorId, type TalkCandidate } from './action-order';
import type { RouteHints } from './route-hints';
import type { Speaker } from './residents';
import { IJAK_CORE_T, LOOP_ACTION_T, ROUTE_T } from '../ui/texts';
/** The island's optional activities share the original navigation, tide and journal. */
import type { Camera, Object3D } from 'three';
import type { GameAudio } from '../audio/audio';
import type { Journal, PhotoView } from '../journal/journal';
import type { PlaySession, ActKind } from '../play/session';
import type { Berth } from '../world/pier-plan';
import { IjakPanel, type IjakAction, type IjakActionView, type TalkOption } from '../ui/ijak-panel';
import type { IjakScene } from '../render/ijak-scene';
import type { IjakLayout, IjakZone } from './layout';
import { GreetingRecorder, greetingEvents, greetingDuration, greetingActiveIndex, type Greeting, type GreetingDraft, type GreetingEvent } from './greeting';
import { VisitMachine } from './visit';
import { resolveDisplay } from './exhibit';
import type { IjakDisplay } from './memory';

export interface IjakFeatures { walks: boolean; music: boolean; residents: boolean; exhibit: boolean; ambience: boolean }
export interface IjakDeps {
  layout: IjakLayout;
  scene: IjakScene;
  journal: Journal;
  audio: GameAudio;
  features: IjakFeatures;
  playing(): boolean;
  blocked(): boolean; // other sheets, photo, tide and visibility; excludes the island panel
  syncLocks(): void;
  toast(message: string): void;
  map(buoy: boolean): void;
  motionReduced(): boolean;
  loop?:boolean;
  boardAction?():Candidate|null;
  askActions?():Candidate[];
  askAction?(id:IjakAction):boolean;
  openBoard?():void;
  restEnabled?(seat:'plaza'|'largeBeach'):boolean;
  openRest?():void;
  rewindEnabled?(seat:'plaza'|'largeBeach'):boolean;
  openRewind?():void;
  restBusy?():boolean;
  routeHints?: RouteHints;
  practice?(resume: () => void): void;
}

type Playback = { draft: GreetingDraft; start: number; events: GreetingEvent[]; index: number | null; end: number; auto: boolean; revision: number | null };
function near(p: PlaySession, z: IjakZone | undefined, radius: number): boolean {
  return !!z && p.mode === 'walk' && p.walkSupport.kind === 'ground' &&
    Math.hypot(p.pl.x-z.x,p.pl.z-z.z) <= radius && Math.abs(p.walkSupport.y-z.y) <= 1.3;
}

// Yeonok is at most 2.8 m from the plaza. A conversation stays active
// up to 3.8 m away. Opening and confirming her display use the same reach.
const ASK_EXHIBIT_RADIUS=2.8+3.8;

export class IjakController {
  readonly panel: IjakPanel;
  readonly layout: IjakLayout;
  private readonly recorder = new GreetingRecorder();
  private readonly visits = new VisitMachine();
  private readonly unsubscribe: () => void;
  private nowPlaying: Playback | null = null;
  private sitting:'plaza'|'largeBeach'|null=null;
  private nearest?:string;
  private navigator?: NavigatorId;
  private readonly people: Partial<Record<Speaker,Object3D>> = {};
  private inBeach=false;
  get seat(){return this.sitting;}
  private get resting(){return this.sitting!==null;}
  private set resting(value:boolean){this.sitting=value?'plaza':null;}
  private busy = false;
  private tapUntil = 0;
  private actionKey = '';
  private exhibitKey = '';
  private currentPlay: PlaySession | null = null;
  private inPlaza = false;
  private inMusic = false;
  private noticeVisit = false;
  private invalidation = 0;
  private memoryGeneration: number;
  private lastRevision: number | null;
  private disposed = false;

  constructor(private readonly d: IjakDeps) {
    this.layout = d.layout;
    if (d.features.residents) {
      // Keep references to the actual animated objects. Tide poses are allowed to replace their target positions.
      for (const id of ['doyun','yeonok','haneul','chorong'] as const) {
        this.people[id] = d.scene.group.children.find(obj => obj.name === 'resident-' + id);
      }
    }
    this.memoryGeneration = d.journal.ijakMemory.generation;
    this.lastRevision = d.journal.ijakMemory.greeting?.revision ?? null;
    this.panel = new IjakPanel({
      onOpenChange: open => {
        if (!open) this.stopPlayback();
        if (this.panel.isOpen) this.resting = false;
        d.syncLocks();
      },
      onAction: action => this.action(action),
      onHit: key => this.hit(key),
      onPreview: () => this.preview(),
      onRestart: () => { this.stopPlayback(); this.recorder.clear(); this.panel.setNotes([]); },
      onSave: () => this.save(),
      onDisplay: display => this.display(display),
      onClearGreeting: () => this.clearGreeting(),
      onReplay: () => this.replay(),
    });
    this.unsubscribe = d.journal.onChange(() => this.changed());
    this.changed();
  }

  get isOpen(): boolean { return this.panel.isOpen; }
  get isResting(): boolean { return this.resting; }

  residentVisible(id: Speaker): boolean {
    return !!this.people[id]?.visible && this.d.scene.group.visible && !this.disposed;
  }

  private residentDistance(id: Speaker): number {
    const p = this.currentPlay;
    const person = this.people[id];
    if (!person || !p || p.mode !== 'walk' || !this.residentVisible(id) ||
        p.transferring || p.warnOn || p.missedOpen) return Infinity;
    const support = p.walkSupport;
    if (support.kind !== 'ground' || !(support.y > p.lv) || !(person.position.y > p.lv)) return Infinity;
    return Math.hypot(p.pl.x - person.position.x, p.pl.z - person.position.z);
  }

  residentNear(id: Speaker): boolean {
    return this.residentDistance(id) <= 3 && this.d.playing() && !this.d.blocked() &&
      !this.d.restBusy?.() && !this.isOpen && !this.panel.menuOpen && !this.nowPlaying;
  }

  private speaker(): TalkCandidate | undefined {
    if (!this.d.features.residents || !(this.d.routeHints || this.d.practice)) return;
    if (this.panel.currentMode === 'talk' && this.navigator) {
      const distance = this.residentDistance(this.navigator);
      if (distance <= 3.8) return {speaker:this.navigator, distance};
      return;
    }
    const choices: TalkCandidate[] = [{speaker:'doyun',distance:this.residentDistance('doyun')}];
    if (this.d.routeHints) choices.push({speaker:'yeonok', distance:this.residentDistance('yeonok')});
    return nearestNavigator(choices,this.navigator);
  }

  state() {
    return { open: this.isOpen, seat:this.seat, resting: this.resting, inPlaza: this.inPlaza, inMusic: this.inMusic,
      playing: this.nowPlaying !== null, greeting: this.d.journal.ijakMemory.greeting, layout: this.layout };
  }

  private changed(): void {
    if (this.disposed) return;
    const memory = this.d.journal.ijakMemory;
    if (memory.generation !== this.memoryGeneration || (memory.greeting?.revision ?? null) !== this.lastRevision) {
      this.memoryGeneration = memory.generation;
      this.lastRevision = memory.greeting?.revision ?? null;
      this.invalidation++;
      this.visits.reset();
      this.stopPlayback();
      this.recorder.clear();
      if (this.isOpen) this.panel.close(true);
    }
    if (!this.d.features.exhibit) return;
    const {left,right} = resolveDisplay(this.d.journal);
    const resolved = [left,right] as const;
    const key = resolved.map(v => v.kind === 'photo' ? v.photo.url : v.tide).join('|');
    if (key !== this.exhibitKey) {
      this.exhibitKey = key;
      this.d.scene.setExhibit(
        [resolved[0].kind === 'photo' ? resolved[0].photo.url : null, resolved[1].kind === 'photo' ? resolved[1].photo.url : null],
        [resolved[0].kind === 'sketch' ? resolved[0].tide : 'high', resolved[1].kind === 'sketch' ? resolved[1].tide : 'low'],
      );
    }
    this.panel.refreshExhibit?.();
  }

  act(kind: ActKind | null, before: Berth | null, after: string | null): void {
    if (!kind) return;
    this.visits.act(kind, before, after, this.d.journal.ijakMemory.greeting);
    if (kind === 'land' && after === 'ijak-pier' && !this.noticeVisit) {
      this.noticeVisit = true;
      this.d.toast(IJAK_CORE_T.land);
    }
    if (kind === 'board') this.cancel();
  }

  /** The existing session handles safety and movement. No change to its support surfaces. */
  tick(p: PlaySession, dt: number, moving: boolean, physicalInput: boolean): void {
    if (this.disposed) return;
    this.currentPlay = p;
    if(this.d.restBusy?.()) {
      if (this.panel.currentMode === 'talk') this.panel.close(false);
      this.visits.pause();
      this.panel.closeMenu(false);
      return;
    }
    const blocked = this.d.blocked() || !this.d.playing();
    const zones = this.layout.zones;
    const person = !blocked && p.mode === 'walk' ? this.speaker() : undefined;
    if (this.panel.currentMode === 'talk' && !person) this.panel.close(false);
    this.navigator = person?.speaker;
    this.inPlaza = near(p, zones.plaza, this.inPlaza ? 5 : 4);
    this.inBeach=Boolean(this.d.restEnabled?.('largeBeach')||this.d.rewindEnabled?.('largeBeach')) && near(p,zones.largeBeach,this.inBeach?5:4);
    this.inMusic = near(p, zones.music, this.inMusic ? 2.5 : 2);
    if ((blocked || p.mode === 'boat') && (this.isOpen || this.nowPlaying || this.tapUntil || this.resting || this.actionKey)) this.cancel();
    if (this.resting && (physicalInput || moving || (this.seat==='largeBeach'?!this.inBeach:!this.inPlaza) || blocked)) this.resting = false;
    if (this.nowPlaying?.auto && !this.inPlaza) this.stopPlayback();
    if (this.nowPlaying && !this.nowPlaying.auto && !this.isOpen && !this.inPlaza) this.stopPlayback();
    const memory = this.d.journal.ijakMemory;
    const event = this.d.features.music && !this.busy ? this.visits.tick({
      dt, x: p.at.x, z: p.at.z, mode: p.mode, moving: moving && physicalInput,
      blocked: blocked || this.isOpen || this.panel.menuOpen || !!this.nowPlaying,
      ground: p.walkSupport.kind === 'ground', inPlaza: near(p, zones.plaza, 4),
      pierId: p.mooring?.berth.pierId ?? null,
    }, memory.greeting) : null;
    if (event && memory.greeting) void this.transition(event, memory.greeting);
    this.updatePlayback();
    // The modal menu itself locks movement and temporarily removes nearby
    // actions. Keep its snapshot until selection, then revalidate the action.
    if(this.panel.menuOpen && !blocked && p.mode==='walk')return;
    let actions:IjakActionView[] = [];
    if (!blocked && p.mode === 'walk' && (this.isOpen || p.evalAct() === null)) {
      if(this.d.loop || person || (this.d.features.residents && !!this.d.routeHints)) {
        const candidates:Candidate[]=[];
        const add=(id:IjakAction,label:string,z?:IjakZone)=>{
          candidates.push({id,target:z?z.id+'/'+id:id,label,distance:z?Math.hypot(p.pl.x-z.x,p.pl.z-z.z):Infinity});
        };
        const board=this.d.boardAction?.();
        if(board) candidates.push(board);
        candidates.push(...(this.d.askActions?.()??[]));
        if(this.d.features.music && this.inMusic) add('music',IJAK_CORE_T.music,zones.music);
        if(this.inPlaza && this.d.features.exhibit) add('exhibit',IJAK_CORE_T.exhibit,zones.plaza);
        if(this.inPlaza||this.inBeach) {
          add(this.resting?'stand':'sit',this.resting?IJAK_CORE_T.stand:IJAK_CORE_T.sit,this.inPlaza?zones.plaza:zones.largeBeach);
          if(this.seat && this.d.restEnabled?.(this.seat)) add('rest',LOOP_ACTION_T.rest);
          if(this.seat && this.d.rewindEnabled?.(this.seat)) add('rewind',VILLAGE_COPY.controller.text01);
          if(this.inPlaza && this.d.features.residents && !person && !this.d.routeHints && !this.d.askActions) add('talk',IJAK_CORE_T.talk);
          if(this.inPlaza && this.d.features.music && memory.greeting) add('replay',IJAK_CORE_T.replay);
        }
        if(near(p,zones.largeBeach,4)) add('buoy',IJAK_CORE_T.buoy,zones.largeBeach);
        if(near(p,zones.lookout,4)) add('map',IJAK_CORE_T.map,zones.lookout);
        if (person) candidates.push({id:'talk', target:person.speaker, distance:person.distance,
          label: person.speaker === 'doyun' ? ROUTE_T.doyunTalk : IJAK_CORE_T.talk});
        actions=orderActions(candidates,this.nearest);
        this.nearest=actions[0]?.target;
      } else if (this.d.features.music && this.inMusic) actions.push({id:'music',label:IJAK_CORE_T.music});
      else if (this.inPlaza) {
        if (this.d.features.exhibit) actions.push({id:'exhibit',label:IJAK_CORE_T.exhibit});
        actions.push({id:this.resting ? 'stand' : 'sit',label:this.resting?IJAK_CORE_T.stand:IJAK_CORE_T.sit});
        if (this.d.features.residents && !this.d.askActions) actions.push({id:'talk',label:IJAK_CORE_T.talk});
        if (this.d.features.music && memory.greeting) actions.push({id:'replay',label:IJAK_CORE_T.replay});
      } else if (near(p,zones.largeBeach,4)) actions.push({id:'buoy',label:IJAK_CORE_T.buoy});
      else if (near(p,zones.lookout,4)) actions.push({id:'map',label:IJAK_CORE_T.map});
    }
    const key = actions.length?JSON.stringify(actions):'';
    if (key !== this.actionKey) { this.actionKey = key; this.panel.setActions(actions); }
  }

  private async transition(event: 'away' | 'answer', greeting: Greeting): Promise<void> {
    const expected = this.d.journal.ijakMemory;
    if (expected.greeting?.revision !== greeting.revision) return;
    const generation = this.invalidation;
    this.busy = true;
    try {
      const r = await this.d.journal.updateIjak({greeting: {...greeting, phase: event === 'away'?'away':'answered'}}, expected);
      if (event === 'answer' && r.ok && generation === this.invalidation &&
        r.memory.greeting?.revision === greeting.revision && r.memory.greeting.phase === 'answered' &&
        this.currentPlay && this.inPlaza && this.currentPlay.mooring?.berth.pierId === 'ijak-pier' &&
        !this.d.blocked() && !this.isOpen && !this.disposed) {
        this.play(greeting, true, greeting.revision, greeting.keys.length === 1 ? IJAK_CORE_T.answerOne : IJAK_CORE_T.answerMany);
      }
    } finally { this.busy = false; }
  }

  openAskExhibit(photo:PhotoView):void {
    if(this.d.blocked()||!this.d.features.exhibit||!this.currentPlay||!near(this.currentPlay,this.layout.zones.plaza,ASK_EXHIBIT_RADIUS)||this.currentPlay.mode!=='walk')return;
    this.stopPlayback();this.panel.openExhibit(this.d.journal,photo);
  }

  private action(action: IjakAction): void {
    if (this.d.blocked() || !this.currentPlay || this.currentPlay.mode!=='walk' || this.currentPlay.evalAct()!==null || this.d.restBusy?.()) return;
    if(this.d.askAction?.(action))return;
    if(action==='board' && this.d.boardAction?.()) {this.d.openBoard?.();return;}
    if(action==='rest' && this.seat && this.d.restEnabled?.(this.seat)) {this.stopPlayback();this.d.openRest?.();return;}
    if(action==='rewind' && this.seat && this.d.rewindEnabled?.(this.seat)) {if(!this.nowPlaying)this.d.openRewind?.();return;}
    if (action === 'music' && this.inMusic) {
      this.stopPlayback(); this.recorder.clear(); this.panel.openMusic({saved: !!this.d.journal.ijakMemory.greeting});
      this.panel.setNotes([]);
    } else if (action === 'exhibit' && this.inPlaza) {
      this.stopPlayback(); this.panel.openExhibit(this.d.journal);
    } else if (action === 'sit' && (this.inPlaza||this.inBeach)) this.sitting = this.inPlaza?'plaza':'largeBeach';
    else if (action === 'stand') this.resting = false;
    else if (action === 'talk' && this.navigator) {
      this.stopPlayback();
      this.startTalk(this.navigator);
    } else if (action === 'talk' && this.inPlaza && !this.d.routeHints) this.d.toast(IJAK_CORE_T.talkLine);
    else if (action === 'replay' && this.inPlaza) this.replay();
    else if (action === 'buoy' || action === 'map') this.d.map(action === 'buoy');
  }

  private startTalk(who: NavigatorId): void {
    const { routeHints, practice } = this.d;
    const generation = this.invalidation;
    const active = () => !this.disposed && generation === this.invalidation && this.d.playing() &&
      !this.d.blocked() && !this.d.restBusy?.() && this.residentDistance(who) <= 3.8;
    if (!active()) return;
    const name = IJAK_CORE_T[who];
    const topics: TalkOption[] = [];
    const choose = () => {
      if (active()) this.panel.showTalk(name, ROUTE_T.subjects, topics);
      else this.panel.close(false);
    };
    const ask = () => {
      if (!active() || !routeHints) { this.panel.close(false); return; }
      const destinations = routeHints.choices.map(({id,name:destination}) => ({
        id:'route-' + id, name:destination, select: () => {
          if (!active()) { this.panel.close(false); return; }
          this.panel.showTalk(name + ' · ' + destination, ROUTE_T.directions[id][who], [], ask);
          routeHints.read(id,who);
        },
      }));
      this.panel.showTalk(name + ' · ' + ROUTE_T.ask, ROUTE_T.where, destinations, topics.length > 1 ? choose : undefined);
    };
    if (routeHints) topics.push({id:'ask',name:ROUTE_T.ask,select:ask});
    if (who === 'doyun' && practice) {
      topics.push({id:'lesson',name:ROUTE_T.lesson,select:()=>{
        this.panel.close(true);
        if (!active()) return;
        practice(() => {
          if (active() && topics.length > 1) choose();
        });
      }});
    }
    if (who === 'yeonok' && this.inPlaza && this.d.features.exhibit) {
      topics.push({id:'hang',name:ROUTE_T.exhibit,select:()=>{
        this.panel.close(true);
        if (active() && this.inPlaza) this.panel.openExhibit(this.d.journal);
      }});
    }
    if (topics.length === 1) topics[0].select();
    else if (topics.length > 1) choose();
  }

  private hit(key: number): boolean {
    if (this.d.blocked() || !this.isOpen || !this.inMusic || this.busy) return false;
    if (!this.recorder.hit(key, performance.now())) return false;
    if (this.nowPlaying) this.stopPlayback();
    this.d.audio.tapGreeting(key);
    this.d.scene.setNote(key);
    this.tapUntil = performance.now() + 140;
    this.panel.setNotes(this.recorder.draft.keys,this.recorder.longGap?IJAK_CORE_T.longGap:undefined);
    return true;
  }

  private preview(): void {
    if (!this.d.blocked() && this.isOpen && this.recorder.draft.keys.length) this.play(this.recorder.draft,false,null,IJAK_CORE_T.preview);
  }

  private replay(): void {
    const greeting = this.d.journal.ijakMemory.greeting;
    if (greeting && this.inPlaza && !this.d.blocked()) this.play(greeting,false,greeting.revision,IJAK_CORE_T.replayLine);
  }

  private async save(): Promise<boolean> {
    const draft = this.recorder.draft, m = this.d.journal.ijakMemory;
    if (!draft.keys.length || this.busy || this.d.blocked() || !this.inMusic) return false;
    this.busy = true;
    try {
      const result = await this.d.journal.updateIjak({greeting:{ ...draft,revision: Math.max(m.greeting?.revision ?? 0,m.version)+1,phase:'waiting'}},m);
      if (result.ok) this.d.toast(result.persisted ? IJAK_CORE_T.saved : IJAK_CORE_T.memoryOnly);
      return result.ok;
    } finally { this.busy = false; }
  }

  private async display(display: IjakDisplay): Promise<boolean> {
    const nearExhibit=this.panel.currentMode==='exhibit' && this.currentPlay && near(this.currentPlay,this.layout.zones.plaza,ASK_EXHIBIT_RADIUS);
    if (this.d.blocked() || !(this.inPlaza || nearExhibit) || this.busy) return false;
    this.busy = true;
    try {
      const r = await this.d.journal.updateIjak({display}, this.d.journal.ijakMemory);
      if (r.ok) this.d.toast(r.persisted?IJAK_CORE_T.hung:IJAK_CORE_T.displayMemory);
      return r.ok;
    } finally { this.busy = false; }
  }

  private async clearGreeting(): Promise<boolean> {
    if (this.busy) return false;
    this.visits.reset(); this.stopPlayback(); this.invalidation++;
    const r = await this.d.journal.updateIjak({greeting:null},this.d.journal.ijakMemory);
    if (r.ok) this.d.toast(IJAK_CORE_T.cleared);
    return r.ok;
  }

  private play(draft: GreetingDraft, auto: boolean, revision: number | null, message: string): void {
    this.stopPlayback();
    const timbre = auto || revision !== null ? 'accordion' : 'wood';
    const events = greetingEvents(draft,timbre);
    if (!events.length) return;
    const scheduled = this.d.audio.playGreeting(events,timbre,50);
    this.nowPlaying = {draft,events,start:performance.now()+(scheduled?50:0),index:null,end:greetingDuration(events),auto,revision};
    this.d.scene.setGreeting(timbre==='accordion');
    this.panel.showReply(draft.keys,draft.gapsMs,null,message);
    this.panel.setPreviewActive?.(true);
  }

  private updatePlayback(): void {
    if (!this.nowPlaying) {
      if (this.tapUntil && performance.now() >= this.tapUntil) { this.tapUntil=0; this.d.scene.setNote(null); }
      return;
    }
    const p=this.nowPlaying, elapsed=performance.now()-p.start;
    if (elapsed >= p.end) { this.stopPlayback(); return; }
    const next = greetingActiveIndex(p.events,elapsed);
    if (next!==p.index) {
      p.index=next;
      this.panel.setReplyIndex(next);
      this.d.scene.setNote(next === null ? null : p.draft.keys[next]);
    }
  }

  stopPlayback(): void {
    if (!this.nowPlaying && !this.tapUntil) { this.d.audio.cancelGreeting(); return; }
    this.nowPlaying=null; this.tapUntil=0;
    this.d.audio.cancelGreeting();
    this.d.scene.setNote(null); this.d.scene.setGreeting(false);
    this.panel.cancelReply(); this.panel.setPreviewActive?.(false);
  }
  cancel(preserveSeat=false): void {
    this.navigator = undefined;
    this.panel.closeMenu(false);
    this.invalidation++; this.visits.pause();
    this.stopPlayback(); if(!preserveSeat) this.resting=false;
    if (this.isOpen) this.panel.close(false);
    if (this.actionKey) { this.actionKey=''; this.panel.setActions([]); }
  }
  reset(): void { this.invalidation++; this.visits.reset(); this.cancel(); this.noticeVisit=false; }
  render(camera: Camera, dt: number, hour: number, calm: boolean, light: number): void {
    this.d.scene.update(camera.position,dt,hour,calm,light);
    // Visibility and the current tide pose are resolved at draw time, after the input tick.
    if (this.panel.currentMode === 'talk' && this.navigator && this.residentDistance(this.navigator) > 3.8) {
      this.panel.close(false);
    }
  }
  dispose(): void {
    if (this.disposed) return;
    this.cancel(); this.disposed=true; this.unsubscribe();
    this.panel.dispose(); this.d.scene.dispose(); this.d.scene.group.removeFromParent();
  }
}
