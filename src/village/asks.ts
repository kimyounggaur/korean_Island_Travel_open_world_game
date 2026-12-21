import { IJAK_CORE_T, VILLAGE_COPY } from "../ui/texts";
import type { Camera } from 'three';
import { askIds, type AskId, type AskRoute, type VillageAction, type VillageMemory } from '../journal/record-box';
import type { Journal, PhotoView } from '../journal/journal';
import type { PlaySession, ActKind } from '../play/session';
import type { Berth } from '../world/pier-plan';
import type { LightSpec } from '../world/harbor-plan';
import type { IjakLayout } from '../ijak/layout';
import type { IjakScene } from '../render/ijak-scene';
import type { IjakAction } from '../ui/ijak-panel';
import type { Candidate } from '../ijak/action-order';
import { resolveDisplay } from '../ijak/exhibit';
import { VillageReturn, type ReturnChange } from './return';
import { isDoyunLamp, lampAvailable, lampInView, LampCounter } from './lamp';
import { AskPanel, type AskButton } from '../ui/village-ask-panel';

export const ASK_NAMES = {haneul:VILLAGE_COPY.asks.text01,yeonok:VILLAGE_COPY.asks.text02,doyun:VILLAGE_COPY.asks.text03,chorong:VILLAGE_COPY.asks.text04} as const;
export const ASK_TITLES = {haneul:VILLAGE_COPY.asks.text05,yeonok:VILLAGE_COPY.asks.text06,doyun:VILLAGE_COPY.asks.text07} as const;
export type AskSpeaker=keyof typeof ASK_NAMES;
export type AskState='new'|'accepted'|'ready'|'told'|'changed';

export function askRoute(memory:VillageMemory, fallback:AskRoute='buoy-keunpulan'):AskRoute {
  // The selected route is captured when the request is heard; the stored
  // route remains the evidence condition for that request.
  return memory.asks.yeonok?.route ?? fallback;
}
export function requestedPhoto(journal:Journal, route:AskRoute='buoy-keunpulan'):PhotoView|null {
  const original=askRoute(journal.villageMemory,route);
  const photo=journal.pair(original).low;
  if(photo&&photo.level<=-2.4)return photo;
  const fallback=original==='soijak-lookout'&&route==='buoy-keunpulan'?journal.pair(route).low:null;
  return fallback&&fallback.level<=-2.4?fallback:null;
}
export function yeonokReady(journal:Journal,route:AskRoute='buoy-keunpulan'):boolean {
  const original=askRoute(journal.villageMemory,route);
  const valid=new Set([original]);
  if(original==='soijak-lookout'&&route==='buoy-keunpulan')valid.add(route);
  return Object.values(resolveDisplay(journal)).some(f=>f.kind==='photo'&&f.photo.slot==='low'&&f.photo.level<=-2.4&&valid.has(f.photo.vp as AskRoute)&&journal.pair(f.photo.vp).low?.id===f.photo.id);
}
export function askState(id:AskId,journal:Journal,route:AskRoute='buoy-keunpulan'):AskState {
  const record=journal.villageMemory.asks[id];
  if(!record)return 'new';
  if(record.state==='changed'||record.state==='told')return record.state;
  const ready = id==='haneul' ? journal.quiz!==null : id==='yeonok' ? yeonokReady(journal,route) : !!journal.villageMemory.lamp.method;
  return ready?'ready':'accepted';
}

