import { SEUNGBONG_CONTROLLER_T } from "../ui/texts";
/** Optional island activity: navigation, tides and the journal remain authoritative. */
import { Vector3, type Camera } from 'three';
import type { GameAudio } from '../audio/audio';
import type { Journal } from '../journal/journal';
import type { PlaySession, ActKind } from '../play/session';
import type { Berth } from '../world/pier-plan';
import type { SeungbongScene } from '../render/seungbong-scene';
import { seungbongFixtureGate, type SeungbongLayout, type SeungbongZone, type SeungbongZoneId } from './layout';
import { SeatMotion, SEAT_TOUCH, type SeatId, type SeatedPose } from './seat';
import { SeungbongResidents, makeSeungbongActorAnchors, seungbongActorGround, RESIDENT_NAMES, type ResidentsSnapshot, type SeungbongActorAnchors } from './residents';
import { SeungbongResidentsScene } from '../render/seungbong-residents';
import { ListenMix, Stillness, FocusChoice, availableFocus, makeRecipe, tideClass } from './listen';
import { activeSoundCard, displayedSoundCard, playableRecipe, resolveSoundGreeting, type GreetingRef, type SoundRecipe, type SoundCard, type SoundSite, type SoundFocus, type SeungbongAction, type SeungbongExpected } from './memory';
import { SeungbongVisitMachine } from './visit';
import { visitStatus,replyStatus,stageSeconds,type PendingVisit,type PendingReply,type VisitAction } from './pending';
import { coverSourceKey, renderBasicCover, renderLinkedCover } from './cover';
import { ReplyScore, bellNote } from './score';
import { islandWeather } from '../ijak/ambience';
import { greetingEvents, greetingDuration } from '../ijak/greeting';
import { SeungbongPanel, type SeungbongActionId, type SeungbongContext } from '../ui/seungbong-panel';
import { SeungbongCabin } from './cabin';
import { canInspectSeungbongCabin } from './cabin-safety';

