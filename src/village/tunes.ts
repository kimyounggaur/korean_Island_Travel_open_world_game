import { VILLAGE_COPY } from "../ui/texts";
import { BoxGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, type Scene, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Journal } from '../journal/journal';
import type { IslandId, VillageMemory, VillageAction } from '../journal/record-box';
import type { PlaySession } from '../play/session';
import type { GameAudio } from '../audio/audio';
import { GREETING, greetingEvents, greetingCaption, greetingDuration, greetingActiveIndex, validateDraft, NOTE_KEYS, NOTE_LABELS,
  type NoteKey, type GreetingDraft, type GreetingTimbre } from '../ijak/greeting';
import { soijakPaper, soijakTune, seungTune, type StoryPlacement, type StoryPoint } from './story-places';
import { storyAction, positionStoryAction, storyDialog, button, paragraph, heading } from './story-panel';

type MusicDef={island:string;name:string;speaker:string;song:GreetingDraft;reply:GreetingDraft};
export const ISLAND_TUNES:Record<IslandId,MusicDef>={
  daeijak:{island:VILLAGE_COPY.tunes.text01,name:VILLAGE_COPY.tunes.text02,speaker:VILLAGE_COPY.tunes.text03,song:{keys:[4,3,2,4],gapsMs:[0,360,360,960]},reply:{keys:[2,3,4],gapsMs:[0,360,480]}},
  soijak:{island:VILLAGE_COPY.tunes.text04,name:VILLAGE_COPY.tunes.text05,speaker:VILLAGE_COPY.tunes.text06,song:{keys:[1,2,3,5],gapsMs:[0,320,320,520]},reply:{keys:[5,4,3],gapsMs:[0,420,420]}},
  seungbong:{island:VILLAGE_COPY.tunes.text07,name:VILLAGE_COPY.tunes.text08,speaker:VILLAGE_COPY.tunes.text09,song:{keys:[5,4,3,4,1],gapsMs:[0,400,260,260,520]},reply:{keys:[1,2,1],gapsMs:[0,320,520]}},
};
export const tuneIds=['daeijak','soijak','seungbong'] as const;
export function tuneMatch(song:GreetingDraft,keys:readonly NoteKey[]):'wrong'|'partial'|'complete'{
  const draft=validateDraft(song);
  if(!draft||keys.length>draft.keys.length||keys.some((v,i)=>v!==draft.keys[i]))return 'wrong';
  return keys.length===draft.keys.length?'complete':'partial';
}
export function tuneCaption(song:GreetingDraft):string{
  return song.keys.map((k,i)=>(i>0&&song.gapsMs[i]>=800?VILLAGE_COPY.tunes.text10:'')+k+' '+NOTE_LABELS[k]).join(', ');
}
export function tuneSummary(m:VillageMemory['tunes']):string[]{
  return tuneIds.filter(id=>m.heard.includes(id)||m.learned.includes(id)).map(id=>{
    const d=ISLAND_TUNES[id],to=tuneIds.filter(to=>m.carried.includes(id+'>'+to));
    return d.island+' · '+d.name+' · '+(m.learned.includes(id)?VILLAGE_COPY.tunes.text11:VILLAGE_COPY.tunes.text12)+
      ' · '+greetingCaption(d.song)+(to.length?VILLAGE_COPY.tunes.text13+to.map(x=>ISLAND_TUNES[x].island).join(', '):'');
  });
}
export function carryingTimeline(from:IslandId,to:IslandId){
  const song=greetingEvents(ISLAND_TUNES[from].song,'wood'),reply=greetingEvents(ISLAND_TUNES[to].reply,'accordion');
  return {song,reply,replyAt:greetingDuration(song)+350,end:greetingDuration(song)+350+greetingDuration(reply)};
}

