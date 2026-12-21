import { DEOKJEOK_COPY } from "../ui/deokjeok-controller-copy";
/** Deokjeok activities only consume successful actions from the original sailing session.
 * The simulation, warning, mooring and camera retain ownership in main.ts. */
import { CanvasTexture, SRGBColorSpace, Vector3, type Camera } from 'three';
import type { PlaySession, ActKind } from '../play/session';
import type { Berth, PierSite } from '../world/pier-plan';
import type { Journal } from '../journal/journal';
import type { GameAudio } from '../audio/audio';
import type { DeokjeokScene } from '../render/deokjeok-scene';
import { DeokjeokPanel, type DeokjeokPanelOptions, type DeokjeokPanelAction } from '../ui/deokjeok-panel';
import { zoneAt, type DeokjeokLayout, type DeokjeokZone } from './layout';
import { activeFlag, type DeokjeokAction, type DeokjeokMemory } from './memory';
import { drawFlag, flagKey } from './flag';
import { DeokjeokReturnMachine } from './return';
import { ConcertTimeline, concertOffer } from './concert';
import { availableCabinLinks, resolveCabinLink, journalCabinSource } from './links';

const MOB = { W: 'yunseul', D: 'doyun', G: 'naru', C: 'eunha', F: 'danchu', K: 'bori', I: 'bori', H: 'doyun' } as const;
export interface DeokjeokDeps {
  layout: DeokjeokLayout;
  scene: DeokjeokScene;
  pier: PierSite;
  journal: Journal;
  audio: GameAudio;
  camera: Camera;
  surface: (x: number, z: number) => number;
  playing(): boolean;
  blocked(): boolean; // higher priority panels, warning, hidden, time/region travel
  hour(): number;
  calm(): boolean;
  syncLocks(): void;
  toast(message: string): void;
}
export class DeokjeokController {
  readonly layout: DeokjeokLayout;
  readonly panel: DeokjeokPanel;
  private readonly machine: DeokjeokReturnMachine;
  private readonly concert = new ConcertTimeline();
  private readonly unsub: () => void;
  private p: PlaySession | null = null;
  private busy = false;
  private opening = false;
  private zone: DeokjeokZone | null = null;
  private actionsKey = '';
  private selectedAction: DeokjeokPanelAction | null = null;
  private observed: 'fan'|'stack'|'bend' = 'fan';
  private flagTexture: CanvasTexture | null = null;
  private flagKey = '';
  private generation: number;
  private phase = '';
  private greeting = 0;
  private replyTimer = 0;
  private concertWasPlaying = false;
  private dogFollowing = false;
  private disposed = false;
  private readonly viewDir = new Vector3();