export function preferredPair(journal:Journal):string {
  const pairs=journal.pairedIds.map(id=>({id,p:journal.pair(id)})).filter(({p})=>p.low&&p.high);
  pairs.sort((a,b)=>Math.max(b.p.low!.seq,b.p.high!.seq)-Math.max(a.p.low!.seq,a.p.high!.seq));
  if(pairs[0])return pairs[0].id;
  return journal.pairedIds.find(id=>journal.pair(id).low||journal.pair(id).high)??'buoy-keunpulan';
}
const stateNames:Record<AskState,string>={new:VILLAGE_COPY.asks.text08,accepted:VILLAGE_COPY.asks.text09,ready:VILLAGE_COPY.asks.text10,told:VILLAGE_COPY.asks.text11,changed:VILLAGE_COPY.asks.text12};
function taskText(id:AskId,state:AskState,j:Journal,route:AskRoute):string {
  if(state==='changed') {
    if(id==='haneul')return VILLAGE_COPY.asks.text13;
    if(id==='yeonok')return VILLAGE_COPY.asks.text14;
    return VILLAGE_COPY.asks.text15;
  }
  if(state==='told')return VILLAGE_COPY.asks.text16;
  if(state==='ready')return id==='doyun'?VILLAGE_COPY.asks.text17:id==='haneul'?VILLAGE_COPY.asks.text18:VILLAGE_COPY.asks.text19;
  if(id==='haneul'){
    const p=j.pair(preferredPair(j));
    if(p.low&&p.high)return VILLAGE_COPY.asks.text20;
    if(p.low)return VILLAGE_COPY.asks.text21;
    if(p.high)return VILLAGE_COPY.asks.text22;
    return VILLAGE_COPY.asks.text23;
  }
  if(id==='yeonok')return requestedPhoto(j,route)?VILLAGE_COPY.asks.text24:
    route==='soijak-lookout'?VILLAGE_COPY.asks.text25:VILLAGE_COPY.asks.text26;
  return VILLAGE_COPY.asks.text27;
}
function firstWords(id:AskId, route:AskRoute):string {
  if(id==='haneul')return VILLAGE_COPY.asks.text28;
  if(id==='yeonok')return route==='soijak-lookout'?VILLAGE_COPY.asks.text29:VILLAGE_COPY.asks.text30;
  return VILLAGE_COPY.asks.text31;
}
export interface VillageAskDeps {
  journal:Journal; scene:IjakScene; layout:IjakLayout; light?:LightSpec; camera:Camera;
  ground:(x:number,z:number)=>number;
  walkGate:(x:number,z:number,tx:number,tz:number)=>string;
  blocked:()=>boolean; calm:()=>boolean; simTime:()=>number; lightLevel:()=>number; clockLabel:()=>string;
  toast:(message:string)=>void; notify?:(message:string,id:string)=>void;
  openJournal:(target?:{spotId:string})=>void; openExhibit:(photo:PhotoView)=>void;
  neap?:()=>boolean; route?:AskRoute; exhibitEnabled?:boolean;
}

/** The optional player-facing interaction. Durable readiness comes from the
 * latest real photos/quiz/observation; merely opening the panel never completes an ask. */