export interface SeungbongFeatures { harbor: boolean; walkway: boolean; listening: boolean; reply: boolean; exhibit: boolean; concert: boolean }
export interface SeungbongDeps {
  layout: SeungbongLayout; scene: SeungbongScene; journal: Journal; audio: GameAudio; features: SeungbongFeatures;
  blocked(): boolean; playing(): boolean; syncLocks(): void; closeSheets(): void; toast(message:string):void;
  clock(): {hour:number;t:number}; reducedMotion(): boolean;
  ground(x:number,z:number):number;
  seatReady?():boolean;
  cabinInputNeutral?():boolean;
}
export const isStarlightHour=(hour:number):boolean=>hour>=19&&hour<21;
const concertLabel=(hour:number):string=>isStarlightHour(hour)?SEUNGBONG_CONTROLLER_T.controller_001:SEUNGBONG_CONTROLLER_T.controller_002;
const sites: Partial<Record<SeungbongZoneId,SoundSite>> = {shelter:'N',forest:'F',workshop:'W',sunset:'S',beach:'P'};
function isSeungbongTrail(p:PlaySession):boolean {
  return p.walkSupport.kind==='promenade'&&p.walkSupport.pathId.startsWith('seungbong-trail-');
}
function near(p:PlaySession,z:SeungbongZone|undefined,extra=0):boolean {
  return !!z && p.mode==='walk' && (p.walkSupport.kind==='ground'||
    ((z.id==='beach'||z.id==='forest')&&isSeungbongTrail(p))) &&
    p.walkSupport.y>=p.lv+.10 && Math.abs(p.walkSupport.y-z.y)<1.3 &&
    Math.hypot(p.pl.x-z.x,p.pl.z-z.z)<=z.radius+extra;
}
const msg: Record<string,string> = {full:SEUNGBONG_CONTROLLER_T.controller_003,conflict:SEUNGBONG_CONTROLLER_T.controller_004,generation:SEUNGBONG_CONTROLLER_T.controller_005,readonly:SEUNGBONG_CONTROLLER_T.controller_006,invalid:SEUNGBONG_CONTROLLER_T.controller_007, 'storage-error':SEUNGBONG_CONTROLLER_T.controller_008};
type Performance = { score:ReplyScore; card:SoundCard|null; award:boolean; world:boolean; assist:boolean; elapsed:number; startDelay:number; started:boolean };
export class SeungbongController {
  readonly layout:SeungbongLayout;
  readonly panel:SeungbongPanel;
  readonly cabin:SeungbongCabin;
  private cabinCheck=0;
  private mix=new ListenMix();
  private still=new Stillness();
  private choice=new FocusChoice();
  private visits=new SeungbongVisitMachine();
  private current:PlaySession|null=null;
  private site:SoundSite|null=null;
  private zone:SeungbongZone|null=null;
  private focus:SoundFocus|null=null;
  private available:SoundFocus[]=[];
  private stillSeconds=0;
  private stageHold=0;
  private autoUsed=false;
  private returnedSound=false;
  private listeningChosen=false;
  private draft:SoundRecipe|null=null;
  private draftExpected:SeungbongExpected|null=null;
  private memoryExpected:SeungbongExpected|null=null;
  private pendingReply:PendingReply|null=null;
  private pendingVisit:PendingVisit|null=null;
  private playback:Performance|null=null;
  private previewLeft=0;
  private previewTotal=10;
  private greetingPreviewRef:GreetingRef|null=null;
  private radioTarget:{id:string;revision:number;generation:number}|null=null;
  private radioGreetingRef:GreetingRef|null=null;
  private playRequest=0;
  private displayKey='';
  private displayEpoch=0;
  private radio=false;
  private pendingRadioReply=false;
  private busy=false;
  private lastGeneration:number;
  private lastActive:string|null;
  private lastCardSignature='';
  private direction=new Vector3();
  private unsubscribe:()=>void;
  private disposed=false;
  private ownGreeting=false;
  private ambient=false;
  private renderedTime=0;
  private residents=new SeungbongResidents();
  private residentScene:SeungbongResidentsScene;
  private anchors:SeungbongActorAnchors;
  private people:ResidentsSnapshot|null=null;
  private readonly seatMotion:SeatMotion;
  private currentNote:number|null=null;
  constructor(private d:SeungbongDeps) {
    this.layout=d.layout;
    this.seatMotion=new SeatMotion(this.layout,d.ground);
    this.anchors=makeSeungbongActorAnchors(this.layout,d.ground);
    this.residentScene=new SeungbongResidentsScene(d.scene.group,this.layout);
    const m=d.journal.seungbongMemory;this.lastGeneration=m.generation;this.lastActive=m.activeCardId;
    this.panel=new SeungbongPanel({
      onOpenChange:open=>{if(open)this.seatMotion.cancel();this.still.reset();this.visits.pause();if(!open){if(!this.panel.isMinimizing)this.stop();this.draft=null;this.draftExpected=null;this.memoryExpected=null;}d.syncLocks();},
      onAction:a=>this.action(a),
      onManual:p=>{if(!this.d.features.listening||!this.validZone()||this.isOpen)return;if(p===null)this.mix.useView();else this.mix.setManual(p);},
      onFocus:f=>{if(!this.d.features.listening||!this.validZone()||this.isOpen)return;this.choice.choose(f,this.available);this.focus=this.choice.focus;},
      onSave:(replaceId,expected)=>this.save(replaceId,expected),
      onEdit:(a,expected)=>this.edit(a,expected),
      onPlay:(card,reply)=>void this.playCard(card,reply),
      onStop:()=>this.stop(),
      onPreview:r=>{if(this.d.features.listening&&this.panel.mode==='capture'&&this.draft===r)this.preview(r);},
      onHearGreeting:ref=>void this.hearGreeting(ref),
      onHearBell:()=>{if(!d.features.exhibit||this.panel.mode!=='workshop'||!this.safe()||!near(this.current!,this.layout.zones.workshop))return;this.stop();d.audio.playSeungbongNotes([{...bellNote(13),time:0,delay:0}]);},
      onHearFocus:focus=>{
        const m=d.journal.seungbongMemory;
        if(!d.features.listening||this.panel.mode!=='cards'||!this.safe()||!m.discovered.includes(focus))return;
        const stored=m.cards.find(c=>c.recipe?.focus===focus)?.recipe;
        const r=stored??makeRecipe({site:focus==='cricket'?'S':focus==='wetStep'||focus==='breaker'?'P':'N',focus,seaPct:50,level:focus==='wetStep'?-1:focus==='breaker'?2:0,minuteOfDay:focus==='cricket'?1080:720,weather:focus==='chime'?'wind':'clear',seed:3713});
        if(r)this.preview(r);
      },
    });
    this.panel.setFeatures(d.features);
    this.cabin=new SeungbongCabin(d.journal,{
      canOpen:()=>this.canOpenCabin(),
      onOpenChange:open=>{this.seatMotion.cancel();this.still.reset();this.visits.pause();this.stop();this.cabin.setAvailable(!open&&this.canOpenCabin());d.syncLocks();},
      onPlay:(card,reply)=>void this.playCard(card,reply),
      onStop:()=>this.stop(),
    });
    this.unsubscribe=d.journal.onChange(()=>this.changed());
    this.changed();
  }
  get isOpen():boolean{return this.panel.isOpen||this.cabin.isOpen;}
  get isPlaying():boolean{return !!this.playback||this.previewLeft>0;}
  get isResting():boolean{return this.seatMotion.id!==null;}
  get seatedPose():SeatedPose|null{return this.seatMotion.pose;}
  productionState(){return {world:this.d.scene.productionState(),residents:this.residentScene.productionState(),rigs:this.residentScene.rigState(),cabin:this.cabin.productionState()};}
  leaveSeat():void{this.seatMotion.leave(this.d.reducedMotion());}
  private canSeat(p:PlaySession):boolean{
    return !!this.d.seatReady?.()&&this.safe()&&!this.isOpen&&p.mode==='walk'&&p.walkSupport.kind==='ground'&&
      p.walkSupport.y>=p.lv+.1&&p.evalAct()===null;
  }
  private seatOptions(p:PlaySession):SeatId[]{
    if(!this.canSeat(p))return [];
    return Object.values(this.layout.seatAccess??{}).filter(a=>a&&Math.hypot(p.pl.x-a.point.x,p.pl.z-a.point.z)<=SEAT_TOUCH&&Math.abs(p.walkSupport.y-a.point.y)<.15)
      .sort((a,b)=>Math.hypot(a.point.x-p.pl.x,a.point.z-p.pl.z)-Math.hypot(b.point.x-p.pl.x,b.point.z-p.pl.z)).map(a=>a.id);
  }
  /** Called immediately after physics; the seat never becomes walk support. */
  updateSeat(p:PlaySession,dt:number,moving:boolean,blocked:boolean):void{
    const entry=this.seatMotion.entry;
    if(entry&&(moving||blocked||!this.canSeat(p)||Math.hypot(p.pl.x-entry.x,p.pl.z-entry.z)>.08||Math.abs(p.walkSupport.y-entry.y)>.12))this.seatMotion.cancel();
    this.seatMotion.update(dt,this.d.reducedMotion());
  }
  get local():boolean{return !!this.current && this.current.mode==='walk' && Object.values(this.layout.zones).some(z=>z&&Math.hypot(z.x-this.current!.at.x,z.z-this.current!.at.z)<55);}
  state(){return {open:this.isOpen,site:this.site,focus:this.focus,seaPct:this.mix.seaPct,still:this.stillSeconds,playing:!!this.playback||this.previewLeft>0,seat:this.seatMotion.id,seatPose:this.seatedPose,seatAngles:{...this.seatMotion.angles},cabin:this.cabin.state,memory:this.d.journal.seungbongMemory,layout:this.layout};}
  private changed():void {
    if(this.disposed)return;
    const m=this.d.journal.seungbongMemory;
    if(m.generation!==this.lastGeneration){this.lastGeneration=m.generation;this.reset();}
    if(m.activeCardId!==this.lastActive){this.lastActive=m.activeCardId;this.visits.reset();this.pendingVisit=null;this.autoUsed=true;this.pendingReply=null;if(this.playback?.award)this.stop();}
    if(this.pendingVisit&&(visitStatus(this.pendingVisit,m)==='obsolete'||!this.busy&&visitStatus(this.pendingVisit,m)==='applied'))this.pendingVisit=null;
    if(this.pendingReply&&(replyStatus(this.pendingReply,m)==='obsolete'||!this.busy&&replyStatus(this.pendingReply,m)==='applied'))this.pendingReply=null;
    const active=activeSoundCard(m);
    const sig=active?active.id+':'+active.soundRevision:'';
    if(this.lastCardSignature!==sig){this.lastCardSignature=sig;if(this.playback?.award&&this.playback.card?.id!==active?.id)this.stop();}
    if(this.playback?.card&&!m.cards.some(c=>c.id===this.playback!.card!.id&&c.soundRevision===this.playback!.card!.soundRevision))this.stop();
    if(this.radioTarget&&!m.cards.some(c=>c.id===this.radioTarget!.id&&c.revision===this.radioTarget!.revision&&m.generation===this.radioTarget!.generation))this.stop();
    if(this.greetingPreviewRef&&!resolveSoundGreeting(this.greetingPreviewRef,this.d.journal.ijakMemory)||
       this.radioGreetingRef&&!resolveSoundGreeting(this.radioGreetingRef,this.d.journal.ijakMemory))this.stop();
    this.refreshDisplay();
    this.panel.updateMemory(m);
    this.panel.setWritable(this.d.journal.seungbongWritable);
    this.panel.setBeachOpen(this.d.features.walkway&&this.layout.longTrailOpen);
    this.cabin.refresh();
  }
  /** Resolve once per source identity, then reject every obsolete async completion. */
  private refreshDisplay():void{
    const journal=this.d.journal;
    const memory=journal.seungbongMemory,card=this.d.features.exhibit?displayedSoundCard(memory):null;
    const key=card?JSON.stringify([memory.generation,card.id,card.revision,coverSourceKey(card.cover,journal)]):'none';
    if(key===this.displayKey)return;
    this.displayKey=key;
    const epoch=++this.displayEpoch;
    this.d.scene.setPostcard(null);
    if(!card)return;
    void renderLinkedCover(card.cover,journal,512).catch(()=>null).then(canvas=>canvas??renderBasicCover(512)).then(canvas=>{
      if(this.disposed||epoch!==this.displayEpoch||this.displayKey!==key||!canvas)return;
      const latest=journal.seungbongMemory,shown=displayedSoundCard(latest);
      if(!shown||JSON.stringify([latest.generation,shown.id,shown.revision,coverSourceKey(shown.cover,journal)])!==key)return;
      this.d.scene.setPostcard(canvas);
    }).catch(()=>{/* Keep the basic island exhibit when source rendering fails. */});
  }
  act(kind:ActKind|null,before:Berth|null,after:string|null):void{
    if(this.d.features.reply){
      const m=this.d.journal.seungbongMemory;
      // Preserve a verified but unsaved departure. A real return may already
      // occur before storage has recovered; verify the landing only after the
      // pending departure has committed.
      const pending=this.pendingVisit;
      if(kind==='land'&&pending?.action.phase==='away'&&visitStatus(pending,m)==='waiting'){
        this.visits.act(kind,before,after,{...m,cards:m.cards.map(c=>c.id===pending.action.id?{...c,phase:'away'}:c)});
      }else this.visits.act(kind,before,after,m);
    }
    if(kind==='land'&&after==='seungbong-pier'){this.autoUsed=false;this.returnedSound=false;this.stageHold=0;this.d.toast(SEUNGBONG_CONTROLLER_T.controller_009);}
    if(kind==='board')this.cancel();
  }
  private safe():boolean{return this.d.features.harbor&&!!this.current&&this.d.playing()&&!this.d.blocked()&&!this.current.warnOn&&!this.current.missedOpen;}
  private canOpenCabin():boolean{
    return this.d.features.exhibit&&this.safe()&&!this.panel.isOpen&&
      canInspectSeungbongCabin(this.current,!!this.d.cabinInputNeutral?.());
  }
  /** Shared existing audio path, with cabin controls separate from the moving
   * vessel's journal radio/minibar. */
  private setPlaying(playing:boolean,label=''):void{
    if(this.cabin.isOpen){this.panel.setPlaying(false);this.cabin.setPlaying(playing,label);}
    else{this.cabin.setPlaying(false);this.panel.setPlaying(playing,label);}
  }
  private setPreviewProgress(elapsed:number):void{
    if(this.cabin.isOpen)this.cabin.setProgress(elapsed);else this.panel.setPreviewProgress(elapsed);
  }
  private validZone():boolean{return this.safe()&&!!this.current&&near(this.current,this.zone??undefined)&&this.current.evalAct()===null;}
  private selectZone(p:PlaySession):SeungbongZone|null{
    const id=this.seatMotion.id??this.seatOptions(p)[0];
    const f=id&&this.layout.fixtures[id],seatZone=f&&this.layout.zones[f.zone];
    if(seatZone)return seatZone;
    return Object.values(this.layout.zones).filter((z):z is SeungbongZone=>!!z&&near(p,z))
      .sort((a,b)=>Math.hypot(p.at.x-a.x,p.at.z-a.z)-Math.hypot(p.at.x-b.x,p.at.z-b.z))[0]??null;
  }
  tick(p:PlaySession,dt:number,distance:number,moveIntent:boolean,camera:Camera):void{
    this.current=p;
    if(!Number.isFinite(dt)||dt<0||dt>.25){this.cancel();return;}
    const blocked=!this.safe();
    this.cabinCheck-=Math.max(0,dt);
    if(blocked||p.mode!=='boat'||moveIntent||Math.abs(p.boat.v)>.1||p.boat.push||p.boat.grounded){
      this.cabin.setAvailable(false);this.cabinCheck=0;
    }else if(this.cabinCheck<=0){
      this.cabin.setAvailable(this.canOpenCabin());this.cabinCheck=.25;
    }
    const m=this.d.journal.seungbongMemory;
    const a=activeSoundCard(m);
    const inStage=near(p,this.layout.zones.stage);
    const inShelter=near(p,this.layout.zones.shelter);
    const speed=dt>0?distance/dt:Infinity;
    const move=moveIntent||speed>=.12;
    if(blocked){if(this.isOpen||this.playback||this.previewLeft>0||this.ambient||this.zone)this.cancel();this.visits.pause();return;}
    if(!this.isOpen){
      const request=this.d.features.reply && !this.busy && !this.pendingVisit ? this.visits.tick({dt,x:p.at.x,z:p.at.z,mode:p.mode,moving:distance>1e-5&&moveIntent,blocked:false,ground:p.walkSupport.kind==='ground',inReturnSite:inShelter||inStage,pierId:p.mooring?.berth.pierId??null},m):null;
      if(request){this.pendingVisit={action:request as VisitAction,generation:m.generation};void this.writeVisit(this.pendingVisit);}
    }
    const zone=this.selectZone(p);
    if(zone?.id!==this.zone?.id){this.zone=zone;this.site=zone?sites[zone.id]??null:null;this.still.reset();this.mix.reset();this.choice.reset();this.listeningChosen=false;}
    const clock=this.d.clock(), minute=Math.floor(clock.hour*60), weather=islandWeather(clock.hour,clock.t);
    if(this.isResting&&(!zone||move||blocked||this.isOpen))this.seatMotion.cancel();
    const player={x:p.at.x,z:p.at.z,y:p.mode==='walk'?p.walkSupport.y:p.lv};
    const pointGround=(x:number,z:number)=>seungbongActorGround(this.layout,this.d.ground,x,z);
    camera.getWorldDirection(this.direction);
    this.people=this.residents.update({anchors:this.anchors,player,dt,hour:clock.hour,active:true,
      onLand:p.mode==='walk'&&p.walkSupport.kind==='ground',warning:p.warnOn,
      blocked:this.isOpen||blocked,ready:a?.phase==='ready',answered:a?.phase==='answered',performing:!!this.playback?.world,
      level:p.lv,facing:{x:this.direction.x,z:this.direction.z},reducedMotion:this.d.reducedMotion(),
      walkable:pointGround,catYieldPoint:this.d.scene.catYieldPoint??undefined,
      sameSupport:(_id,point)=>p.mode==='walk'&&p.walkSupport.kind==='ground'&&Math.abs(point.y-player.y)<.6,
      lineOfSight:(_id,point)=>seungbongFixtureGate(this.layout,player.x,player.z,point.x,point.z)==='ok',
      directionObserved:Math.abs(this.mix.seaPct-50)>10,
    });
    const allowed=!!zone&&!this.isOpen&&p.evalAct()===null;
    this.stillSeconds=this.still.update(dt,speed,moveIntent,allowed);
    if(zone&&this.site&&allowed&&this.d.features.listening){
      this.mix.update(dt,this.direction,zone.seaDirection);
      this.available=availableFocus(this.site,weather,minute,tideClass(p.lv),this.d.features.walkway&&this.layout.longTrailOpen);
      this.focus=this.choice.update(dt,this.site,this.mix.seaPct,this.available);
    }else{this.available=[];this.focus=null;}
    if(!this.playback&&!this.previewLeft&&!this.isOpen&&this.d.features.listening){
      const dist=zone?0:Math.min(...Object.values(this.layout.zones).filter((z):z is SeungbongZone=>!!z).map(z=>Math.hypot(p.at.x-z.x,p.at.z-z.z)));
      const proximity=p.mode==='walk'&&(p.walkSupport.kind==='ground'||isSeungbongTrail(p))?Math.max(0,1-dist/12):0;
      if(proximity>0 || this.ambient){this.ambient=this.d.audio.setSeungbongAmbience(this.mix.seaPct,proximity,weather);}
    }
    if(this.d.features.reply&&!this.playback&&!this.previewLeft&&!this.isOpen&&inShelter&&a?.phase==='ready'&&!this.returnedSound&&playableRecipe(a.recipe)){this.returnedSound=true;this.preview(a.recipe);this.d.toast(SEUNGBONG_CONTROLLER_T.controller_010);}
    this.stageHold=stageSeconds(this.stageHold,dt,inStage&&!this.isOpen&&p.evalAct()===null);
    if(inStage&&!this.radio&&this.stageHold+1e-9>=.40&&a?.phase==='ready'&&this.d.features.reply&&!this.autoUsed&&!this.playback&&!this.busy&&!this.pendingReply&&playableRecipe(a.recipe)){
      this.autoUsed=true;this.startScore(a,true,true,false);
    }
    if(this.playback?.world)this.advancePerformance(dt,inStage&&!this.isOpen&&!blocked,move,this.stillSeconds>=.35);
    if(this.playback&&!this.playback.world&&!this.isOpen)this.advancePerformance(dt,true,false,true);
    if(this.previewLeft>0&&!this.playback&&!this.isOpen&&!this.local&&!this.radio)this.stop();
    if(this.previewLeft>0&&!this.playback&&!this.isOpen){this.previewLeft=Math.max(0,this.previewLeft-dt);this.setPreviewProgress(10*(1-this.previewLeft/this.previewTotal));if(!this.previewLeft)this.stop();}
    if(!allowed||!zone){
      this.panel.setContext(!this.isOpen&&p.evalAct()===null&&this.d.features.reply&&!this.busy&&this.pendingVisit?{action:'retryVisit',label:SEUNGBONG_CONTROLLER_T.controller_026}:null);
      return;
    }
    if(this.isResting)this.setContext({action:'sit',label:SEUNGBONG_CONTROLLER_T.seat_stand});
    else if(inStage&&this.d.features.reply&&a&&(a.phase==='ready'||a.phase==='answered')){
      this.setContext({action:'reply',label:a.phase==='ready'?SEUNGBONG_CONTROLLER_T.controller_011:SEUNGBONG_CONTROLLER_T.controller_012,
        concertLabel:a.phase==='answered'&&this.d.features.concert?concertLabel(clock.hour):undefined,
        canSeason:this.d.features.concert,retry:!!this.pendingReply,message:this.pendingReply?SEUNGBONG_CONTROLLER_T.controller_013:undefined});
    }else if(zone.id==='stage'&&this.d.features.concert){
      this.setContext({action:'concert',label:concertLabel(clock.hour),canSeason:true});
    }else if(zone.id==='workshop'&&this.d.features.exhibit&&!this.listeningChosen){
      this.setContext({action:'workshop',label:SEUNGBONG_CONTROLLER_T.controller_014,canListen:this.d.features.listening&&weather==='wind',message:this.d.features.listening&&weather==='wind'?SEUNGBONG_CONTROLLER_T.controller_015:undefined});
    }else if(this.d.features.listening&&this.site&&this.available.length){
      this.setContext({action:'listen',label:SEUNGBONG_CONTROLLER_T.controller_016,canExhibit:this.d.features.exhibit&&zone.id==='shelter',seaPct:this.mix.seaPct,manual:this.mix.manual,focus:this.focus,available:this.available,still:this.stillSeconds>=.35});
    }else if(zone.id==='shelter'&&this.d.features.exhibit)this.setContext({action:'exhibit',label:SEUNGBONG_CONTROLLER_T.controller_017});
    else if(this.seatOptions(p).length)this.setContext({action:'sit',label:SEUNGBONG_CONTROLLER_T.seat_sit});
    else if(this.pendingVisit&&this.d.features.reply&&!this.busy)this.setContext({action:'retryVisit',label:SEUNGBONG_CONTROLLER_T.controller_026});
    else this.panel.setContext(null);
  }
  private setContext(view:SeungbongContext):void{
    if(this.pendingVisit&&this.d.features.reply&&!this.busy)view.retryVisit=true;
    const people=this.people;
    const dog=people?.actors.find(x=>x.id==='morae');
    view.resident=people?.dialogue?{id:people.dialogue.id,name:RESIDENT_NAMES[people.dialogue.id],dialogue:people.dialogue.text}:people?.nearby?{id:people.nearby,name:RESIDENT_NAMES[people.nearby]}:undefined;
    view.dog=!!(dog?.visible&&this.current&&this.current.mode==='walk'&&this.current.walkSupport.kind==='ground'&&Math.hypot(dog.point.x-this.current.at.x,dog.point.z-this.current.at.z)<=2.2);
    view.followingDog=people?.followingDog;view.seats=this.current?this.seatOptions(this.current):[];view.canSit=view.seats.length>0;view.sitting=this.isResting;
    this.panel.setContext(view);
    if(this.pendingReply&&!this.busy&&!this.playback&&view.action==='reply')this.panel.setReply({elapsed:10,retry:true,message:SEUNGBONG_CONTROLLER_T.controller_018});
  }
  private makeCurrentRecipe(focus=this.focus):SoundRecipe|null{
    const p=this.current;if(!p||!this.site||!focus||!this.available.includes(focus)||!this.d.features.listening||!this.validZone())return null;
    const c=this.d.clock(),minuteOfDay=Math.floor(c.hour*60),weather=islandWeather(c.hour,c.t);
    if(!availableFocus(this.site,weather,minuteOfDay,tideClass(p.lv),this.d.features.walkway&&this.layout.longTrailOpen).includes(focus))return null;
    return makeRecipe({site:this.site,focus,seaPct:this.mix.seaPct,level:p.lv,minuteOfDay,weather});
  }
  private action(a:SeungbongActionId):void{
    if(a==='cards'){
      if(!this.d.features.harbor||!(this.d.features.listening||this.d.features.reply||this.d.features.exhibit)||!this.current||!this.d.playing()||this.current.warnOn||this.current.missedOpen)return;
      this.seatMotion.cancel();this.d.closeSheets();if(!this.safe())return;
      this.stop();this.memoryExpected=this.d.journal.seungbongMemory;
      this.panel.openCards(this.d.journal.seungbongMemory,this.d.journal,this.canEdit());void this.d.journal.refreshSeungbong();return;
    }
    if(!this.safe())return;
    if(a==='sit'||a.startsWith('seat-')){
      if(this.isResting){this.leaveSeat();return;}
      const p=this.current;
      if(!p)return;
      const options=this.seatOptions(p),id=a==='sit'?options[0]:a.slice(5) as SeatId;
      if(id&&options.includes(id)&&this.seatMotion.start(id,{x:p.pl.x,z:p.pl.z,y:p.walkSupport.y},this.d.reducedMotion()))this.residents.yieldSeat();
      return;
    }
    if(this.isResting)this.seatMotion.cancel();
    if(a==='stop'){this.stop();return;}
    if(a==='listen'&&this.d.features.listening&&this.validZone()){this.listeningChosen=true;return;}
    if(a==='talk'&&this.people?.nearby){this.residents.talk(this.people.nearby);return;}
    if(a==='closeTalk'){this.residents.closeDialogue();return;}
    if(a==='dog'){this.residents.setDogFollowing(!this.people?.followingDog);return;}
    if(a==='season'&&this.d.features.concert&&!this.playback&&near(this.current!,this.layout.zones.stage)){this.stop();this.memoryExpected=this.d.journal.seungbongMemory;this.panel.openSeason(this.d.journal.seungbongMemory);return;}
    if(a==='retryVisit'&&this.d.features.reply&&!this.isOpen){if(this.pendingVisit)void this.writeVisit(this.pendingVisit);return;}
    if(a==='retryReply'&&this.d.features.reply){if(this.pendingReply)void this.commitReply();return;}
    if(a==='assist'&&this.d.features.reply){
      if(this.pendingReply){void this.commitReply();return;}
      if(this.playback?.world&&this.playback.award)this.playback.assist=true;
      else {const card=activeSoundCard(this.d.journal.seungbongMemory);if(card?.phase==='ready'&&near(this.current!,this.layout.zones.stage))this.startScore(card,true,true,true);}
      return;
    }
    if(!this.validZone())return;
    const memory=this.d.journal.seungbongMemory;
    if(a==='capture'&&this.stillSeconds>=.35&&!this.isOpen&&!this.draft&&this.d.features.listening){
      const r=this.makeCurrentRecipe();if(!r)return;
      this.stop();this.draft=r;this.draftExpected=memory;
      this.panel.openCapture(r,memory);this.preview(r);
    }else if(a==='workshop'&&this.d.features.exhibit&&this.zone?.id==='workshop'){
      this.stop();this.memoryExpected=memory;this.panel.openWorkshop(memory,this.d.journal);
    }else if(a==='exhibit'&&this.d.features.exhibit&&this.zone?.id==='shelter'){this.stop();this.memoryExpected=memory;this.panel.openCards(memory,this.d.journal);}
    else if(a==='reply'&&this.d.features.reply&&near(this.current!,this.layout.zones.stage)){
      if(this.pendingReply){void this.commitReply();return;}
      const c=activeSoundCard(memory);if(c?.phase==='ready')this.startScore(c,true,true,true);
      else if(c?.phase==='answered')this.startScore(c,false,true,false);
    }else if(a==='concert'&&this.d.features.concert&&near(this.current!,this.layout.zones.stage)&&!this.playback){
      // The start freezes season via ReplyScore. A natural clock crossing at 21:00
      // does not revoke a valid performance; main cancels discontinuities explicitly.
      if(this.d.features.reply&&activeSoundCard(memory)?.phase==='ready')return;
      this.startScore(null,false,true,false);
    }
  }
  private preview(r:SoundRecipe,radio=false):void{
    if(!this.safe()||!playableRecipe(r))return;
    this.stop();this.radio=radio;this.d.audio.playSeungbongRecipe(r,false);this.previewLeft=this.previewTotal=10;this.setPlaying(true,SEUNGBONG_CONTROLLER_T.controller_019);
  }
  async save(replaceId?:string,uiExpected?:SeungbongExpected):Promise<boolean>{
    const r=this.draft,expected=uiExpected??this.draftExpected;
    if(!this.d.features.listening||this.panel.mode!=='capture'||!r||!expected||!this.safe()||!this.validZone()||!this.isOpen||this.busy)return false;
    this.busy=true;
    try{
      const result=await this.d.journal.updateSeungbong({type:'save',recipe:r,replaceId},expected);
      if(result.ok){this.d.toast(result.persisted?SEUNGBONG_CONTROLLER_T.controller_020:SEUNGBONG_CONTROLLER_T.controller_021);this.draft=null;this.draftExpected=null;this.stop();return true;}
      this.panel.setNotice(msg[result.status]??SEUNGBONG_CONTROLLER_T.controller_022);if(result.status==='conflict')this.draftExpected=result.memory;
      return false;
    }finally{this.busy=false;}
  }
  private canEdit():boolean {
    const p=this.current;
    return !!p&&(p.mode==='walk'&&(p.walkSupport.kind==='ground'||isSeungbongTrail(p))&&p.walkSupport.y>=p.lv+.1&&p.evalAct()===null||
      canInspectSeungbongCabin(p,!!this.d.cabinInputNeutral?.()));
  }
  private async edit(action:SeungbongAction,uiExpected?:SeungbongExpected):Promise<boolean>{
    if(!this.safe()||!this.panel.isOpen||this.busy)return false;
    const features=this.d.features;
    if(action.type==='phase'||action.type==='save'||
       action.type==='season'&&(!features.concert||this.panel.mode!=='season')||
       action.type==='activate'&&(!features.reply||this.panel.mode!=='cards')||
       (action.type==='display'||action.type==='delete')&&(!features.exhibit||this.panel.mode!=='cards')||
       action.type==='edit'&&(!features.exhibit||(this.panel.mode!=='cards'&&this.panel.mode!=='workshop')))return false;
    if(this.panel.mode==='workshop'&&action.type==='edit'&&('cover' in action||'greetingRef' in action))return false;
    if(!this.canEdit()){this.panel.setNotice(SEUNGBONG_CONTROLLER_T.controller_023);return false;}
    this.busy=true;
    try{
      const r=await this.d.journal.updateSeungbong(action,uiExpected??this.memoryExpected??this.d.journal.seungbongMemory);this.memoryExpected=r.memory;
      if(!r.ok){this.panel.setNotice(msg[r.status]??SEUNGBONG_CONTROLLER_T.controller_024);return false;}
      return true;
    }finally{this.busy=false;}
  }
  private async writeVisit(pending:PendingVisit):Promise<void>{
    if(this.busy||!this.d.features.reply||this.pendingVisit!==pending)return;
    this.busy=true;
    try{
      await this.d.journal.refreshSeungbong();
      if(this.pendingVisit!==pending||!this.d.features.reply||!this.safe())return;
      const m=this.d.journal.seungbongMemory;
      if(visitStatus(pending,m)!=='waiting'){this.pendingVisit=null;return;}
      const r=await this.d.journal.updateSeungbong(pending.action,m);
      if(this.pendingVisit!==pending)return;
      if(r.ok||visitStatus(pending,r.memory)==='applied'){
        this.pendingVisit=null;
        if(pending.action.phase==='ready')this.d.toast(SEUNGBONG_CONTROLLER_T.controller_025);
      }else if(visitStatus(pending,r.memory)==='obsolete')this.pendingVisit=null;
      else this.d.toast(msg[r.status]??SEUNGBONG_CONTROLLER_T.controller_026);
    }finally{this.busy=false;}
  }
  private async hearGreeting(ref:GreetingRef):Promise<void>{
    if(!this.d.features.exhibit||this.panel.mode!=='cards'||!this.safe()||!this.isOpen)return;
    this.stop();const request=this.playRequest;
    await this.d.journal.refreshSeungbong();
    if(!this.safe()||!this.isOpen||request!==this.playRequest)return;
    const greeting=resolveSoundGreeting(ref,this.d.journal.ijakMemory);
    if(!greeting){this.panel.setNotice(SEUNGBONG_CONTROLLER_T.controller_027);return;}
    // Preview the player's existing greeting; never generate, modify or save an Ijak greeting here.
    const events=greetingEvents(greeting,'wood');
    this.ownGreeting=this.d.audio.playGreeting(events,'wood',0);
    this.greetingPreviewRef=ref;this.previewLeft=this.previewTotal=greetingDuration(events)/1000;
    this.setPlaying(true,SEUNGBONG_CONTROLLER_T.controller_028);
  }
  private async playCard(card:SoundCard,reply:boolean):Promise<void>{
    if(!this.safe()||!(this.panel.mode==='cards'||this.cabin.isOpen)||reply&&!this.d.features.reply)return;
    const generation=this.d.journal.seungbongMemory.generation;
    this.stop();const request=this.playRequest;
    await this.d.journal.refreshSeungbong();
    if(request!==this.playRequest)return;
    const m=this.d.journal.seungbongMemory;
    const fresh=m.generation===generation?m.cards.find(c=>c.id===card.id&&c.revision===card.revision):null;
    if(!fresh||!playableRecipe(fresh.recipe)||!this.safe()||!this.isOpen||
      this.cabin.isOpen&&!this.canOpenCabin()){if(this.cabin.isOpen)this.cabin.setNotice(SEUNGBONG_CONTROLLER_T.controller_029);else this.panel.setNotice(SEUNGBONG_CONTROLLER_T.controller_029);return;}
    const greeting=resolveSoundGreeting(fresh.greetingRef,this.d.journal.ijakMemory);
    const wantsReply=reply&&fresh.phase==='answered';
    if(greeting){
      this.radio=true;this.pendingRadioReply=wantsReply;this.radioGreetingRef=fresh.greetingRef;
      const events=greetingEvents(greeting,'wood');this.ownGreeting=this.d.audio.playGreeting(events,'wood',0);
      this.playback={score:new ReplyScore(),card:fresh,award:false,world:false,assist:false,elapsed:0,startDelay:greetingDuration(events)/1000,started:false};
      this.setPlaying(true,SEUNGBONG_CONTROLLER_T.controller_030);
    }else if(wantsReply){this.startScore(fresh,false,false,false);this.radio=true;}
    else this.preview(fresh.recipe,true);
    this.radioTarget={generation,id:fresh.id,revision:fresh.revision};
  }
  private startScore(card:SoundCard|null,award:boolean,world:boolean,assist:boolean):void{
    if(award&&(this.pendingReply||this.busy)||card&&(!playableRecipe(card.recipe)||!this.d.features.reply)||!card&&!this.d.features.concert)return;
    this.stop();
    const score=new ReplyScore(card?{fixedBellBeat:award?undefined:card.bellBeat??undefined}:{season:this.d.journal.seungbongMemory.season,concert:true});
    this.playback={score,card,award,world,assist,elapsed:0,startDelay:0,started:true};
    if(card&&playableRecipe(card.recipe)){this.d.audio.playSeungbongRecipe(card.recipe,false);this.d.audio.setSeungbongDucking(true);}
    this.setPlaying(true,award?SEUNGBONG_CONTROLLER_T.controller_031:card?SEUNGBONG_CONTROLLER_T.controller_032:concertLabel(this.d.clock().hour));
    if(world)this.panel.setReply({elapsed:0,allowAssist:award,message:SEUNGBONG_CONTROLLER_T.controller_033});
    const first=score.advance(0,{valid:true,still:false,moving:false,assist});this.d.audio.playSeungbongNotes(first.notes);
  }
  private advancePerformance(dt:number,valid:boolean,moving:boolean,still:boolean):void{
    const p=this.playback;if(!p)return;
    if(!valid||!Number.isFinite(dt)||dt<0||dt>.25){this.stop();return;}
    if(p.startDelay>0||!p.started){
      p.elapsed+=dt;p.startDelay-=dt;
      this.setPreviewProgress(10*p.elapsed/(p.elapsed+Math.max(0,p.startDelay)));
      if(p.startDelay>0)return;
      if(!p.started){
        p.started=true;const reply=this.pendingRadioReply,target=this.radioTarget;
        if(p.card&&playableRecipe(p.card.recipe)){
          if(reply){this.startScore(p.card,false,false,false);this.radio=true;}
          else this.preview(p.card.recipe,true);
          this.radioTarget=target;
        }
        return;
      }
    }
    if(p.assist&&moving)p.assist=false;
    const f=p.score.advance(dt,{valid,still,moving,assist:p.assist});
    if(f.cancelBell)this.d.audio.cancelSeungbongBell();
    this.d.audio.playSeungbongNotes(f.notes);
    this.currentNote=f.strikes.at(-1)?.midi??(f.rest?null:this.currentNote);
    if(p.world)this.panel.setReply({elapsed:f.elapsed,rest:f.rest,raised:f.raised,answered:!!p.score.bellBeat,
      allowAssist:p.award,retry:!!this.pendingReply&&!this.busy,message:f.rest&&p.award?SEUNGBONG_CONTROLLER_T.controller_034:undefined});
    else this.setPreviewProgress(f.elapsed);
    if(p.award&&f.bellBeat&&p.card&&!this.pendingReply){this.pendingReply={id:p.card.id,soundRevision:p.card.soundRevision,beat:f.bellBeat,generation:this.d.journal.seungbongMemory.generation};void this.commitReply();}
    if(f.done||f.stopped||!p.world&&f.elapsed>=10){const failed=p.award&&!p.score.bellBeat;this.stop();if(failed)this.d.toast(SEUNGBONG_CONTROLLER_T.controller_035);}
  }
  private async commitReply():Promise<void>{
    const pending=this.pendingReply;
    if(!pending||this.busy||!this.d.features.reply)return;
    this.busy=true;
    try{
      await this.d.journal.refreshSeungbong();
      if(this.pendingReply!==pending||!this.d.features.reply)return;
      const m=this.d.journal.seungbongMemory;
      if(replyStatus(pending,m)!=='waiting'){this.pendingReply=null;return;}
      const r=await this.d.journal.updateSeungbong({type:'phase',phase:'answered',id:pending.id,soundRevision:pending.soundRevision,bellBeat:pending.beat},m);
      const status=replyStatus(pending,r.memory);
      if(this.pendingReply!==pending)return;
      if(r.ok||status==='applied'){this.pendingReply=null;this.d.toast(r.persisted?SEUNGBONG_CONTROLLER_T.controller_036:SEUNGBONG_CONTROLLER_T.controller_037);}
      else if(status==='obsolete')this.pendingReply=null;
      else{this.panel.setNotice(msg[r.status]??SEUNGBONG_CONTROLLER_T.controller_018);this.panel.setReply({elapsed:10,answered:false,retry:true,message:SEUNGBONG_CONTROLLER_T.controller_018});this.d.toast(SEUNGBONG_CONTROLLER_T.controller_018);}
    }finally{this.busy=false;}
  }
  tickPaused(dt:number):void{
    if(!Number.isFinite(dt)||dt<0||dt>.25||!this.safe()||this.cabin.isOpen&&!this.canOpenCabin()){this.cancel();return;}
    this.current&&this.visits.pause();
    if(this.playback&&!this.playback.world)this.advancePerformance(dt,true,false,true);
    if(this.previewLeft>0){this.previewLeft=Math.max(0,this.previewLeft-dt);this.setPreviewProgress(10*(1-this.previewLeft/this.previewTotal));if(this.previewLeft===0)this.stop();}
  }
  render(camera:Camera,dt:number,hour:number,reduced:boolean):void{
    this.renderedTime+=dt;
    const m=this.d.journal.seungbongMemory,shown=this.d.features.exhibit?displayedSoundCard(m):null, card=this.d.features.reply?activeSoundCard(m):null;
    this.d.scene.update(camera.position,{elapsed:this.renderedTime,calm:reduced,seaPct:shown?.recipe?.seaPct??this.mix.seaPct,replied:(shown??card)?.phase==='answered',note:this.currentNote,season:this.d.features.concert?m.season:'base',night:hour>=17||hour<4,waterLevel:this.current?.lv,wind:islandWeather(hour,this.d.clock().t)==='wind',seatAngles:this.seatMotion.angles});
    if(this.people)this.residentScene.update(this.people,{camera:camera.position,elapsed:this.renderedTime,scoreTime:this.playback?.world?this.playback.score.elapsed:undefined,reducedMotion:reduced,season:!this.d.features.concert||m.season==='base'?'default':m.season,hour});
  }
  private stop():void{
    this.playRequest++;this.radioTarget=null;this.radioGreetingRef=null;this.greetingPreviewRef=null;
    if(this.playback||this.previewLeft>0||this.ambient||this.d.audio.seungbongVoiceCount>0)this.d.audio.cancelSeungbong();
    if(this.ownGreeting){this.d.audio.cancelGreeting();this.ownGreeting=false;}
    this.ambient=false;this.playback=null;this.previewLeft=0;this.previewTotal=10;this.currentNote=null;this.radio=false;this.pendingRadioReply=false;
    this.setPlaying(false);this.panel.setReply(null);
  }
  escape():void{if(this.cabin.isOpen)this.cabin.close();else if(this.panel.isOpen)this.panel.escape();}
  cancel():void{
    this.visits.pause();this.still.reset();this.stageHold=0;this.stop();this.draft=null;this.draftExpected=null;
    this.panel.setContext(null);this.zone=null;this.site=null;this.seatMotion.cancel();this.residents.closeDialogue();this.residents.setDogFollowing(false);
    if(this.panel.isOpen)this.panel.close();if(this.cabin.isOpen)this.cabin.close();this.cabin.setAvailable(false);this.cabinCheck=0;
  }
  reset():void{this.cancel();this.visits.reset();this.pendingReply=null;this.pendingVisit=null;this.autoUsed=false;this.returnedSound=false;this.zone=null;this.site=null;this.mix.reset();this.choice.reset();this.residents.reset();}
  dispose():void{this.reset();this.disposed=true;this.displayEpoch++;this.unsubscribe();this.panel.dispose();this.cabin.dispose();this.residentScene.dispose();this.d.scene.dispose();}
}