  constructor(private readonly d: DeokjeokDeps) {
    this.layout = d.layout;
    this.generation = d.journal.deokjeokMemory.generation;
    this.machine = new DeokjeokReturnMachine({
      x: d.pier.root.x + d.pier.forward.x * d.pier.len,
      z: d.pier.root.z + d.pier.forward.z * d.pier.len,
    }, [d.pier.id]);
    this.panel = new DeokjeokPanel({
      onOpenChange: open => {
        this.machine.pause();
        if (open) this.stopConcert();
        d.syncLocks();
      },
      onAction: action => { void this.open(action); },
      onMutate: (action, expected) => this.mutate(action, expected),
      onMusic: () => this.startConcert(),
      onReturn: () => this.returnNotice(),
      onStamp: () => { this.d.audio.tapDeokjeokStamp(); },
      onWalk: () => { this.dogFollowing=true; },
    });
    this.unsub = d.journal.onChange(() => this.changed());
    this.changed();
  }
  get isOpen(): boolean { return this.panel.isOpen; }
  state() {
    return { zone: this.zone?.id ?? null, layout: this.layout, open: this.isOpen, memory: this.d.journal.deokjeokMemory,
      playing: this.concertWasPlaying, dogFollowing: this.dogFollowing };
  }
  private get m(): DeokjeokMemory { return this.d.journal.deokjeokMemory; }
  private isGround(p: PlaySession): boolean { return p.mode === 'walk' && p.walkSupport.kind === 'ground' && p.walkDepthAt(p.pl.x,p.pl.z) <= 0; }
  private anchored(): boolean {
    const p = this.p;
    return !!p && this.isGround(p) && p.boat.anchored && p.mooring?.berth.pierId === this.d.pier.id && p.mooring.berth.enabled;
  }
  private currentZone(): DeokjeokZone | null {
    const p = this.p;
    if (!p || !this.isGround(p)) return null;
    const zone = zoneAt(this.layout,p.pl.x,p.pl.z,2.2);
    return zone && Math.abs(p.walkSupport.y - zone.y) < 1.3 ? zone : null;
  }
  private options(): DeokjeokPanelOptions {
    const m = this.m;
    const links = availableCabinLinks(journalCabinSource(this.d.journal),m.generation);
    const p = this.p;
    return {
      canPair: this.anchored(),
      canEdit: this.anchored(),
      writable: this.d.journal.deokjeokWritable,
      persistent: this.d.journal.deokjeokPersistent,
      resident: this.zone ? MOB[this.zone.id] : 'doyun',
      observation: this.observed,
      hour: this.d.hour(), links,
      resolveCabin: ref => resolveCabinLink(ref,journalCabinSource(this.d.journal),m.generation),
      lowMotion: this.d.calm(),
      distanceToBoat: p ? Math.hypot(p.pl.x-p.boat.x,p.pl.z-p.boat.z) : 0,
    };
  }
  private allowed(action: DeokjeokPanelAction, zone: DeokjeokZone | null): boolean {
    if (!zone || !this.p || this.d.blocked() || !this.d.playing() || this.p.evalAct() !== null && !this.isOpen) return false;
    switch (action) {
      case 'workshop': return zone.id==='W'||zone.id==='D';
      case 'appearance': return zone.id==='D'&&this.anchored();
      case 'cabin': return (zone.id==='G'||zone.id==='D')&&this.anchored();
      case 'cafe': return zone.id==='C';
      case 'observe': return zone.id==='F'||zone.id==='K';
      case 'talk': return ['I','W','D','G','C'].includes(zone.id);
      case 'return': return true;
      default: return false;
    }
  }
  private async open(action: DeokjeokPanelAction): Promise<void> {
    if (this.opening || this.isOpen || this.disposed) return;
    if (action==='return') { this.returnNotice(); return; }
    this.zone=this.currentZone();
    if (!this.allowed(action,this.zone)) return;
    const place = this.zone?.id;
    this.opening=true;
    try {
      await this.d.journal.refreshDeokjeok();
      this.zone=this.currentZone();
      if(this.disposed||place!==this.zone?.id||!this.allowed(action,this.zone))return;
      this.selectedAction=action;
      if(action==='observe') this.observed=place==='F'?'fan':'stack';
      this.panel.open(action,this.m,this.options());
    } finally {this.opening=false;}
  }
  private async mutate(action: DeokjeokAction,expected: DeokjeokMemory) {
    const m=this.m, z=this.currentZone();
    if (this.disposed || this.d.blocked() || !this.isOpen || !this.selectedAction || !this.allowed(this.selectedAction,z) ||
      (action.type==='pair' || action.type==='unpair' || action.type==='appearance'||action.type==='cabin'||(action.type==='saveFlag'&&action.pair))&&!this.anchored() ||
      (action.type==='observe' && !(z?.id==='F'&&action.variation==='fan' || z?.id==='K'&&['stack','bend'].includes(action.variation)))) {
      return {ok:false as const,persisted:false,memory:m,reason:'invalid'};
    }
    const result=await this.d.journal.updateDeokjeok(action,expected);
    return result;
  }
  private changed(): void {
    if(this.disposed)return;
    const m=this.m, f=activeFlag(m);
    if(m.generation!==this.generation){
      this.generation=m.generation; this.reset();
    }
    const key=f?flagKey(f):'';
    if(key!==this.flagKey){
      this.flagTexture?.dispose();this.flagTexture=null;this.flagKey=key;
      if(f){
        const canvas=document.createElement('canvas');canvas.width=420;canvas.height=200;
        const context=canvas.getContext('2d');
        if(context){drawFlag(context,f);const tex=new CanvasTexture(canvas);tex.colorSpace=SRGBColorSpace;this.flagTexture=tex;}
      }
    }
    const phase=f?f.id+':'+f.phase:'';
    if(phase!==this.phase){
      if(f?.phase==='raised' && this.phase===f.id+':away')this.greeting=3.5;
      this.phase=phase;
    }
    if(this.isOpen)this.panel.refresh(m,this.options());
  }
  act(kind: ActKind|null,before: Berth|null,after: string|null):void {
    if(!kind)return;
    this.machine.act(kind,before,after,this.m);
    if(kind==='land'&&after===this.d.pier.id)this.d.toast(DEOKJEOK_COPY.controller_01);
    if(kind==='board'||kind==='push'){this.dogFollowing=false;this.cancel();}
  }
  pause(): void { this.machine.pause();this.stopConcert(); }
  cancel(): void {
    this.pause();this.panel.close(true,false);this.panel.setReply(null);this.greeting=0;this.replyTimer=0;
  }
  reset():void{this.cancel();this.machine.reset();this.dogFollowing=false;}
  escape():void{this.panel.close();}
  private returnNotice():void{
    const p=this.p;
    if(!p||p.mode!=='walk')return;
    const i=this.layout.zones.I;
    this.d.toast(DEOKJEOK_COPY.controller_02+Math.round(Math.hypot(p.pl.x-p.boat.x,p.pl.z-p.boat.z))+DEOKJEOK_COPY.controller_03+Math.round(Math.hypot(p.pl.x-i.x,p.pl.z-i.z))+'m');
  }
  private startConcert():void{
    if(!this.p||!this.isGround(this.p)||this.d.blocked()||!concertOffer(this.d.hour()))return;
    const distance=this.cafeDistance();
    const motif=activeFlag(this.m)?.motif??'default';
    if(this.concert.start(performance.now(),motif,{distance})){
      this.concertWasPlaying=true;this.d.audio.playDeokjeokConcert(motif);
    }
  }
  private stopConcert():void{
    this.concert.cancel();if(this.concertWasPlaying){this.concertWasPlaying=false;this.d.audio.cancelDeokjeokConcert();this.panel.setPerformance(null);}
  }
  private cafeDistance():number{const p=this.p,c=this.layout.zones.C;return p?.mode==='walk'?Math.hypot(p.pl.x-c.x,p.pl.z-c.z):Infinity;}
  tick(p:PlaySession,dt:number,moving:boolean,physicalInput:boolean):void{
    if(this.disposed)return;
    this.p=p;
    this.zone=this.currentZone();
    const blocked=this.d.blocked()||!this.d.playing();
    if(blocked && (this.isOpen||this.concertWasPlaying||this.greeting>0)){this.cancel();}
    if (p.mode==='boat'||p.walkSupport.kind!=='ground') this.dogFollowing=false;
    if(!blocked&&!this.isOpen&&!this.busy){
      const x=p.at.x,z=p.at.z;
      this.d.camera.getWorldDirection(this.viewDir);
      const cameraHeading=Math.atan2(this.viewDir.x,this.viewDir.z);
      const inWorkshop=!!this.zone&&['W','D'].includes(this.zone.id);
      const action=this.machine.tick({region:'deokjeok',x,z,dt,mode:p.mode,moving:moving&&physicalInput&&!p.boat.grounded&&!p.boat.push,
        blocked,ground:this.isGround(p),inWorkshop,pierId:p.mooring?.berth.pierId??null,
        heading:p.boat.h,cameraHeading,flagVisible:Math.hypot(x-(this.d.pier.root.x+this.d.pier.forward.x*this.d.pier.len),z-(this.d.pier.root.z+this.d.pier.forward.z*this.d.pier.len))<=120 && this.d.scene.flagVisible(this.d.camera,this.d.surface),
      },this.m);
      if(action){void this.transition(action);}
    }else this.machine.pause();
    const actions:{id:DeokjeokPanelAction,label:string}[]=[];
    if(!blocked&&!this.isOpen&&p.mode==='walk'&&p.evalAct()===null){
      const z=this.zone?.id;
      if(z==='W'||z==='D')actions.push({id:'workshop',label:z==='W'?DEOKJEOK_COPY.controller_04:DEOKJEOK_COPY.controller_05});
      if(z==='D'&&this.anchored())actions.push({id:'appearance',label:DEOKJEOK_COPY.controller_06});
      if((z==='G'||z==='D')&&this.anchored())actions.push({id:'cabin',label:DEOKJEOK_COPY.controller_07});
      if(z==='C')actions.push({id:'cafe',label:DEOKJEOK_COPY.controller_08});
      if(z==='F'||z==='K')actions.push({id:'observe',label:DEOKJEOK_COPY.controller_09});
      if(z&&['I','W','D','G','C'].includes(z))actions.push({id:'talk',label:DEOKJEOK_COPY.controller_10});
      if(p.mooring?.berth.pierId===this.d.pier.id)actions.push({id:'return',label:DEOKJEOK_COPY.controller_11});
    }
    const key=actions.map(a=>a.id+':'+a.label).join('|');
    if(key!==this.actionsKey){this.actionsKey=key;this.panel.setActions(actions);}
    if(this.concertWasPlaying){
      const s=this.concert.update(performance.now(),{distance:this.cafeDistance(),blocked:blocked||this.isOpen});
      if(!s.playing)this.stopConcert();
      else this.panel.setPerformance(s.measure,DEOKJEOK_COPY.controller_12+s.measure+DEOKJEOK_COPY.controller_13+s.beat+DEOKJEOK_COPY.controller_14+(s.hits.length?' · '+'●'.repeat(s.hits.length):''));
    }
  }
  private async transition(action:Extract<DeokjeokAction,{type:'phase'}>):Promise<void>{
    const expected=this.m;
    this.busy=true;
    try{
      const r=await this.d.journal.updateDeokjeok(action,expected);
      this.machine.settled(action,r.ok);
      if(r.ok&&r.changed&&action.type==='phase'&&action.to==='greeted'&&!this.d.blocked()){
        this.stopConcert();
        const motif=activeFlag(r.memory)?.motif;
        this.replyTimer=6;
        this.panel.setReply(motif==='pine'?DEOKJEOK_COPY.controller_15:motif==='pebble'?DEOKJEOK_COPY.controller_16:DEOKJEOK_COPY.controller_17);
        this.d.toast(DEOKJEOK_COPY.controller_18);
      }
    } finally {this.busy=false;}
  }
  render(dt:number):void{
    if(this.disposed)return;
    const p=this.p, f=activeFlag(this.m);
    this.greeting=Math.max(0,this.greeting-dt);
    if(this.replyTimer>0){this.replyTimer=Math.max(0,this.replyTimer-dt);if(this.replyTimer===0)this.panel.setReply(null);}
    this.d.scene.update({hour:this.d.hour(),delta:dt,playerX:p?.at.x??0,playerZ:p?.at.z??0,
      walking:p?.mode==='walk',reducedMotion:this.d.calm(),season:this.m.season,flag:this.flagTexture,
      raised:f?.phase==='raised'||f?.phase==='greeted',greeting:this.greeting>0,dogFollowing:this.dogFollowing,interaction:this.isOpen});
  }
  dispose():void{this.disposed=true;this.unsub();this.stopConcert();this.panel.destroy();this.flagTexture?.dispose();this.d.scene.dispose();}
}