export class VillageAsks {
  private readonly panel:AskPanel;
  private readonly visits=new VillageReturn();
  private readonly lampCounter=new LampCounter();
  private readonly unsubscribe:()=>void;
  private p:PlaySession|null=null;
  private talking:AskSpeaker|null=null;
  private lampOpen=false;
  private lampCalm=false;
  private lampSeen=false;
  private lampResult:''|'retry'|'complete'='';
  private lampCheckAt=-Infinity;
  private pending=false;
  private epoch=0;
  private generation:number;
  private records:VillageMemory['asks'];
  private changedQueued=false;
  private returnWrites=0;
  private nearLast=new Set<AskSpeaker>();
  private disposed=false;
  constructor(private readonly d:VillageAskDeps){
    this.panel=new AskPanel(()=>this.close());
    const initial=d.journal.villageMemory;
    this.generation=initial.generation;this.records=initial.asks;
    this.unsubscribe=d.journal.onChange(()=>{
      const memory=d.journal.villageMemory;this.records=memory.asks;
      if(memory.generation!==this.generation){this.generation=memory.generation;this.reset();}
      this.syncDecoration(memory);
      if(this.talking&&!this.pending)this.showTalk(this.talking,false);
    });
    this.syncDecoration(initial);
  }
  get active(){return this.talking!==null||this.lampOpen;}
  get speaker(){return this.talking;}
  enabled(id:AskId){return id==='yeonok'?this.d.exhibitEnabled!==false:id==='doyun'?isDoyunLamp(this.d.light):true;}
  private get route():AskRoute{return this.d.route??'buoy-keunpulan';}
  private safe(p:PlaySession|null=this.p):p is PlaySession {
    return !!p&&p.mode==='walk'&&p.walkSupport.kind==='ground'&&p.walkSupport.y>p.lv&&
      !p.warnOn&&!p.missedOpen&&!p.uiLock&&!this.d.blocked()&&!document.hidden;
  }
  private residentNear(id:AskSpeaker,r:number):boolean {
    if(!this.safe())return false;
    const pose=this.d.scene.visibleResidents()[id];
    const p=this.p!;
    return !!pose?.visible&&Math.hypot(p.at.x-pose.x,p.at.z-pose.z)<=r&&Math.abs(pose.y-p.walkSupport.y)<=1.3&&
      this.d.walkGate(p.at.x,p.at.z,pose.x,pose.z)==='ok';
  }
  private availableLamp():boolean{
    const p=this.p;
    return !!p&&lampAvailable({light:this.d.light,walk:p.mode==='walk',ground:p.walkSupport.kind==='ground'&&p.walkSupport.y>p.lv,
      blocked:!this.safe(p),x:p.at.x,z:p.at.z,uLight:this.d.lightLevel()});
  }
  actions():Candidate[]{
    if(!this.safe()||this.active||this.pending){this.nearLast.clear();return [];}
    const items:Candidate[]=[];
    const seen=new Set<AskSpeaker>();
    const poses=this.d.scene.visibleResidents();
    for(const id of Object.keys(ASK_NAMES) as AskSpeaker[]){
      if(id!=='chorong'&&!this.enabled(id))continue;
      if(!this.residentNear(id,this.nearLast.has(id)?3.8:3))continue;
      seen.add(id);
      const pose=poses[id]!;
      items.push({id:'ask-'+id as IjakAction,target:'ask-'+id,label:ASK_NAMES[id]+(id==='chorong'?VILLAGE_COPY.asks.text78:VILLAGE_COPY.asks.text32),distance:Math.hypot(this.p!.at.x-pose.x,this.p!.at.z-pose.z)});
    }
    this.nearLast=seen;
    if(this.availableLamp())items.push({id:'ask-lamp',target:'ask-lamp',label:VILLAGE_COPY.asks.text33,distance:Math.hypot(this.p!.at.x-this.d.light!.x,this.p!.at.z-this.d.light!.z)});
    return items;
  }
  action(action:IjakAction):boolean {
    if(!action.startsWith('ask-'))return false;
    if(this.active||this.pending||!this.safe())return true;
    if(action==='ask-lamp'){
      if(this.availableLamp())this.openLamp();
      return true;
    }
    const id=action.slice(4) as AskSpeaker;
    if(!(id in ASK_NAMES)||!this.residentNear(id,this.nearLast.has(id)?3.8:3)||id!=='chorong'&&!this.enabled(id))return true;
    this.talking=id;
    this.d.scene.holdResident(id);
    this.showTalk(id);
    return true;
  }
  private showTalk(id:AskSpeaker,focus=true):void {
    const j=this.d.journal;
    const done:AskButton={label:VILLAGE_COPY.asks.text34,run:()=>this.close()};
    if(id==='chorong'){
      this.panel.show(ASK_NAMES[id],VILLAGE_COPY.asks.text35,[done],focus);return;
    }
    const state=askState(id,j,this.route);
    const buttons:AskButton[]=[];
    let words=taskText(id,state,j,this.route);
    const valid=()=>this.talking===id&&this.residentNear(id,3.8);
    if(state==='new'){
      words=firstWords(id,this.route);
      buttons.push({label:VILLAGE_COPY.asks.text36,run:()=>{if(valid())void this.mutate({type:'acceptAsk',id,...(id==='yeonok'?{route:this.route}:{})},()=>this.showTalk(id));}},
        {label:VILLAGE_COPY.asks.text37,run:()=>{
          this.close();
          if(id==='yeonok')this.d.toast(IJAK_CORE_T.talkLine);
        }});
    }else if(state==='ready'){
      words=id==='haneul'?VILLAGE_COPY.asks.text38:id==='yeonok'?VILLAGE_COPY.asks.text39:VILLAGE_COPY.asks.text40;
      buttons.push({label:VILLAGE_COPY.asks.text41,run:()=>{
        const r=j.villageMemory.asks[id];
        if(!valid()||!r||askState(id,j,this.route)!=='ready')return;
        const answer=id==='haneul'?(j.quiz?.ok?VILLAGE_COPY.asks.text42:VILLAGE_COPY.asks.text43):VILLAGE_COPY.asks.text44;
        void this.mutate({type:'tellAsk',id,revision:r.revision,stamp:{title:ASK_NAMES[id]+VILLAGE_COPY.asks.text45+ASK_TITLES[id],clock:this.d.clockLabel(),level:this.p!.lv}},()=>{
          this.panel.show(ASK_NAMES[id],answer,[done],true);
        });
      }},{label:VILLAGE_COPY.asks.text46,run:()=>this.close()});
    } else if(state==='accepted'&&id==='haneul'){
      const vp=preferredPair(j), pair=j.pair(vp);
      if(pair.low||pair.high)buttons.push({label:pair.low&&pair.high?VILLAGE_COPY.asks.text47:VILLAGE_COPY.asks.text48,run:()=>{this.close();this.d.openJournal({spotId:vp});}},done);
      else buttons.push({label:VILLAGE_COPY.asks.text49,run:()=>this.close()});
    } else if(state==='accepted'&&id==='yeonok'){
      const photo=requestedPhoto(j,this.route);
      if(photo){
        words=VILLAGE_COPY.asks.text50;
        buttons.push({label:VILLAGE_COPY.asks.text51,run:()=>{if(valid()&&requestedPhoto(j,this.route)?.id===photo.id){this.close();this.d.openExhibit(photo);}}},{label:VILLAGE_COPY.asks.text46,run:()=>this.close()});
      }else{
        if(this.d.neap?.())words=VILLAGE_COPY.asks.text52;
        else if(j.pair(askRoute(j.villageMemory,this.route)).high)words=VILLAGE_COPY.asks.text53;
        buttons.push(done);
      }
    }else{
      if(state==='told')words=VILLAGE_COPY.asks.text44;
      if(state==='changed'&&id==='yeonok'&&!yeonokReady(j,this.route))words=VILLAGE_COPY.asks.text54;
      buttons.push(done);
    }
    this.panel.show(ASK_NAMES[id],words,buttons,focus);
  }