export interface TunesOptions extends StoryPlacement{
  scene:Scene;journal:Journal;enabled:boolean;clock:()=>string;hour:()=>number;toast:(m:string)=>void;
  syncLocks:()=>void;audio:GameAudio;busyMusic:()=>boolean;release:()=>void;
  minseo?:()=>{visible:boolean;x:number;z:number}|undefined;
}
function blocks(parts:{x:number;y:number;z:number;w:number;h:number;d:number;c:number}[]):BufferGeometry{
  const gs=parts.map(p=>{
    const g=new BoxGeometry(p.w,p.h,p.d).translate(p.x,p.y,p.z),c=new Color(p.c),n=g.getAttribute('position').count;
    const colors=new Float32Array(n*3);for(let i=0;i<n;i++)colors.set([c.r,c.g,c.b],i*3);
    g.setAttribute('color',new Float32BufferAttribute(colors,3));return g;
  });const result=mergeGeometries(gs,false);gs.forEach(g=>g.dispose());return result;
}
const patterns=['●','═','◆','△','✦'];
function boardGeometry(){
  return blocks([
    {x:0,y:.54,z:0,w:1.45,h:.11,d:.6,c:0x694b31},
    {x:-.62,y:.27,z:0,w:.12,h:.54,d:.45,c:0x694b31},{x:.62,y:.27,z:0,w:.12,h:.54,d:.45,c:0x694b31},
    ...NOTE_KEYS.map((_k,i)=>({x:(i-2)*.27,y:.67,z:0,w:.23,h:.15,d:.54-i*.06,c:[0xe2b878,0xc69257,0xd4a369,0xc28d55,0xebcb8d][i]})),
  ]);
}
function nuriGeometry(){
  return blocks([
    {x:0,y:.92,z:0,w:.36,h:.52,d:.23,c:0x486e6a},{x:0,y:1.31,z:0,w:.24,h:.29,d:.23,c:0xdfad80},
    {x:0,y:1.47,z:0,w:.3,h:.12,d:.28,c:0xe0b971},
    {x:-.13,y:.35,z:0,w:.13,h:.6,d:.16,c:0x675849},{x:.13,y:.35,z:0,w:.13,h:.6,d:.16,c:0x675849},
    {x:-.25,y:.92,z:0,w:.12,h:.45,d:.14,c:0x486e6a},{x:.25,y:.92,z:0,w:.12,h:.45,d:.14,c:0x486e6a},
  ]);
}
type Mode='free'|'listen'|'practice'|'book'|'carry'|'answer';
const distance=(a:{x:number;z:number},b:{x:number;z:number})=>Math.hypot(a.x-b.x,a.z-b.z);

