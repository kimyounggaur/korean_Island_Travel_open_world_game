import { Vector3, type Camera } from 'three';
import type { GameAudio } from '../audio/audio';
import type { Journal } from '../journal/journal';
import type { PlaySession, ActKind } from '../play/session';
import type { Berth } from '../world/pier-plan';
import type { SoijakLayout } from './layout';
import type { SoijakScene } from '../render/soijak-scene';
import { availablePhotos } from '../ijak/exhibit';
import { SoijakPanel } from '../ui/soijak-panel';
import { renderFace, photoSourceKey, asCard, type CardDraft } from './postcard';
import { sameCardContent, type SoijakMemory, type Card, type Display, type Letter } from './memory';
import { saveCard, deleteCard, placeCard } from './cards';
import { SoijakVisitMachine, SOIJAK_PIER_ID } from './visit';
import { markAway, deliverReply, readLetter, removeReadLetter, claimIntro } from './letters';
import { SoijakAmbience, type LocalWeather } from './ambience';
import { twoTides, twoViews } from './comparison';
import { SOIJAK_CONTROLLER_T } from '../ui/texts';


export interface SoijakFeatures { remaster:boolean; promenade:boolean; editor:boolean; mail:boolean; music:boolean }
interface Deps {
  layout:SoijakLayout; scene:SoijakScene; journal:Journal; audio:GameAudio;
  features:SoijakFeatures; playing():boolean; blocked():boolean; otherMusic():boolean; canOpenCabin():boolean;
  syncLocks():void; toast(message:string):void; map(vp:string):void;
  motionReduced():boolean; weather():LocalWeather; viewpointLabel(id:string):string|undefined; quarantine():void; camera:Camera;
}
type Spot={x:number;y:number;z:number};
type Action={id:string;label:string;run:()=>void};
const distance=(a:{x:number;z:number},b:{x:number;z:number})=>Math.hypot(a.x-b.x,a.z-b.z);

export class SoijakController {
  readonly layout:SoijakLayout;
  readonly panel:SoijakPanel;
  private visits=new SoijakVisitMachine();
  private ambience=new SoijakAmbience();
  private current:PlaySession|null=null;
  private busy=false;
  private generation:number;
  private memory:SoijakMemory;
  private actionKey='';
  private exhibitKey='';
  private drawSerial=0;
  private resting=false;
  private telescope=false;

  private spoken=false;
  private greetedReply=false;
  private wasLocal=false;
  private playingUntil=0;
  private disposed=false;
  private unsubscribe:()=>void;
  private introSeen=new Set<string>();
  private letterToken=0;
  private candidates:Action[]=[];
  constructor(private d:Deps){
    this.layout=d.layout; this.memory=d.journal.soijakMemory;this.generation=this.memory.generation;
    this.panel=new SoijakPanel({
      memory:()=>d.journal.soijakMemory,photos:()=>availablePhotos(d.journal),viewpointLabel:d.viewpointLabel,
      save:(draft,expected,generation)=>this.save(draft,expected,generation),
      place:(target,value)=>this.place(target,value),
      deleteCard:id=>this.mutate(m=>deleteCard(m,id)),
      markRead:id=>this.mutate(m=>this.apply(m,readLetter(m,id))),
      removeLetters:ids=>this.mutate(m=>{
        for(const id of ids){const next=removeReadLetter(m,id);if(!next)return false;Object.assign(m,next);}
        return true;
      }),
      onOpenChange:(open)=>{
        d.quarantine(); this.stopMusic(); this.ambience.pause(); if(!open)this.letterToken++;
        this.resting=false; this.telescope=false; this.visits.pause();
        d.syncLocks();
      },
      map:vp=>d.map(vp),onLetterOpen:letter=>this.openLetter(letter),
      playLetter:()=>this.playPhrase(),
      onLetterClose:()=>{this.letterToken++;this.stopMusic();},
      editorEnabled:()=>d.features.editor,mailEnabled:()=>d.features.mail,
      readonly:()=>!d.journal.soijakWritable,
      persistent:()=>d.journal.soijakPersistent,
      onDraw:()=>this.effect('pencil'),onFold:()=>this.effect('fold'),onClip:()=>this.effect('clip'),
      motionReduced:d.motionReduced,toast:d.toast,
    });
    this.unsubscribe=d.journal.onChange(()=>this.changed());
    this.changed();
  }
  get isOpen(){return this.panel.isOpen;}
  get busyMusic(){return performance.now()<this.playingUntil;}
  get paused(){return this.panel.paused;}
  get isResting(){return this.resting;}
  get isTelescope(){return this.telescope;}
  get local(){return this.wasLocal;}
  get telescopeSpot(){return this.d.scene.spots.telescope;}