  private openLamp():void {
    this.lampOpen=true;this.lampCalm=this.lampCalmInitial=this.d.calm();this.lampSeen=false;this.lampResult='';this.lampCounter.reset();this.lampCheckAt=-Infinity;
    this.renderLamp(true);
  }
  private observeVisible():boolean{
    if(!this.availableLamp()||!lampInView(this.d.camera,this.d.light!,this.d.ground))return false;
    if(!this.lampSeen){
      this.lampSeen=true;
      if(!this.d.journal.villageMemory.lamp.observed)void this.d.journal.updateVillage({type:'observeLamp'});
    }
    return true;
  }
  private renderLamp(focus=false):void {
    const close:AskButton={label:VILLAGE_COPY.asks.text34,run:()=>this.close()};
    if(!this.observeVisible()){
      this.lampCounter.reset();this.lampResult='';this.lampSeen=false;
      this.panel.show(VILLAGE_COPY.asks.text55,VILLAGE_COPY.asks.text56,[close],focus);return;
    }
    if(this.lampResult==='complete'){
      this.panel.show(VILLAGE_COPY.asks.text55,VILLAGE_COPY.asks.text57,[close],focus);return;
    }
    if(this.lampCalm){
      this.panel.show(VILLAGE_COPY.asks.text55,this.lampResult==='retry'?VILLAGE_COPY.asks.text58:VILLAGE_COPY.asks.text59,[
        {label:VILLAGE_COPY.asks.text60,run:()=>this.color(true)},{label:VILLAGE_COPY.asks.text61,run:()=>this.color(false)},{label:VILLAGE_COPY.asks.text62,run:()=>this.color(false)},close
      ],focus);return;
    }
    if(this.lampResult==='retry'){
      this.panel.show(VILLAGE_COPY.asks.text55,VILLAGE_COPY.asks.text63,[{label:VILLAGE_COPY.asks.text64,run:()=>{this.lampCounter.reset();this.lampResult='';this.renderLamp(true);}},close],focus);return;
    }
    this.panel.show(VILLAGE_COPY.asks.text55,VILLAGE_COPY.asks.text65+('●'.repeat(this.lampCounter.count)+'○'.repeat(4-this.lampCounter.count)),[
      {label:VILLAGE_COPY.asks.text66,run:()=>this.tapLamp()},{label:VILLAGE_COPY.asks.text67,run:()=>{this.lampCalm=true;this.lampCounter.reset();this.renderLamp(true);}},close
    ],focus);
  }
  private color(ok:boolean):void{
    if(!this.lampOpen||this.pending||!this.observeVisible())return;
    if(ok)this.finishLamp('color');else{this.lampResult='retry';this.renderLamp();}
  }
  private tapLamp():void{
    if(!this.lampOpen||this.pending||this.lampCalm||!this.observeVisible())return;
    const result=this.lampCounter.tap(this.d.simTime());
    if(result==='complete')this.finishLamp('interval');
    else if(result==='retry'){this.lampResult='retry';this.renderLamp(true);}
    else if(result==='waiting')this.renderLamp();
  }
  private finishLamp(method:'interval'|'color'):void{
    void this.mutate({type:'finishLamp',method},()=>{
      this.lampResult='complete';
      this.d.toast(method==='interval'?VILLAGE_COPY.asks.text68:VILLAGE_COPY.asks.text69);
      this.renderLamp(true);
    });
  }

