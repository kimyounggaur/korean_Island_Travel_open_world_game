import { VILLAGE_COPY } from "../ui/texts";
import { Mesh, MeshStandardMaterial, PlaneGeometry, BoxGeometry, DoubleSide, type Scene } from 'three';
import type { Journal } from '../journal/journal';
import type { ChainRecord, VillageAction } from '../journal/record-box';
import type { PlaySession, ActKind } from '../play/session';
import { inReturnPlaza, IJAK_VISIT, IJAK_PIER_ID } from '../ijak/visit';
import { noteText } from './notes';
import { thresholds } from '../photo/kind';
import { seungPaper, soijakPaper, type StoryPlacement, type StoryPoint } from './story-places';
import { storyAction, positionStoryAction, storyDialog, button, paragraph, heading } from './story-panel';

export const CHAIN_ID='tidal-path';
type State=ChainRecord['state'];
const radius=(a:{x:number;z:number},b:{x:number;z:number})=>Math.hypot(a.x-b.x,a.z-b.z);
export function chainText(state:State):string{
  switch(state){
    case 'hidden':return VILLAGE_COPY.chain.text01;
    case 'first':return VILLAGE_COPY.chain.text02;
    case 'second':return VILLAGE_COPY.chain.text03;
    case 'observe':return VILLAGE_COPY.chain.text04;
    case 'awaitDaeijak':return VILLAGE_COPY.chain.text05;
    case 'returned':return VILLAGE_COPY.chain.text06;
  }
}
export function chainHint(state:State):string{
  return state==='first'?VILLAGE_COPY.chain.text07:
    state==='second'?VILLAGE_COPY.chain.text08:
    state==='observe'?VILLAGE_COPY.chain.text09:
    state==='awaitDaeijak'?VILLAGE_COPY.chain.text10:VILLAGE_COPY.chain.text11;
}
/** Only reprint clues that were explicitly opened. Never index the destinations. */
export function chainHistory({state,readHigh}:ChainRecord,readLast:boolean):string{
  if(state==='hidden')return '';
  const t=VILLAGE_COPY.chain;
  const done=state==='awaitDaeijak'||state==='returned';
  const current=VILLAGE_COPY.main.text01+chainText(state)+VILLAGE_COPY.main.text02+chainHint(state)+'</p></details>';
  if(state==='first')return current+'</section>';
  const entries=[[t.board,chainText('first')],[t.text14,chainText('second')]];
  if(state==='observe'||(done&&readHigh))entries.push([t.text15,chainText('observe')]);
  if(done)entries.push([t.text15,t.text16+' '+t.last]);
  if(state==='returned'&&readLast)entries.push([t.board,noteText(12)]);
  return current+'<details data-chain-history><summary>'+t.archive+'</summary>'+
    entries.map(([title,line])=>'<h4>'+title+'</h4><p>'+line+'</p>').join('')+'</details></section>';
}
export function chainLowReady(state:State,standing:boolean,near:number,water:number,low:number,blocked:boolean):boolean{
  return state==='observe'&&standing&&!blocked&&Number.isFinite(near)&&near<=12&&Number.isFinite(water)&&Number.isFinite(low)&&water<=low;
}
export interface ChainOptions extends StoryPlacement {
  scene:Scene; journal:Journal; enabled:boolean; clock:()=>string; toast:(m:string)=>void; syncLocks:()=>void;
}
export class ChainController {
  readonly first:StoryPoint|null;
  readonly second:StoryPoint|null;
  readonly enabled:boolean;
  private readonly geometry=new PlaneGeometry(.38,.49);
  private readonly material=new MeshStandardMaterial({color:0xf5dd99,roughness:1,side:DoubleSide});
  private readonly stakeGeometry=new BoxGeometry(.07,1.24,.07);
  private readonly stakeMaterial=new MeshStandardMaterial({color:0x755a37,roughness:1});
  private readonly papers:Mesh[]=[];
  private action:HTMLButtonElement;
  private dialog:HTMLDialogElement;
  private p:PlaySession|null=null;
  private lastBlocked=true;
  private writing=false;
  private serial=0;
  private plazaSeconds=0;
  private readonly unsub:()=>void;
  private generation:number;
  private progress:ChainRecord;
  private readonly vp:StoryPlacement['viewpoints'][number]|undefined;
  private readonly visibility=()=>{if(document.hidden)this.close()};
  constructor(private readonly d:ChainOptions){
    const initial=d.journal.villageMemory;
    this.generation=initial.generation;this.progress=initial.chain;
    this.first=d.enabled?soijakPaper(d):null;
    this.vp=d.viewpoints.find(v=>v.id==='seungbong-beach');
    this.second=d.enabled&&this.vp?seungPaper(d,this.vp):null;
    this.enabled=d.enabled&&!!this.first&&!!this.second;
    if(d.enabled&&!this.enabled)console.warn(VILLAGE_COPY.chain.text12,{first:!!this.first,second:!!this.second});
    for(const [point,id] of [[this.first,'first'],[this.second,'second']] as const){
      if(!this.enabled||!point)continue;
      const paper=new Mesh(this.geometry,this.material);
      paper.position.set(point.x,point.y+1,point.z);
      // A small wooden stake keeps the two-triangle paper visibly attached to dry land.
      const stake=new Mesh(this.stakeGeometry,this.stakeMaterial);stake.position.set(0,-.38,-.045);paper.add(stake);
      paper.rotation.y=point.yaw;paper.name='village-chain-paper-'+id;paper.visible=false;d.scene.add(paper);this.papers.push(paper);
    }
    this.action=storyAction('village-chain-action',VILLAGE_COPY.chain.text13,()=>this.read());
    this.dialog=storyDialog('village-chain-dialog',()=>this.close());
    this.unsub=d.journal.onChange(()=>{
      const {generation:g,chain}=d.journal.villageMemory;
      this.progress=chain;
      if(g!==this.generation){this.generation=g;this.serial++;this.writing=false;this.plazaSeconds=0;this.close();}
      this.models();
    });
    document.addEventListener('visibilitychange',this.visibility);
  }
  get isOpen(){return this.dialog.open}
  private get state(){return this.progress.state}
  get activePoint():StoryPoint|null{return this.enabled?(this.state==='first'?this.first:this.state==='second'||this.state==='observe'?this.second:null):null;}
  private currentPaper():StoryPoint|null{
    return this.state==='first'?this.first:this.state==='second'?this.second:null;
  }
  private models(){
    const active=this.activePoint;
    this.papers.forEach((p,i)=>p.visible=active===(i===0?this.first:this.second));
  }
  private dryStanding(p:PlaySession){return p.mode==='walk'&&p.walkSupport.kind==='ground'&&p.walkSupport.y>=p.lv+.1;}
  private canRead(p:PlaySession,spot:StoryPoint):boolean{
    return this.dryStanding(p)&&radius(p.at,spot)<=2.5&&Math.abs(spot.y-p.walkSupport.y)<=1.3&&this.d.gate(p.at.x,p.at.z,spot.x,spot.z);
  }
  private async save(action:VillageAction){
    const generation=this.generation;
    try {
      const result=await this.d.journal.updateVillage(action);
      return result.ok&&generation===this.generation;
    }catch{return false;}
  }
  private read(){
    const p=this.p,spot=this.currentPaper(),from=this.state;
    if(this.writing||this.lastBlocked||this.isOpen||!p||!spot||!this.canRead(p,spot)||(from!=='first'&&from!=='second'))return;
    const title=from==='first'?VILLAGE_COPY.chain.text14:VILLAGE_COPY.chain.text15;
    const low=from==='second'&&!!this.vp&&chainLowReady('observe',true,radius(p.at,this.vp),p.lv,thresholds(this.vp,-.5).low,false);
    const text=from==='first'?chainText('second'):low?VILLAGE_COPY.chain.text16:chainText('observe');
    this.writing=true;const serial=++this.serial;
    // Capture water and clock at the click. Persist a low reading and its stamp in one transaction.
    const action:VillageAction=low?{type:'readAndFinishChain',stamp:{title:VILLAGE_COPY.chain.text19,clock:this.d.clock(),level:p.lv}}:{type:'readChain',from};
    void this.save(action).then(ok=>{
      if(serial!==this.serial)return;this.writing=false;
      if(!ok||this.lastBlocked||this.p!==p||!this.canRead(p,spot))return;
      if(low)this.d.toast(VILLAGE_COPY.chain.last);
      this.dialog.replaceChildren(heading(title),paragraph(text),button(VILLAGE_COPY.chain.text17,()=>{
        if(!this.dialog.querySelector('[data-hint]')){const q=paragraph(low?VILLAGE_COPY.chain.lowHint:chainHint(this.state));q.dataset.hint='1';this.dialog.append(q);}
      }),button(VILLAGE_COPY.chain.text18,()=>this.close()));
      this.dialog.setAttribute('aria-label',title);this.dialog.showModal();this.action.hidden=true;this.d.syncLocks();
    });
  }
  private finishIfReady(p:PlaySession){
    if(this.writing||!this.vp||!chainLowReady(this.state,this.dryStanding(p),radius(p.at,this.vp),p.lv,thresholds(this.vp,-.5).low,this.lastBlocked))return;
    this.writing=true;const serial=++this.serial;
    void this.save({type:'finishChain',stamp:{title:VILLAGE_COPY.chain.text19,clock:this.d.clock(),level:p.lv}}).then(ok=>{
      if(serial!==this.serial)return;this.writing=false;
      if(ok)this.d.toast(chainText('awaitDaeijak'));
    });
  }
  act(kind:ActKind|null,afterPierId:string|null){
    this.plazaSeconds=0;
    if(kind!=='land'||afterPierId!==IJAK_PIER_ID||this.state!=='awaitDaeijak'||this.progress.returnPhase==='landed')return;
    // Only a completed landing event can mark arrival. No chart selection hook.
    void this.save({type:'returnChain',phase:'landed'});
  }
  tick(p:PlaySession,dt:number,blocked:boolean){
    this.p=p;this.lastBlocked=!this.enabled||blocked||p.missedOpen||p.warnOn||document.hidden||this.d.journal.isClearing;
    if(this.lastBlocked){this.close();this.plazaSeconds=0;return;}
    this.models();
    // A restored boat or a different landing cannot inherit a previous visit to the plaza.
    if(!this.writing && this.progress.returnPhase==='landed' &&
        (p.mode!=='walk'||p.mooring?.berth.pierId!==IJAK_PIER_ID)){
      this.writing=true;const serial=++this.serial;
      void this.save({type:'returnChain',phase:'away'}).then(()=>{if(this.serial===serial)this.writing=false;});
    }
    const spot=this.currentPaper();
    this.action.hidden=!!p.evalAct()||this.isOpen||this.writing||!spot||!this.canRead(p,spot);
    positionStoryAction(this.action);
    if(!this.isOpen)this.finishIfReady(p);
    const plaza=this.d.layout?.zones.plaza;
    const valid=this.state==='awaitDaeijak'&&this.progress.returnPhase==='landed'&&
      inReturnPlaza({x:p.at.x,z:p.at.z,mode:p.mode,pierId:p.mooring?.berth.pierId??null,dt,moving:false,
        ground:this.dryStanding(p),inPlaza:!!plaza&&radius(p.at,plaza)<=4&&Math.abs(p.walkSupport.y-plaza.y)<=1.3,blocked:this.isOpen});
    this.plazaSeconds=valid?this.plazaSeconds+dt:0;
    if(this.plazaSeconds+1e-9>=IJAK_VISIT.plazaSeconds&&!this.writing){
      this.plazaSeconds=0;this.writing=true;const serial=++this.serial;
      void this.save({type:'returnChain',phase:'returned'}).then(ok=>{if(serial!==this.serial)return;this.writing=false;if(ok)this.d.toast(VILLAGE_COPY.chain.text20);});
    }
  }
  close(){
    if(this.writing){this.serial++;this.writing=false;}
    this.plazaSeconds=0;
    const open=this.dialog.open;
    if(open){this.dialog.close();this.d.syncLocks();}
    this.action.hidden=true;
  }
  reset(){this.serial++;this.writing=false;this.plazaSeconds=0;this.close();this.p=null;}
  dispose(){this.reset();this.unsub();document.removeEventListener('visibilitychange',this.visibility);this.action.remove();this.dialog.remove();for(const p of this.papers)p.removeFromParent();this.material.dispose();this.geometry.dispose();this.stakeMaterial.dispose();this.stakeGeometry.dispose();}
}