  state(){return{open:this.isOpen,paused:this.paused,resting:this.resting,telescope:this.telescope,local:this.local,
    actions:this.candidates.map(a=>a.id),spots:this.d.scene.spots,memory:this.d.journal.soijakMemory,placements:this.d.scene.placementReport};}
  private apply(m:SoijakMemory,n:SoijakMemory|null):boolean {if(!n)return false;Object.assign(m,n);return true;}
  private async mutate(fn:(m:SoijakMemory)=>boolean):Promise<boolean>{
    if(this.disposed||this.busy||this.d.journal.isClearing||!this.d.journal.soijakWritable)return false;
    this.busy=true;
    try{
      const ok=await this.d.journal.updateSoijak(this.d.journal.soijakMemory,m=>fn(m)?undefined:false);
      if(!ok)this.d.toast(SOIJAK_CONTROLLER_T.mutate);
      return ok;
    }finally{this.busy=false;}
  }
  private async save(draft:CardDraft,expected:Card|null,generation:number):Promise<Card|null>{
    if(!this.d.features.editor)return null;
    let id:string|undefined;
    const ok=await this.mutate(m=>{
      const card=saveCard(m,draft,expected,generation);id=card?.id;return !!card;
    });
    if(!ok)return null;
    this.d.toast(this.d.journal.storageKind==='idb'?SOIJAK_CONTROLLER_T.save:SOIJAK_CONTROLLER_T.save_2);
    const saved=this.d.journal.soijakMemory.cards.find(c=>c.id===id);
    if(!saved||!sameCardContent(saved,asCard(draft))){this.d.toast(SOIJAK_CONTROLLER_T.save_3);return null;}
    return saved;
  }
  private async place(target:'rack'|'cabin',value:(Display & {clip?:'left'|'right'})|null){
    const ok=await this.mutate(m=>placeCard(m,target,value));if(ok)this.effect('clip');return ok;
  }
  private changed(){
    if(this.disposed)return;
    const m=this.memory=this.d.journal.soijakMemory;
    if(m.generation!==this.generation||this.d.journal.isClearing){
      this.generation=m.generation;this.introSeen.clear();this.panel.clearDraft();this.reset();
    }
    this.d.scene.setMailbox(this.d.features.mail?m.letters.filter(l=>!l.read).length:0);
    const display=m.placements.rack, card=m.cards.find(c=>c.id===display?.cardId);
    const photos=availablePhotos(this.d.journal);
    const face=display?.face==='cover'?card?.cover:display?.face;
    const key=card&&display&&face?JSON.stringify([m.generation,card.id,card.revision,card.answeredRevision,display,photoSourceKey(card[face].source,photos)]):'empty';
    if(key!==this.exhibitKey){
      this.exhibitKey=key;const serial=++this.drawSerial;
      if(card&&display&&face){
        void renderFace(card,face,photos,{width:512,bookmark:display.face==='cover',stamp:card.answeredRevision===card.revision}).then(canvas=>{
          if(serial===this.drawSerial&&!this.disposed)this.d.scene.setExhibit(canvas,{bookmark:display.face==='cover'?card.bookmark:undefined,clip:display.clip,answered:card.answeredRevision===card.revision});
        }).catch(()=>{if(serial===this.drawSerial&&!this.disposed)this.d.scene.setExhibit(null);});
      }else this.d.scene.setExhibit(null);
    }
    this.panel.refresh();
  }
  act(kind:ActKind|null,before:Berth|null,after:string|null,landedAt?:{x:number;z:number}){
    this.visits.act(kind,before,after,this.memory,landedAt);
    if(kind==='land'&&after===SOIJAK_PIER_ID){
      this.spoken=false;this.greetedReply=false;
      this.d.toast(SOIJAK_CONTROLLER_T.act);
    }
    if(kind==='board')this.cancel(false);
  }
  private near(p:PlaySession,spot:Spot|undefined,r:number){
    return !!spot&&p.mode==='walk'&&p.walkSupport.kind==='ground'&&p.walkSupport.y>=p.lv+.1&&
      distance(p.at,spot)<=r&&Math.abs(p.walkSupport.y-spot.y)<=1.5;
  }
  private viewScore(spot:Spot):number{
    this.d.camera.updateMatrixWorld(true);
    const v=new Vector3(spot.x,spot.y+1,spot.z).project(this.d.camera);
    return v.z>1||v.z< -1||Math.abs(v.x)>1.08||Math.abs(v.y)>1.08?Infinity:Math.hypot(v.x,v.y);
  }
  tick(p:PlaySession,_dt:number,rawDt:number,moved:boolean,input:boolean){
    if(this.disposed)return;
    this.current=p;
    const m=this.memory, z=this.layout.zones;
    const blocked=this.d.blocked()||!this.d.playing()||this.d.journal.isClearing;
    this.wasLocal=(p.mode==='walk'&&Object.values(z).some(s=>s&&distance(p.at,s)<48));
    if(blocked){ if(this.isOpen||this.telescope||this.resting||this.actionKey)this.cancel(); }
    if(this.resting&&(input||moved||!this.near(p,this.d.scene.spots.rest,1.8)))this.resting=false;
    if(this.telescope&&(input||moved||!this.near(p,this.d.scene.spots.telescope,1.6)))this.leaveView();
    const ev=this.d.features.mail&&!this.busy?this.visits.tick({
      x:p.at.x,z:p.at.z,dt:rawDt,mode:p.mode,moving:moved&&input,blocked:blocked||this.isOpen,
      ground:p.walkSupport.kind==='ground',inPlaza:this.near(p,z.plaza,3),pierId:p.mooring?.berth.pierId??null
    },m):null;
    if(ev)void this.mutate(draft=>this.apply(draft,ev.kind==='away'?markAway(draft,ev):deliverReply(draft,ev,availablePhotos(this.d.journal)))).then(ok=>{
      if(ok&&ev.kind==='answer'){this.d.toast(SOIJAK_CONTROLLER_T.tick);this.effect('mailbox');}
    });
    const isSpeaking=performance.now()<this.playingUntil;
    const background=this.ambience.tick({dt:rawDt,local:this.near(p,this.d.scene.spots.studio,3.8),blocked:blocked||this.isOpen||this.d.otherMusic(),speaking:isSpeaking,audible:this.d.features.music&&this.d.audio.enabled&&this.d.audio.state==='running'});
    if(background)this.playPhrase('background');
    if(!this.wasLocal&&!this.isOpen&&isSpeaking)this.stopMusic();
    if(blocked||this.isOpen||p.mode!=='walk'||p.evalAct()!==null){this.actions([]);return;}
    this.collectActions(p);
  }
  private actions(list:Action[]){
    const key=list.map(x=>x.id+':'+x.label).join('|');
    this.candidates=list;
    if(key===this.actionKey)return;this.actionKey=key;this.panel.setActions(list);
  }
  private collectActions(p:PlaySession){
    const s=this.d.scene.spots;
    const choices:{spot:Spot;action:Action;radius:number}[]=[];
    const visible=(spot:Spot,q:PlaySession)=>Number.isFinite(this.viewScore(spot))&&this.d.scene.walkGate(q.at.x,q.at.z,spot.x,spot.z)==='ok';
    const add=(spot:Spot|undefined,r:number,id:string,label:string,run:()=>void)=>{
      if(!spot||!this.near(p,spot,r+(this.candidates.some(a=>a.id===id) ? .3 : 0))||!visible(spot,p))return;
      choices.push({spot,radius:r,action:{id,label,run:()=>{if(!this.d.blocked()&&!this.isOpen&&this.current&&this.near(this.current,spot,r)&&visible(spot,this.current)&&!this.current.evalAct())run();}}});
    };
    add(s.studio,2.2,'editor',this.d.features.editor?SOIJAK_CONTROLLER_T.collectActions:SOIJAK_CONTROLLER_T.collectActions_2,()=>this.d.features.editor?this.panel.openEditor():this.panel.openGallery());
    add(s.studio,2.2,'gallery',SOIJAK_CONTROLLER_T.collectActions_3,()=>this.panel.openGallery());
    add(s.rack,2.2,'rack',SOIJAK_CONTROLLER_T.collectActions_4,()=>this.panel.openPlacement('rack'));
    if(this.d.features.mail)add(s.mailbox,1.8,'mail',SOIJAK_CONTROLLER_T.collectActions_5,()=>this.panel.openLetters());
    add(s.rest,1.8,'rest',this.resting?SOIJAK_CONTROLLER_T.collectActions_6:SOIJAK_CONTROLLER_T.collectActions_7,()=>{this.resting=!this.resting;});
    add(s.telescope,1.6,'scope',this.telescope?SOIJAK_CONTROLLER_T.collectActions_8:SOIJAK_CONTROLLER_T.collectActions_9,()=>{this.telescope=!this.telescope;this.d.quarantine();});
    add(s.compare??s.studio,2.2,'compare',SOIJAK_CONTROLLER_T.collectActions_10,()=>this.panel.openCompare());
    if(this.d.scene.minseoPosition.visible)add(this.d.scene.minseoPosition,2,'talk',SOIJAK_CONTROLLER_T.collectActions_11,()=>this.greet());
    choices.sort((a,b)=>this.viewScore(a.spot)-this.viewScore(b.spot)||distance(a.spot,p.at)-distance(b.spot,p.at)||a.action.id.localeCompare(b.action.id));
    this.actions(choices.slice(0,3).map(x=>x.action));
  }
  private greet(){
    const m=this.d.journal.soijakMemory,photos=availablePhotos(this.d.journal);
    let text:string=SOIJAK_CONTROLLER_T.greet_text,choices:Action[]=[
      {id:'map',label:SOIJAK_CONTROLLER_T.choices_label,run:()=>this.d.map('soijak')},{id:'later',label:SOIJAK_CONTROLLER_T.choices_label_2,run:()=>this.panel.close()}];
    if(this.spoken)text=SOIJAK_CONTROLLER_T.greet;
    else if(this.d.features.mail&&!this.greetedReply&&m.letters.some(l=>!l.read)){
      text=SOIJAK_CONTROLLER_T.greet_2;this.greetedReply=true;
      choices=[{id:'back',label:SOIJAK_CONTROLLER_T.greet_label,run:()=>this.panel.openLetters()},{id:'later',label:SOIJAK_CONTROLLER_T.greet_label_2,run:()=>this.panel.close()}];
    }else if(twoTides(photos).A&&twoTides(photos).B){
      text=SOIJAK_CONTROLLER_T.greet_3;
      choices=[{id:'compare',label:SOIJAK_CONTROLLER_T.greet_label_3,run:()=>this.panel.openCompare()},{id:'later',label:SOIJAK_CONTROLLER_T.greet_label_4,run:()=>this.panel.close()}];
    }else if(twoViews(photos).A&&twoViews(photos).B){
      text=SOIJAK_CONTROLLER_T.greet_4;
      choices=[{id:'compare',label:SOIJAK_CONTROLLER_T.greet_label_5,run:()=>this.panel.openCompare()},{id:'later',label:SOIJAK_CONTROLLER_T.greet_label_2,run:()=>this.panel.close()}];
    }else if(!m.cards.length&&this.d.features.editor){
      text=SOIJAK_CONTROLLER_T.greet_5;
      choices=[{id:'editor',label:SOIJAK_CONTROLLER_T.greet_label_6,run:()=>this.panel.openEditor()},{id:'later',label:SOIJAK_CONTROLLER_T.greet_label_7,run:()=>this.panel.close()}];
    }
    this.spoken=true;if(!m.metMinseo)void this.mutate(d=>{d.metMinseo=true;return true;});
    this.panel.openGreeting(text,choices);
  }
  private async openLetter(letter:Letter){
    this.stopMusic();
    if(letter.introSeen||this.introSeen.has(letter.id))return;
    const gen=this.generation,token=++this.letterToken;
    const ok=await this.mutate(m=>this.apply(m,claimIntro(m,letter.id)));
    if(ok||(!this.d.journal.soijakPersistent&&gen===this.generation&&!this.memory.letters.find(l=>l.id===letter.id)?.introSeen)){this.introSeen.add(letter.id);if(gen===this.generation&&token===this.letterToken&&this.panel.currentMode==='letter'&&this.panel.letterId===letter.id)this.playPhrase();}
  }
  private playPhrase(kind:'reply'|'background'='reply'){
    if(!this.d.features.music||this.d.otherMusic())return;
    if(this.d.audio.playSoijakPhrase(kind))this.playingUntil=performance.now()+(kind==='reply'?6000:1700);
  }
  private effect(kind:'pencil'|'fold'|'clip'|'mailbox'){if(this.d.features.music&&!this.d.otherMusic())this.d.audio.playSoijakEffect(kind);}
  private stopMusic(){this.playingUntil=0;this.d.audio.cancelSoijak();}
  leaveView(){this.telescope=false;this.resting=false;}
  pause(){this.visits.pause();this.ambience.pause();if(!this.isOpen)this.stopMusic();}
  cancel(pause=true){if(pause)this.pause();this.stopMusic();this.leaveView();if(this.isOpen)this.panel.cancel();this.actions([]);}
  reset(){this.visits.reset();this.ambience.reset();this.cancel(false);this.spoken=false;this.greetedReply=false;this.wasLocal=false;}
  walkGate(x0:number,z0:number,x1:number,z1:number){return this.d.scene.walkGate(x0,z0,x1,z1);}
  openCabin(){if(this.d.canOpenCabin()&&!this.d.blocked())this.panel.openPlacement('cabin');}
  render(camera:Camera,dt:number,hour:number,calm:boolean,light:number){
    this.d.scene.update(camera.position,dt,hour,calm,light,this.current?.mode==='walk'?this.current.at:undefined,this.isOpen,this.d.weather());
  }
  dispose(){this.disposed=true;this.drawSerial++;this.unsubscribe();this.cancel();this.panel.dispose();this.d.scene.dispose();this.d.scene.group.removeFromParent();}
}