  private async mutate(action:VillageAction,done:()=>void=()=>{}):Promise<void>{
    if(this.pending||this.disposed)return;
    const epoch=this.epoch;
    this.pending=true;
    try{
      const r=await this.d.journal.updateVillage(action);
      if(this.disposed||epoch!==this.epoch)return;
      if(!r.ok){this.d.toast(VILLAGE_COPY.asks.text70);return;}
      done();
    }finally{this.pending=false;}
  }
  private syncDecoration(memory:VillageMemory):void{
    this.d.scene.setVillageChanges(askIds.filter(id=>memory.asks[id]?.state==='changed'));
  }
  private async commitReturn(changes:ReturnChange[]):Promise<void>{
    if(!changes.length||this.disposed)return;
    const journal=this.d.journal;
    const generation=journal.villageMemory.generation;
    this.returnWrites++;
    try{
      // Queue the entire cohort before yielding. Journal serializes writes and
      // rechecks each revision. Paint only from committed journal snapshots.
      const results=await Promise.all(changes.map(c=>journal.updateVillage({type:'returnAsk',...c})));
      if(this.disposed||generation!==journal.villageMemory.generation)return;
      if(results.some((r,i)=>r.ok&&r.changed&&changes[i].phase==='changed'))this.changedQueued=true;
      if(results.some(r=>!r.ok))this.d.toast(VILLAGE_COPY.asks.text70);
    }finally{this.returnWrites--;}
  }
  tick(p:PlaySession,dt:number,moved:boolean,manual:boolean):void{
    this.p=p;
    if(this.disposed)return;
    if(this.talking&&!this.residentNear(this.talking,3.8))this.close();
    if(this.lampOpen){
      if(!this.availableLamp()||this.d.calm()!==this.initialCalm)this.close();
      else if(!this.pending&&!this.talking&&this.d.simTime()-this.lampCheckAt>=.1){this.lampCheckAt=this.d.simTime();this.renderLamp();}
    }
    const plaza=this.d.layout.zones.plaza;
    const blocked=this.d.blocked()||p.uiLock||p.warnOn||p.missedOpen||document.hidden||this.active;
    const changes=this.visits.tick({dt,x:p.at.x,z:p.at.z,mode:p.mode,moving:moved&&manual,blocked,
      ground:p.walkSupport.kind==='ground'&&p.walkSupport.y>p.lv,inPlaza:Math.hypot(p.at.x-plaza.x,p.at.z-plaza.z)<=4&&Math.abs(p.walkSupport.y-plaza.y)<=1.3,
      pierId:p.mooring?.berth.pierId??null},this.records);
    if(changes.length)void this.commitReturn(changes);
    if(this.changedQueued&&!this.returnWrites&&!blocked){
      this.changedQueued=false;
      if(this.d.notify)this.d.notify(VILLAGE_COPY.asks.text71,'village-return-changed');else this.d.toast(VILLAGE_COPY.asks.text71);
    }
  }
  private get initialCalm(){return this.lampCalmInitial;}
  private lampCalmInitial=false;
  act(kind:ActKind|null,before:Berth|null,after:string|null):void{
    if(kind==='land'||kind==='board')this.close();
    void this.commitReturn(this.visits.act(kind,before,after,this.d.journal.villageMemory.asks));
  }
  relocated(destination:string):void{
    this.close();void this.commitReturn(this.visits.relocated(destination,this.d.journal.villageMemory.asks));
  }
  close():void{
    if(this.active){this.epoch++;this.talking=null;this.d.scene.holdResident(null);this.lampOpen=false;this.lampCounter.reset();this.panel.hide();}
  }
  pause():void{this.close();this.visits.pause();}
  reset():void{this.close();this.epoch++;this.visits.reset();this.nearLast.clear();this.changedQueued=false;}
  dispose():void{this.disposed=true;this.reset();this.unsubscribe();this.panel.dispose();}
  private residentHint(id:AskId):string {
    const pose=this.d.scene.residentPlacements()[id];
    if(!pose)return '';
    if(!pose.visible)return VILLAGE_COPY.asks.text76;
    const zone=Object.values(this.d.layout.zones).filter(z=>!!z).sort((a,b)=>Math.hypot(a.x-pose.x,a.z-pose.z)-Math.hypot(b.x-pose.x,b.z-pose.z))[0];
    return zone?VILLAGE_COPY.asks.text77+zone.name:'';
  }
  taskRecords(){
    const j=this.d.journal;
    return askIds.filter(id=>this.enabled(id)&&j.villageMemory.asks[id]).map(id=>{
      const state=askState(id,j,this.route);
      return {id:'village-task-'+id,speaker:id,title:ASK_NAMES[id]+' · '+ASK_TITLES[id],state,detail:taskText(id,state,j,this.route)};
    });
  }
  peopleHtml():string{
    const j=this.d.journal;
    const list=this.taskRecords().map(({id:recordId,speaker:id,title,state,detail})=>{
      const canDrop=state==='accepted'||state==='ready';
      const r=j.villageMemory.asks[id]!;
      const hint=state==='ready'?this.residentHint(id):'';
      return '<article class="village-ask-card" tabindex="-1" data-record-id="'+recordId+'"><h3>'+title+'</h3><strong>'+stateNames[state]+'</strong><p>'+detail+'</p>'+
        (hint?'<p>'+hint+'</p>':'')+
        (id==='haneul'&&state!=='new'&&j.quiz?'<p>'+(j.quiz.ok?VILLAGE_COPY.asks.text72:VILLAGE_COPY.asks.text73)+'</p>':'')+
        (canDrop?'<button type="button" class="btn" data-village-drop="'+id+'" data-revision="'+r.revision+VILLAGE_COPY.asks.text74:'')+'</article>';
    });
    return list.length?list.join(''):VILLAGE_COPY.asks.text75;
  }
  peopleClick(button:HTMLButtonElement):boolean{
    const id=button.dataset.villageDrop as AskId;
    if(!askIds.includes(id))return false;
    const r=this.d.journal.villageMemory.asks[id];
    if(r?.state==='accepted'&&r.revision===Number(button.dataset.revision))void this.mutate({type:'dropAsk',id,revision:r.revision});
    return true;
  }
}
