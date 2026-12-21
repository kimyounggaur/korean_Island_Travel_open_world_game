/** Opt-in boat workshop orchestration. Never changes landing permissions or calls land/board. */
import * as THREE from 'three';
import { MUNGAP_ABOARD_T as T } from '../ui/texts';
import type { JournalStore } from '../journal/store';
import type { PlaySession } from '../play/session';
import type { MungapMemory, MungapOperation, MungapResult } from './memory';
import { MUNGAP_CHANNEL } from './memory';
import { MungapVisitTracker } from './visit';
import { MungapWorksiteGate, minMungapHullDepth, type MungapWorksiteState } from './layout';
import { MungapPanel, mungapOperationId } from '../ui/mungap-panel';
import { MungapScene, MungapBoatStand, type MungapVisualMemory } from '../render/mungap-scene';
import { ARCHIPELAGO_CHANNEL, type ArchipelagoMemory, type ArchipelagoOperation, type ArchipelagoRead, type ArchipelagoResult, type Motifs } from '../archipelago/memory';
import { patternForGift, patternForTarget,potRef } from '../archipelago/references';
import type { MungapRouteNode } from './routes';
import { MUNGAP_LAND_T, mungapLandActivity } from './land-copy';

interface AboardOptions {
  store: JournalStore;
  scene: THREE.Scene;
  boat: THREE.Group;
  terrainSurface: (x: number, z: number) => number;
  navHeight: (x: number, z: number) => number;
  limit: number;
  play: PlaySession;
  active: () => boolean;
  blocked: () => boolean;
  timeSkipping: () => boolean;
  reading: () => boolean;
  direction: () => {x: number; y: number};
  leverNeutral: () => boolean;
  lock: () => void;
  neutral: () => void;
  onClose: () => void;
  rollbook: (trigger: HTMLElement) => void;
  notify: (message: string) => void;
  archipelago?: boolean;
  shoreDecoration?: boolean;
  openCabin?: () => void;
  /** Only integrated, validated game-only walking nodes. Never a real port permission. */
  landHere?: () => MungapRouteNode|null;
}
const REASONS: Record<MungapWorksiteState['reason'], string> = T.reasons;
export class MungapAboard {
  private readonly gate = new MungapWorksiteGate();
  private readonly voyage: MungapVisitTracker;
  private readonly scene: MungapScene;
  private readonly panel: MungapPanel;
  private readonly card = document.createElement('section');
  private readonly entry = document.createElement('button');
  private readonly hint = document.createElement('p');
  private readonly listeners = new AbortController();
  private memory?: MungapMemory;
  private writable = false;
  private channel?: BroadcastChannel;
  private archChannel?: BroadcastChannel;
  private archRead?:ArchipelagoRead;
  private readonly stand = new MungapBoatStand();
  private queue: Promise<void> = Promise.resolve();
  private autoPending = false;
  private autoCooldown = 0;
  private opening = false;
  private landOpening = false;
  private disposed = false;
  private versionStamp = '';
  private pose?: {x:number;z:number;h:number};
  constructor(private readonly options: AboardOptions) {
    this.voyage=new MungapVisitTracker(!!options.landHere);
    this.scene = new MungapScene(options.terrainSurface, !!options.landHere);
    options.scene.add(this.scene.group,this.stand.group);
    this.entry.id = 'mungapWorkshop';
    this.entry.type = 'button';
    this.entry.className = 'btn wide';
    this.entry.textContent = T.open;
    this.entry.setAttribute('aria-haspopup','dialog');
    this.entry.setAttribute('aria-describedby','mungapWorksiteHint');
    this.entry.style.minHeight = '48px';
    this.hint.id = 'mungapWorksiteHint';
    this.hint.style.cssText = 'font-size:13px;margin:4px 0;line-height:1.45';
    this.card.id = 'mungapWorksite';
    this.card.setAttribute('aria-label',T.title);
    this.card.style.cssText = 'margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.18)';
    this.card.hidden = true;
    this.card.append(this.entry,this.hint);
    document.getElementById('tide')?.append(this.card);
    this.entry.addEventListener('click',()=>void this.open(), {signal:this.listeners.signal});
    this.panel = new MungapPanel({
      read: ()=>this.read(),
      apply: (expected, op, decoration)=>this.apply(expected,op,decoration),
      archipelago:options.archipelago?{apply:(expected,op)=>this.applyArch(expected,op),shoreDecoration:options.shoreDecoration!==false,onCabin:options.openCabin}:undefined,
      persistent: options.store.kind === 'idb',
      onClose: ()=>this.closed(),
      onRollbook: options.rollbook,
      previewGround: options.terrainSurface,
      getWater: ()=>options.play.lv,
      walkableVillage:!!options.landHere,
    });
    if (options.store.kind === 'idb' && typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(MUNGAP_CHANNEL);
        this.channel.onmessage = ()=>void this.refresh();
        if(options.archipelago){
          this.archChannel=new BroadcastChannel(ARCHIPELAGO_CHANNEL);
          this.archChannel.onmessage=()=>void this.refresh();
        }
      } catch { /* CAS remains the authority */ }
    }
    window.addEventListener('focus',()=>void this.refresh(), {signal:this.listeners.signal});
    document.addEventListener('visibilitychange',()=>{
      this.discontinuity();
      this.panel.setPaused(document.hidden || options.reading());
      if(!document.hidden) void this.refresh();
    },{signal:this.listeners.signal});
  }
  get isOpen(): boolean { return this.opening || this.panel.isOpen; }
  get state(): MungapMemory | undefined { return this.memory; }
  private setMemory(memory: MungapMemory, writable: boolean, archRead?: ArchipelagoRead): void {
    if (this.disposed) return;
    const old = this.memory;
    if (!writable) this.writable=false;
    if (old && (memory.generation < old.generation ||
      (memory.generation === old.generation && (memory.epoch < old.epoch ||
      (memory.epoch === old.epoch && memory.version < old.version))))) return;
    if (old && (old.generation !== memory.generation || old.epoch !== memory.epoch)) {
      this.discontinuity();
      if(this.isOpen) this.panel.close(true);
    }
    this.memory = memory;
    this.writable = writable;
    if(archRead){
      const prior=this.archRead?.memory,m=archRead.memory;
      if(!prior||m.generation>prior.generation||m.generation===prior.generation&&(m.epoch>prior.epoch||m.epoch===prior.epoch&&m.version>=prior.version))this.archRead=archRead;
    }
    const a=this.archRead;
    const stamp=JSON.stringify([memory.generation,memory.epoch,memory.version,a?.memory.generation,a?.memory.epoch,a?.memory.version,a?.owners.soya.generation,a?.owners.soya.epoch,a?.owners.soya.version,a?.owners.deokjeok.generation,a?.owners.deokjeok.version,a?.ownerWritable]);
    if (stamp === this.versionStamp) return;
    this.versionStamp = stamp;
    let visual:MungapVisualMemory=memory;
    if(a){
      const pots=Object.fromEntries(memory.pots.map(p=>[p.id,patternForTarget(a,potRef(memory,p))]));
      const gifts=Object.fromEntries(memory.gifts.map(g=>[g.giftId,patternForGift(a,g.giftId)]));
      visual={...memory,travelPatterns:{pots,gifts}};
    }
    this.scene.setMemory(visual);
    const pot=memory.pots.find(p=>p.location==='boatStand');
    this.stand.setMemory(memory,pot?visual.travelPatterns?.pots[pot.id]:null);
  }
  async read(): Promise<{memory:MungapMemory;writable:boolean;archipelago?:ArchipelagoRead}> {
    if(this.options.archipelago){
      const a=await this.options.store.loadArchipelago();
      this.setMemory(a.owners.mungap,a.ownerWritable.mungap,a);
      return {memory:this.memory??a.owners.mungap,writable:this.writable,archipelago:this.archRead};
    }
    const saved=await this.options.store.loadMungap();
    this.setMemory(saved.memory,saved.writable);
    return {memory:this.memory??saved.memory,writable:this.writable};
  }
  async refresh(): Promise<void> {
    if(this.disposed) return;
    try {
      await this.queue;
      await this.read();
      if(this.panel.isOpen) await this.panel.refresh();
    } catch { /* panel reports read/write errors when opened */ }
  }
  private apply(expected:MungapMemory,op:MungapOperation,decoration?:{expected:ArchipelagoMemory;motifs:Motifs}):Promise<MungapResult&{archipelago?:ArchipelagoRead}> {
    const result=this.queue.then(async()=>{
      if(this.disposed) throw new Error('Workshop disposed');
      if(this.options.archipelago&&decoration){
        const saved=await this.options.store.saveArchipelago(decoration.expected,{id:op.id,action:'mungap',expected,operation:op,motifs:decoration.motifs});
        this.setMemory(saved.owners.mungap,saved.ownerWritable.mungap,saved);
        const reason:MungapResult['reason']=saved.reason==='conflict'||saved.reason==='missing'?'conflict':saved.reason==='readOnly'?'readOnly':saved.reason==='limit'?'limit':'invalid';
        return {ok:saved.ok,memory:saved.owners.mungap,writable:saved.ownerWritable.mungap,reason:saved.ok?undefined:reason,result:saved.resultId,archipelago:saved};
      }
      const saved=await this.options.store.saveMungap(expected,op);
      if(this.options.archipelago){
        try{
          const a=await this.options.store.loadArchipelago();
          this.setMemory(a.owners.mungap,a.ownerWritable.mungap,a);
          return {...saved,archipelago:a};
        }catch{
          this.setMemory(saved.memory,saved.writable);
          return saved;
        }
      }
      this.setMemory(saved.memory,saved.writable);
      return saved;
    });
    this.queue=result.then(()=>undefined,()=>undefined);
    return result;
  }
  private applyArch(expected:ArchipelagoMemory,op:ArchipelagoOperation):Promise<ArchipelagoResult>{
    const result=this.queue.then(async()=>{
      if(this.disposed)throw new Error('Workshop disposed');
      const saved=await this.options.store.saveArchipelago(expected,op);
      this.setMemory(saved.owners.mungap,saved.ownerWritable.mungap,saved);
      return saved;
    });
    this.queue=result.then(()=>undefined,()=>undefined);
    return result;
  }
  /** Resolve queued writes before a region transition. */
  async flush():Promise<boolean>{await this.queue;return !this.isOpen&&!this.autoPending;}
  private evaluate(dt:number): MungapWorksiteState {
    const o=this.options,p=o.play,b=p.boat;
    const dir=o.direction();
    const nearby = Math.hypot(b.x+499,b.z-1018)<=45;
    return this.gate.update({
      active:o.active() && p.mode==='boat',x:b.x,z:b.z,speed:b.v,
      normalBoat:p.form.p===0 && p.form.dir===0 && !b.anchored,
      leverNeutral:o.leverNeutral(),directionActive:Math.hypot(dir.x,dir.y)>1e-5,
      minHullDepth:nearby?minMungapHullDepth(b,p.lv,o.navHeight,o.limit):-Infinity,
      grounded:b.grounded,pushing:!!b.push,transforming:p.form.dir!==0,
      timeSkipping:o.timeSkipping(),warning:p.warnOn||p.missedOpen,
      panelOpen:o.blocked()||this.isOpen||document.hidden,berthing:!!p.mooring,
    },dt);
  }
  private display(gate:MungapWorksiteState):void {
    const land=this.landActivity();
    const showLand=!!land&&!this.isOpen&&!this.options.blocked();
    this.card.hidden=(!gate.visible&&!showLand)||this.isOpen;
    this.entry.hidden=showLand&&!land?.place;
    this.entry.disabled=showLand?!land?.place:!gate.ready;
    this.card.setAttribute('aria-label',showLand?MUNGAP_LAND_T.status:T.title);
    const text=showLand?land!.title:this.memory?.firstWorkDone?T.revisit:T.open;
    const hint=showLand?land!.hint+' '+MUNGAP_LAND_T.note:REASONS[gate.reason];
    if(this.entry.textContent!==text)this.entry.textContent=text;
    if(this.hint.textContent!==hint)this.hint.textContent=hint;
  }
  private landActivity(){
    const o=this.options,p=o.play;
    if(!o.landHere||!o.active()||o.timeSkipping()||document.hidden||p.warnOn||p.missedOpen||
       p.mode!=='walk'||p.walkSupport.kind!=='ground'||!p.mooring||!p.boat.anchored||
       p.walkDepthAt(p.pl.x,p.pl.z)>0||p.transferring)return null;
    return mungapLandActivity(o.landHere());
  }
  /** Called after normal physics; no automatic steering or teleportation. */
  tick(dt:number, moved:boolean, manual:boolean):void {
    const g=this.evaluate(dt);
    this.display(g);
    this.autoCooldown = Math.max(0, this.autoCooldown - (Number.isFinite(dt) && dt > 0 ? dt : 0));
    const p=this.options.play, b=p.boat;
    if(!this.memory||this.autoPending||!this.writable||this.autoCooldown>0) return;
    const e=this.voyage.update({x:b.x,z:b.z,dt,moving:moved&&manual,
      eligible:this.options.active()&&!this.options.blocked()&&!this.isOpen&&!this.options.timeSkipping()&&
        p.mode==='boat'&&p.form.p===0&&p.form.dir===0&&!p.mooring&&!p.warnOn&&!p.missedOpen&&!b.grounded&&!b.anchored&&!b.push&&!document.hidden},this.memory);
    if(!e) return;
    const op:MungapOperation={id:mungapOperationId(),action:e};
    this.autoPending=true;
    const expected=this.memory;
    void this.apply(expected,op).then(result=>{
      if(!result.ok) { this.autoCooldown=2; this.options.notify(T.conflict); }
    }).catch(()=>{ this.autoCooldown=2; this.options.notify(T.saveFailed); }).finally(()=>{this.autoPending=false;});
  }
  async open():Promise<void> {
    if(this.isOpen) return;
    const land=this.landActivity();
    if(land?.place&&!this.options.blocked()){
      this.opening=true;this.landOpening=true;
      this.options.neutral();this.discontinuity();this.options.lock();
      try{await this.panel.open(this.entry,land.place);}
      catch{this.options.notify(T.openFailed);this.panel.close(true);this.closed();}
      finally{this.opening=false;this.options.lock();}
      return;
    }
    const gate=this.evaluate(0);
    if(!gate.ready) { this.display(gate); return; }
    const b=this.options.play.boat;
    // Freeze the exact normal boat pose, without setting anchored or touching PlaySession.mode.
    this.pose={x:b.x,z:b.z,h:b.h};
    this.opening=true;
    this.options.neutral();
    b.v=0;
    this.discontinuity();
    this.options.lock();
    try {
      await this.panel.open(this.entry);
    } catch {
      this.options.notify(T.openFailed);
      this.panel.close(true);
      this.closed();
    } finally {
      this.opening=false;
      this.options.lock();
    }
  }
  private closed():void {
    const pose=this.pose;
    this.pose=undefined;
    this.opening=false;
    if(this.landOpening){
      this.landOpening=false;this.options.neutral();this.gate.reset();this.voyage.reset();this.options.onClose();return;
    }
    if(!pose) return;
    // The world clock and pose are not integrated while open; keep the original pose.
    this.options.neutral();
    this.options.play.boat.v=0;
    this.gate.reset();
    this.voyage.reset();
    this.options.onClose();
  }
  followBoat(): void { const p=this.options.play; this.stand.follow(this.options.boat,p.form.p===0 && p.form.dir===0); }
  /** Call for resets, forced jumps and opening help/photo panels. */
  discontinuity():void { this.gate.reset(); this.voyage.reset(); }
  pauseReading():void { this.panel.setPaused(document.hidden || this.options.reading()); this.discontinuity(); }
  forceClose():void { if(this.isOpen) this.panel.close(true); this.discontinuity(); }
  dispose():void {
    this.forceClose();
    this.disposed=true;
    this.listeners.abort(); this.channel?.close(); this.archChannel?.close(); this.card.remove();
    this.stand.dispose();
    this.scene.dispose();
  }
}