export class TunesController {
  readonly points:Partial<Record<IslandId,StoryPoint>>;
  readonly ready:boolean;
  private meshes:Mesh[]=[];
  private mat=new MeshStandardMaterial({vertexColors:true,roughness:.90});
  private geo=boardGeometry();
  private nuriGeo=nuriGeometry();
  private nuri:Mesh|undefined;
  private action:HTMLButtonElement;
  private dialog:HTMLDialogElement;
  private current:IslandId|undefined;
  private local:IslandId|undefined;
  private pending:IslandId|undefined;
  private p:PlaySession|null=null;
  private blocked=true;
  private mode:Mode='free';
  private target:IslandId|undefined;
  private keys:NoteKey[]=[];
  private status:HTMLElement;
  private pad:HTMLButtonElement[]=[];
  private serial=0;
  private playing=false;
  private ownedAudio=false;
  private frame:number|undefined;
  private generation:number;
  private unsub:()=>void;
  private readonly visibility=()=>{if(document.hidden)this.close()};
  constructor(private d:TunesOptions){
    this.generation=d.journal.villageMemory.generation;
    this.points={};
    const music=d.layout?.zones.music;
    if(d.enabled&&music)this.points.daeijak={...music,yaw:0};
    if(d.enabled){
      const so=soijakTune(d,soijakPaper(d));if(so)this.points.soijak=so;
      const se=seungTune(d);if(se)this.points.seungbong=se;
      for(const id of ['soijak','seungbong'] as const){
        const p=this.points[id];if(!p)continue;
        const m=new Mesh(this.geo,this.mat);m.position.set(p.x,p.y,p.z);m.rotation.y=p.yaw;
        m.name='village-tune-board-'+id;m.visible=false;this.meshes.push(m);d.scene.add(m);
      }
      if(se){
        const q={x:se.x+Math.sin(se.yaw)*1.5,z:se.z+Math.cos(se.yaw)*1.5};
        const y=d.ground(q.x,q.z);
        if(y>=d.highWater+.1&&d.waterGround(q.x,q.z)>=d.highWater+.1&&!d.blockedGround(q.x,q.z)&&d.gate(se.x,se.z,q.x,q.z)){
          const m=this.nuri=new Mesh(this.nuriGeo,this.mat);m.position.set(q.x,y,q.z);m.rotation.y=se.yaw+Math.PI;m.name='village-resident-nuri';m.visible=false;d.scene.add(m);
        }
      }
    }
    this.ready=d.enabled&&tuneIds.every(id=>!!this.points[id]);
    if(d.enabled&&!this.ready)console.warn(VILLAGE_COPY.tunes.text14,Object.keys(this.points));
    this.action=storyAction('village-tunes-action',VILLAGE_COPY.tunes.text15,()=>this.requestOpen());
    this.dialog=storyDialog('village-tunes-dialog',()=>this.close());
    this.status=paragraph('');this.status.className='village-tune-status';this.status.setAttribute('aria-live','polite');
    this.dialog.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&this.mode==='book'){e.preventDefault();e.stopPropagation();this.menu();return;}
      if(e.repeat&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();return;}
      if(!/^[1-5]$/.test(e.key)||e.altKey||e.metaKey||e.ctrlKey)return;
      e.preventDefault();e.stopPropagation();if(!e.repeat)this.hit(Number(e.key) as NoteKey);
    });
    this.unsub=d.journal.onChange(()=>{
      const g=d.journal.villageMemory.generation;if(g!==this.generation){this.generation=g;this.close();}
    });
    document.addEventListener('visibilitychange',this.visibility);
  }
  get isOpen(){return this.dialog.open}
  get isPlaying(){return this.playing}
  private near(p:PlaySession,id:IslandId,r:number):boolean{
    const q=this.points[id];return !!q&&p.mode==='walk'&&p.walkSupport.kind==='ground'&&p.walkSupport.y>=p.lv+.1&&
      distance(p.at,q)<=r&&Math.abs(p.walkSupport.y-q.y)<=1.3&&this.d.gate(p.at.x,p.at.z,q.x,q.z);
  }
  tick(p:PlaySession,_dt:number,blocked:boolean){
    this.p=p;this.blocked=!this.ready||blocked||p.warnOn||p.missedOpen||document.hidden||this.d.journal.isClearing;
    for(const m of this.meshes)m.visible=this.ready&&distance(p.at,m.position)<=60;
    if(this.nuri)this.nuri.visible=this.ready&&this.d.hour()>=4&&this.d.hour()<20&&distance(p.at,this.nuri.position)<=60;
    if(this.blocked){this.close();this.action.hidden=true;return;}
    this.local=tuneIds.find(id=>this.near(p,id,this.local===id?2.5:2));
    if(this.isOpen&&(!this.current||this.local!==this.current)){this.close();return;}
    if(this.pending){
      if(this.local!==this.pending){this.pending=undefined;}
      else if(!this.d.busyMusic()){const id=this.pending;this.pending=undefined;this.open(id);}
    }
    this.action.hidden=this.isOpen||!this.local||!!p.evalAct();
    if(!this.action.hidden){this.action.textContent=this.local==='daeijak'?VILLAGE_COPY.tunes.text16:VILLAGE_COPY.tunes.text15;positionStoryAction(this.action);}
  }
  private requestOpen(){
    if(this.blocked||this.isOpen||!this.local||!this.p||!this.near(this.p,this.local,2.5))return;
    if(this.d.busyMusic()){this.pending=this.local;this.d.toast(VILLAGE_COPY.tunes.text17);return;}
    this.open(this.local);
  }
  private open(id:IslandId){
    this.current=id;this.d.release();this.menu();this.dialog.showModal();this.action.hidden=true;this.d.syncLocks();
  }
  private menu(){
    const id=this.current;if(!id)return;
    this.cancelPlayback();this.mode='free';this.target=undefined;this.keys=[];
    this.render(VILLAGE_COPY.tunes.text18);
  }
  private render(message:string){
    const id=this.current;if(!id)return;
    const data=ISLAND_TUNES[id],target=this.target??id;
    const h=heading(data.island+VILLAGE_COPY.tunes.text19);
    this.dialog.setAttribute('aria-label',h.textContent??VILLAGE_COPY.tunes.text20);
    this.status.textContent=message;
    const row=document.createElement('div');row.className='village-tune-keys';
    this.pad=NOTE_KEYS.map(k=>{
      const b=button(k+' '+patterns[k-1]+' '+NOTE_LABELS[k],()=>this.hit(k));b.className='village-tune-key';b.dataset.key=String(k);b.disabled=this.playing||this.mode==='book';return b;
    });row.append(...this.pad);
    const intro=this.mode==='book'?paragraph(VILLAGE_COPY.tunes.text21):
      this.mode==='free'?paragraph(VILLAGE_COPY.tunes.text22):
      paragraph(ISLAND_TUNES[target].name+(this.mode==='listen'||this.mode==='answer'?'':' · '+tuneCaption(ISLAND_TUNES[target].song)));
    this.dialog.replaceChildren(h,intro,this.status,row);
    if(this.mode==='book'){
      const list=document.createElement('div');list.className='village-tune-list';
      const greeting=id==='daeijak'?this.d.journal.ijakMemory.greeting:null;
      if(greeting)list.append(paragraph(VILLAGE_COPY.tunes.text23+greetingCaption(greeting)));
      for(const line of tuneSummary(this.d.journal.villageMemory.tunes))list.append(paragraph(line));
      if(!this.d.journal.villageMemory.tunes.learned.length)list.append(paragraph(VILLAGE_COPY.tunes.text24));
      for(const from of this.d.journal.villageMemory.tunes.learned){
        list.append(button(ISLAND_TUNES[from].name+VILLAGE_COPY.tunes.text25,()=>void this.carry(from,false)),
          button(ISLAND_TUNES[from].name+VILLAGE_COPY.tunes.text26,()=>void this.carry(from,true)));
      }
      this.dialog.append(list,button(VILLAGE_COPY.tunes.text27,()=>this.menu()));
    } else if(!this.playing) {
      this.dialog.append(button(this.d.journal.villageMemory.tunes.heard.includes(id)?VILLAGE_COPY.tunes.replay:VILLAGE_COPY.tunes.text28,()=>void this.listen()));
      if(this.d.journal.villageMemory.tunes.heard.includes(id)&&this.mode!=='practice'&&this.mode!=='carry')
        this.dialog.append(button(VILLAGE_COPY.tunes.text29,()=>this.practice(id)));
      if(this.mode!=='free')this.dialog.append(button(VILLAGE_COPY.tunes.text30,()=>this.menu()));
      this.dialog.append(button(VILLAGE_COPY.tunes.text31,()=>{this.cancelPlayback();this.mode='book';this.render('');}));
    }
    if(this.playing)this.dialog.append(button(VILLAGE_COPY.tunes.text32,()=>{this.cancelPlayback();this.menu();}));
    this.dialog.append(button(VILLAGE_COPY.tunes.text33,()=>this.close()));
    // Replacing the focused button otherwise sends number keys to the page body.
    if(this.isOpen){
      this.dialog.scrollTop=0;
      this.dialog.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
    }
  }
  private async save(action:VillageAction){
    const g=this.generation;
    try{const r=await this.d.journal.updateVillage(action);return r.ok&&g===this.generation;}catch{return false;}
  }
  private async listen(){
    if(!this.current||this.playing)return;
    this.mode='listen';this.target=this.current;const serial=++this.serial;const id=this.current;
    if(await this.phrase(ISLAND_TUNES[id].song,'wood',serial)){
      const saved=await this.save({type:'hearTune',id});
      if(this.valid(serial)){this.mode='free';this.render(saved?tuneCaption(ISLAND_TUNES[id].song)+' · '+VILLAGE_COPY.tunes.text34:VILLAGE_COPY.tunes.saveFailed);}
    }
  }
  private practice(id:IslandId){
    this.mode='practice';this.target=id;this.keys=[];this.render(VILLAGE_COPY.tunes.text35);
  }
  private async carry(from:IslandId,direct:boolean){
    if(!this.current||this.playing||!this.d.journal.villageMemory.tunes.learned.includes(from))return;
    this.target=from;this.keys=[];
    if(direct){this.mode='carry';this.render(VILLAGE_COPY.tunes.text36);return;}
    this.mode='answer';const serial=++this.serial;
    if(await this.phrase(ISLAND_TUNES[from].song,'wood',serial))await this.reply(from,serial);
  }
  private setActive(key:NoteKey|null){this.pad.forEach(b=>b.dataset.active=String(key!==null&&Number(b.dataset.key)===key));}
  private hit(key:NoteKey){
    if(!this.isOpen||this.playing||this.mode==='book'||this.mode==='answer'||!this.current)return;
    this.ownedAudio=this.d.audio.tapGreeting(key)||this.ownedAudio;this.setActive(key);
    if(this.mode!=='practice'&&this.mode!=='carry'){this.status.textContent=NOTE_LABELS[key];return;}
    const from=this.target??this.current;this.keys.push(key);
    const match=tuneMatch(ISLAND_TUNES[from].song,this.keys);
    if(match==='wrong'){
      const mode=this.mode;
      this.keys=[];const serial=++this.serial;
      void this.phrase(ISLAND_TUNES[from].song,'wood',serial,VILLAGE_COPY.tunes.text37).then(ok=>{
        if(ok){this.mode=mode;this.render(VILLAGE_COPY.tunes.text38);}
      });
    }else if(match==='partial')this.status.textContent=this.keys.length+' / '+ISLAND_TUNES[from].song.keys.length+VILLAGE_COPY.tunes.text39;
    else {
      const mode=this.mode;const serial=++this.serial;const id=this.current;this.keys=[];
      if(mode==='carry')void this.reply(from,serial,true);
      else {
        this.mode='answer';this.status.textContent=VILLAGE_COPY.tunes.text40;
        void this.save({type:'learnTune',id}).then(ok=>{if(this.valid(serial)){this.mode='free';this.render(ok?VILLAGE_COPY.tunes.text41:VILLAGE_COPY.tunes.text42);}});
      }
    }
  }
  private valid(serial:number){return serial===this.serial&&this.isOpen&&!document.hidden&&!this.blocked&&this.generation===this.d.journal.villageMemory.generation;}
  private async phrase(draft:GreetingDraft,timbre:GreetingTimbre,serial:number,retry?:string):Promise<boolean>{
    if(!this.valid(serial))return false;
    this.playing=true;this.render(retry??tuneCaption(draft));
    const events=greetingEvents(draft,timbre),duration=greetingDuration(events);
    // Keep the full score available to screen readers without re-announcing each beat.
    const step=document.createElement('span');step.setAttribute('aria-hidden','true');step.className='village-tune-step';
    this.dialog.querySelector('h2')?.append(step);
    let last=-1;
    this.ownedAudio=this.d.audio.playGreeting(events,timbre,0)||this.ownedAudio;
    const ok=await this.animate(duration,serial,t=>{
      const i=greetingActiveIndex(events,t);this.setActive(i===null?null:events[i].key);
      if(i!==null&&i!==last){last=i;step.textContent=' · '+(i+1)+' / '+events.length;}
    });
    if(this.valid(serial)){this.playing=false;this.setActive(null);}
    return ok;
  }
  private async reply(from:IslandId,serial:number,direct=false){
    const to=this.current;if(!to||!this.valid(serial))return;
    if(from===to){this.mode='free';this.render(VILLAGE_COPY.tunes.text43);return;}
    // Gap also applies to a manually struck final note.
    this.playing=true;this.mode='answer';this.render(VILLAGE_COPY.tunes.text44);
    if(!await this.animate(350+(direct?GREETING.tailMs:0),serial,()=>{}))return;
    const data=ISLAND_TUNES[to];
    const pose=to==='soijak'?this.d.minseo?.():undefined;
    const atStudio=!!pose?.visible&&!!this.d.studio&&distance(pose,this.d.studio)<=8;
    const name=to==='seungbong'&&!this.nuri?.visible?VILLAGE_COPY.tunes.text45:
      to==='soijak'&&!atStudio?VILLAGE_COPY.tunes.studio:data.speaker;
    if(!await this.phrase(data.reply,'accordion',serial,name+VILLAGE_COPY.tunes.text46+tuneCaption(data.reply)))return;
    const p=this.p;
    const ok=p&&await this.save({type:'carryTune',from,to,stamp:{clock:this.d.clock(),level:p.lv,title:data.island+VILLAGE_COPY.tunes.text47}});
    if(this.valid(serial)){
      const origin=ISLAND_TUNES[from];
      const line=to==='daeijak'?VILLAGE_COPY.tunes.yeonokLine:
        to==='soijak'?(atStudio?VILLAGE_COPY.tunes.minseoLine:VILLAGE_COPY.tunes.studioLine):
        name===data.speaker?VILLAGE_COPY.tunes.nuriLine:VILLAGE_COPY.tunes.shelterLine;
      this.mode='free';
      this.render(origin.island+' '+origin.name+' · '+greetingCaption(origin.song)+' → '+data.island+' '+name+
        VILLAGE_COPY.tunes.text48+tuneCaption(data.reply)+(ok?VILLAGE_COPY.tunes.text49:'')+' '+(ok?line:VILLAGE_COPY.tunes.saveFailed));
    }
  }
  private cancelWait:(()=>void)|undefined;
  private animate(duration:number,serial:number,draw:(ms:number)=>void):Promise<boolean>{
    return new Promise(resolve=>{
      const start=performance.now();
      const end=(ok:boolean)=>{this.frame=undefined;this.cancelWait=undefined;resolve(ok)};
      this.cancelWait=()=>end(false);
      const frame=(now:number)=>{
        if(!this.valid(serial)){end(false);return;}
        const elapsed=Math.max(0,now-start);
        if(elapsed>=duration){end(true);return;}
        draw(elapsed);this.frame=requestAnimationFrame(frame);
      };this.frame=requestAnimationFrame(frame);
    });
  }
  private cancelPlayback(){
    this.serial++;if(this.frame!==undefined)cancelAnimationFrame(this.frame);this.frame=undefined;this.cancelWait?.();
    this.playing=false;this.setActive(null);
    if(this.ownedAudio){this.d.audio.cancelGreeting();this.ownedAudio=false;}
  }
  close(){
    this.pending=undefined;
    if(!this.isOpen)return;
    this.action.hidden=true;
    this.cancelPlayback();this.current=undefined;this.keys=[];this.dialog.close();this.d.release();this.d.syncLocks();
  }
  reset(){this.close();this.action.hidden=true;this.p=null;this.local=undefined;}
  dispose(){this.reset();this.unsub();document.removeEventListener('visibilitychange',this.visibility);this.dialog.remove();this.action.remove();
    this.meshes.forEach(m=>m.removeFromParent());this.nuri?.removeFromParent();this.mat.dispose();this.geo.dispose();this.nuriGeo.dispose();}
}
