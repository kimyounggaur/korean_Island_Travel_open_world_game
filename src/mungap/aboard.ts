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
import { MUNGAP_LAND_T, mungapLandActivity, type MungapPanelPlace } from './land-copy';
import { MungapGrowthClock } from './growth-clock';
import type { GardenOptions } from './garden';
import type { GameAudio } from '../audio/audio';
import { changedMungapOwner, type BeginActivity } from '../seaway/activity';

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
  beginPotConfirm?: BeginActivity;
  /** Only integrated, validated game-only walking nodes. Never a real port permission. */
  landHere?: () => MungapRouteNode|null;
  landArea?: (x:number,z:number)=>boolean;
  villageRoutes?:boolean;
  mappedWorkshop?:boolean;
  routeSurface?: (x:number,z:number)=>number;
  harborPoint?:{x:number;z:number};
  hour?:()=>number;
  gardenTerrain?:()=>GardenOptions|null;
  greetingAudio?:GameAudio;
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
  private readonly toolsButton=document.createElement('button');
  private readonly bagButton=document.createElement('button');
  private readonly growthClock=new MungapGrowthClock();
  private growthPending=false;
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
    this.voyage=new MungapVisitTracker(!!options.landHere,options.harborPoint);
    this.scene = new MungapScene(options.terrainSurface, !!options.villageRoutes, options.routeSurface);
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
    for(const [b,id,label,action] of [[this.toolsButton,'mungapTools',T.tools,()=>this.useLandControl('garden')],[this.bagButton,'mungapBag',T.bag,()=>this.useLandControl('workshop')]] as const){
      b.type='button';b.id=id;b.className='btn wide';b.style.minHeight='48px';b.hidden=true;b.textContent=label;b.setAttribute('aria-haspopup','dialog');b.addEventListener('click',action,{signal:this.listeners.signal});
    }
    this.card.append(this.entry,this.toolsButton,this.bagButton,this.hint);
    document.getElementById('tide')?.append(this.card);
    this.entry.addEventListener('click',()=>void this.open(), {signal:this.listeners.signal});
    this.panel = new MungapPanel({
      read: ()=>this.read(),
      apply: (expected, op, decoration)=>this.apply(expected,op,decoration),
      archipelago:options.archipelago?{apply:(expected,op)=>this.applyArch(expected,op),shoreDecoration:options.shoreDecoration!==false,onCabin:options.openCabin}:undefined,
      persistent: options.store.kind === 'idb',
      onClose: ()=>this.closed(),
      beginPotConfirm:options.beginPotConfirm,
      onRollbook: options.rollbook,
      previewGround: options.terrainSurface,
      getWater: ()=>options.play.lv,
      walkableVillage:!!options.villageRoutes,
      gardenTerrain:options.gardenTerrain,readTravel:()=>options.store.load(),greetingAudio:options.greetingAudio,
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
  get freezesClock():boolean {return this.isOpen&&!this.landOpening;}
  get actionLabel():string|null {const a=this.landActivity();return a?.place&&!this.options.blocked()&&!this.isOpen?a.title:null;}
  get state(): MungapMemory | undefined { return this.memory; }
  private setMemory(memory: MungapMemory, writable: boolean, archRead?: ArchipelagoRead): void {
    if (this.disposed) return;
    const old = this.memory;
    if (old && (memory.generation < old.generation ||
      (memory.generation === old.generation && (memory.epoch < old.epoch ||
      (memory.epoch === old.epoch && memory.version < old.version))))) return;
    if (!writable) this.writable=false;
    if (old && (old.generation !== memory.generation || old.epoch !== memory.epoch)) {
      this.discontinuity();this.growthClock.reset();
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
        return {ok:saved.ok,memory:saved.owners.mungap,writable:saved.ownerWritable.mungap,reason:saved.ok?undefined:reason,result:saved.resultId,changed:changedMungapOwner(expected,saved),archipelago:saved};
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
  async flush():Promise<boolean>{await this.queue;await this.saveGrowth(true);await this.queue;return !this.isOpen&&!this.autoPending&&!this.growthPending;}
  async flushLifeTime():Promise<void>{await this.queue;await this.saveGrowth(true);}
  private async saveGrowth(force=false):Promise<void>{
    if(this.growthPending||this.autoPending||!this.memory||!this.writable)return;
    const ms=this.growthClock.take(force);if(!ms)return;
    const expected=this.memory;this.growthPending=true;
    try{const result=await this.apply(expected,{id:mungapOperationId(),action:'grow',ms});if(!result.ok){this.growthClock.reset();this.options.notify(T.conflict);}}
    catch{this.growthClock.reset();this.options.notify(T.saveFailed);}
    finally{this.growthPending=false;}
  }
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
  private onLand():boolean {
    const o=this.options,p=o.play;
    return !!o.landArea&&o.active()&&!o.timeSkipping()&&!document.hidden&&!p.warnOn&&!p.missedOpen&&
       p.mode==='walk'&&p.walkSupport.kind==='ground'&&!!p.mooring&&p.boat.anchored&&
       p.walkDepthAt(p.pl.x,p.pl.z)<=0&&!p.transferring&&o.landArea(p.pl.x,p.pl.z);
  }
  private display(gate:MungapWorksiteState):void {
    const land=this.landActivity(),walking=this.onLand();
    const showLand=walking&&!this.isOpen&&!this.options.blocked();
    this.card.hidden=(!gate.visible&&!showLand)||this.isOpen;
    this.entry.hidden=showLand&&!land?.place;
    this.entry.disabled=showLand?!land?.place:!gate.ready;
    this.toolsButton.hidden=!showLand||!this.options.villageRoutes||land?.place!=='garden';
    this.bagButton.hidden=!showLand;
    this.card.setAttribute('aria-label',showLand?MUNGAP_LAND_T.status:T.title);
    const text=showLand?(land?.title??T.stroll):this.memory?.firstWorkDone?T.revisit:T.open;
    const near=this.scene.nearbyResident;
    const hint=showLand?(land?.hint??T.strollHint)+' '+MUNGAP_LAND_T.note+(near?' '+near.name+' · '+near.message:''):REASONS[gate.reason];
    if(this.entry.textContent!==text)this.entry.textContent=text;
    if(this.hint.textContent!==hint)this.hint.textContent=hint;
  }
  private landActivity(){
    if(!this.onLand())return null;
    const node=this.options.landHere?.();
    if(this.options.mappedWorkshop&&node==='O')return {title:T.mappedWorkshop,hint:T.mappedWorkshopHint,place:'workshop' as const};
    return mungapLandActivity(node);
  }
  /** G is restricted to the garden; B is a portable bag on the validated
   * dry route. The keyboard and touch buttons use the same guarded entry. */
  useLandControl(place:'garden'|'workshop'):boolean{
    if(!this.onLand()||this.options.blocked()||this.isOpen)return false;
    if(place==='garden'&&(!this.options.villageRoutes||this.landActivity()?.place!=='garden'))return false;
    void this.open(place);return true;
  }
  interact():boolean{
    if(!this.actionLabel)return false;
    void this.open();return true;
  }
  /** Called after normal physics; no automatic steering or teleportation. */
  tick(dt:number, moved:boolean, manual:boolean):void {
    const g=this.evaluate(dt);
    const p=this.options.play,b=p.boat,land=this.onLand();
    const local=this.options.villageRoutes&&land?{x:p.pl.x,z:p.pl.z,moving:moved,running:p.runMix>0&&moved,reachable:this.options.landArea}:null;
    this.scene.tickLife(this.options.hour?.()??12,dt,local,!this.options.active()||this.options.blocked()||this.isOpen||document.hidden||this.options.timeSkipping());
    this.display(g);
    const m=this.memory,eligible=!!m&&this.writable&&land&&document.hasFocus()&&!this.options.blocked()&&!this.isOpen&&m.plants.some(p=>p.watered&&p.growthMs<120000&&m.pots.some(pot=>pot.plantId===p.id&&pot.location!=='storage'));
    this.growthClock.sample(dt,eligible,m?`${m.generation}:${m.epoch}`:'');
    if(!this.growthPending&&!this.autoPending&&eligible)void this.saveGrowth();
    this.autoCooldown = Math.max(0, this.autoCooldown - (Number.isFinite(dt) && dt > 0 ? dt : 0));
    if(!this.memory||this.growthPending||this.autoPending||!this.writable||this.autoCooldown>0) return;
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
  async open(override?:'garden'|'workshop'):Promise<void> {
    if(this.disposed||this.isOpen) return;
    const land=this.landActivity();
    const place:MungapPanelPlace|null=override?(this.onLand()&&(override!=='garden'||land?.place==='garden')?override:null):land?.place??null;
    if(place&&!this.options.blocked()){
      this.opening=true;this.landOpening=true;
      this.options.neutral();this.discontinuity();this.options.lock();
      try{await this.queue;if(this.disposed)return;await this.saveGrowth(true);if(this.disposed)return;if(!this.onLand())throw Error('land context ended');await this.panel.open(override==='garden'?this.toolsButton:override==='workshop'?this.bagButton:this.entry,place,override==='workshop'?'inventory':undefined);}
      catch{if(!this.disposed){this.options.notify(T.openFailed);this.panel.close(true);this.closed();}}
      finally{this.opening=false;if(!this.disposed)this.options.lock();}
      return;
    }
    if(override)return;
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
      await this.queue;if(this.disposed)return;await this.saveGrowth(true);if(this.disposed)return;await this.panel.open(this.entry);
    } catch {
      if(!this.disposed){
        this.options.notify(T.openFailed);
        this.panel.close(true);
        this.closed();
      }
    } finally {
      this.opening=false;
      if(!this.disposed)this.options.lock();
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
  forceClose():void { if(this.isOpen) this.panel.close(true); this.growthClock.reset();this.discontinuity(); }
  dispose():void {
    this.forceClose();
    this.disposed=true;
    this.listeners.abort(); this.channel?.close(); this.archChannel?.close(); this.card.remove();
    this.panel.dispose();
    this.stand.dispose();
    this.scene.dispose();
  }
}
