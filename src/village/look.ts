import { VILLAGE_COPY } from "../ui/texts";
import type { Scene } from 'three';
import type { IjakLayout, IjakZone } from '../ijak/layout';
import { isDryPoint } from '../ijak/layout';
import type { Placements } from '../ijak/residents';
import type { Journal } from '../journal/journal';
import type { LookEvidence, VillageMemory } from '../journal/record-box';
import type { PlaySession } from '../play/session';
import type { TidePhase } from '../tide/reading';
import type { Placement, Scenery } from '../world/coastal-plan';
import type { HarborPlan } from '../world/harbor-plan';
import { PIER, pierPoint, pierLocal, type PierSite } from '../world/pier-plan';
import { seungPaper, soijakPaper, type StoryPlacement } from './story-places';
import type { ObsSpot } from '../photo/flow';
import type { SoijakLayout } from '../soijak/layout';
import { LookMarks } from '../render/look-marks';
import './look.css';

type Point = {x:number;z:number};
type XYZ=Point & {y:number};
export type LookId = 'k01'|'k02'|'k03'|'k04'|'k05'|'k06'|'k07'|'k08'|'k09'|'k10'|'k11'|'k12';
export interface LookTarget {
  id:LookId;
  /** Distinct ladder/route sites are never folded into one comparison. */
  key:string;
  at:XYZ;
  marker:XYZ;
  title:string;
  pierId?:string;
  deck?:boolean;
}
export interface LookSiteOptions {
  layout:IjakLayout|null;
  soijak:SoijakLayout|null;
  studio?:XYZ;
  scenery:Scenery;
  harbor:HarborPlan;
  sites:readonly PierSite[];
  viewpoints:readonly ObsSpot[];
  studioFallback?:boolean;
  chainSites?:{first:XYZ|null;second:XYZ|null};
  ground:(x:number,z:number)=>number;
  waterGround:(x:number,z:number)=>number;
  high:number;
  blocked:(x:number,z:number)=>boolean;
  gate:(x:number,z:number,tx:number,tz:number)=>string;
}
export const LOOK = {range:25,readRange:2.5,readSeconds:.6,seconds:8,lineSeconds:4,maxMarks:6} as const;
const title:Record<LookId,string>={
  k01:VILLAGE_COPY.look.text01,k02:VILLAGE_COPY.look.text02,k03:VILLAGE_COPY.look.text03,k04:VILLAGE_COPY.look.text04,k05:VILLAGE_COPY.look.text05,
  k06:VILLAGE_COPY.look.text06,k07:VILLAGE_COPY.look.text07,k08:VILLAGE_COPY.look.text08,k09:VILLAGE_COPY.look.text09,
  k10:VILLAGE_COPY.look.text10,k11:VILLAGE_COPY.look.text11,k12:VILLAGE_COPY.look.text12,
};
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
function zonePoint(layout:IjakLayout,zone:IjakZone,x:number,z:number):Point {
  const route=layout.routes.find(r=>r.to===zone.id)??layout.routes.find(r=>r.from===zone.id);
  const p=route?(route.to===zone.id?route.points.at(-2):route.points[1]):undefined;
  const yaw=p?Math.atan2(p.x-zone.x,p.z-zone.z):0;
  return {x:zone.x+x*Math.cos(yaw)+z*Math.sin(yaw),z:zone.z-x*Math.sin(yaw)+z*Math.cos(yaw)};
}
/** Use only actual placements and verified layout; fall back to a dry candidate
 * next to the same object, not an invented prop. No terrain/physics changes. */
export function buildLookTargets(d:LookSiteOptions):LookTarget[] {
  const out:LookTarget[]=[];
  const dry=(p:Point,harborCap=false)=>isDryPoint(p.x,p.z,d.ground,d.high,
    harborCap?()=>false:d.blocked,d.waterGround);
  const both=(a:Point,b:Point)=>d.gate(a.x,a.z,b.x,b.z)==='ok'&&d.gate(b.x,b.z,a.x,a.z)==='ok';
  const to=(p:Point,dy=0):XYZ=>({...p,y:d.ground(p.x,p.z)+dy});
  const disk=(p:Point,r:number,cap=false)=>dry(p,cap)&&[.35,r].every(rr=>Array.from({length:16},(_,i)=>
    ({x:p.x+rr*Math.cos(i*Math.PI/8),z:p.z+rr*Math.sin(i*Math.PI/8)}))
    .every(q=>dry(q,cap)&&both(p,q)&&Math.abs(d.ground(q.x,q.z)-d.ground(p.x,p.z))<=rr*.43+.05));
  const candidate=(near:Point,anchor?:Point,r=.65):Point|undefined=>{
    const pts=[near,...[.5,1,1.5,2,2.4].flatMap(a=>Array.from({length:12},(_,i)=>({x:near.x+a*Math.cos(i*Math.PI/6),z:near.z+a*Math.sin(i*Math.PI/6)})))];
    return pts.find(p=>disk(p,r)&&(!anchor||distance(anchor,p)<26&&both(anchor,p)&&safeSegment(anchor,p)));
  };
  function safeSegment(a:Point,b:Point):boolean {
    const n=Math.max(1,Math.ceil(distance(a,b)/.5));
    let prev=a;
    for(let i=1;i<=n;i++){
      const p={x:a.x+(b.x-a.x)*i/n,z:a.z+(b.z-a.z)*i/n};
      if(!dry(p)||!both(prev,p)||Math.abs(d.ground(p.x,p.z)-d.ground(prev.x,prev.z))>.35)return false;
      prev=p;
    }
    return true;
  }
  const add=(id:LookId,at:XYZ,marker:XYZ,key:string=id,extra:Partial<LookTarget>={})=>{
    if([at.x,at.y,at.z,marker.x,marker.y,marker.z].every(Number.isFinite))
      out.push({id,key,at,marker,title:title[id],...extra});
  };
  const site=(id:string)=>d.sites.find(s=>s.id===id&&s.ramp&&s.berths.some(b=>b.enabled));
  function deck(id:LookId,s:PierSite|undefined,prop:Placement|undefined,key:string=id){
    if(!s||!prop||PIER.DECK_Y<=d.high+.1)return;
    const q=pierLocal(s,prop.x,prop.z);
    // Keep read point inside the centre walkway; retain final rendered prop point.
    const localS=Math.max(.35,Math.min(s.len-.55,q.s));
    const across=id==='k11'?Math.sign(q.t)*.65:0;
    const at={...pierPoint(s,localS,across),y:PIER.DECK_Y};
    if(distance(at,prop)>2.5)return;
    const y=id==='k01'?PIER.DECK_Y+.85:Math.max(PIER.DECK_Y+.35,prop.y+.45);
    add(id,at,{x:prop.x,z:prop.z,y},key,{pierId:s.id,deck:true});
  }
  const dae=site('ijak-pier'),so=site('soijak-pier'),seung=site('seungbong-pier');
  const story:StoryPlacement={layout:d.layout,soijak:d.soijak,studio:d.studio,viewpoints:d.viewpoints,ground:d.ground,
    waterGround:d.waterGround,highWater:d.high,blockedGround:d.blocked,gate:(x,z,a,b)=>d.gate(x,z,a,b)==='ok',sites:d.sites};
  deck('k01',dae,d.scenery.pier_tide_post.find(p=>p.pierId===dae?.id));
  // Middle of the raised breakwater. Only cap segments and a dry walkable
  // centre disk, away from the head and stairs, qualify.
  const caps=d.harbor.caps.filter(c=>c.of==='daeijak-bw');
  if(caps.length>4){
    const c=caps[Math.floor(caps.length/2)],p={x:c.cx,z:c.cz};
    if(disk(p,.55,true))add('k02',to(p),to(p,.7));
  }
  const l=d.layout;
  if(l){
    const music=l.zones.music;
    const rock=zonePoint(l,music,0,-3.9);
    // Same seeded five-rock layout as IjakScene; verify the entire
    // arrangement instead of claiming five rocks from its centre alone.
    let rng=49;
    const random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/0x100000000);
    const five=Array.from({length:5},(_,i)=>{
      const p=zonePoint(l,music,(i-2)*1.8,-3.4-random()*1.1);
      const exists=Math.abs(d.ground(p.x,p.z)-music.y)<=2.5;
      if(exists)for(let j=0;j<5;j++)random();
      return exists;
    }).every(Boolean);
    if(five) {
      const p=candidate(zonePoint(l,music,0,-1.45),music);
      if(p)add('k03',to(p),to(rock,.95));
    }
    const forest=l.zones.forest;
    if(forest){
      // A nearby validated forest approach is also a candidate; tree density
      // varies with terrain, not with the hand-authored walk zone.
      const anchors:Point[]=[forest];
      for(const r of l.routes.filter(r=>r.from==='forest'||r.to==='forest')){
        for(let i=1;i<r.points.length;i++){
          const a=r.points[i-1],b=r.points[i],n=Math.ceil(distance(a,b)/2);
          for(let j=0;j<=n;j++){const p={x:a.x+(b.x-a.x)*j/n,z:a.z+(b.z-a.z)*j/n};if(distance(p,forest)<55)anchors.push(p);}
        }
      }
      const trees=d.scenery.pine_windswept.filter(p=>distance(p,forest)<55).sort((a,b)=>distance(a,forest)-distance(b,forest));
      for(const tree of trees){
        const anchor=[...anchors].sort((a,b)=>distance(a,tree)-distance(b,tree))[0];
        const len=distance(tree,anchor)||1;
        const p=candidate({x:tree.x+(anchor.x-tree.x)*1.2/len,z:tree.z+(anchor.z-tree.z)*1.2/len},anchor);
        if(p&&distance(tree,p)<=2.5){add('k04',to(p),{x:tree.x,z:tree.z,y:tree.y+1.3*tree.sy});break;}
      }
    }
    const plaza=l.zones.plaza,bench=zonePoint(l,plaza,Math.min(3.5,plaza.radius*.8),-.3);
    const benchAt=candidate(zonePoint(l,plaza,Math.min(3.5,plaza.radius*.8)-1.2,-.3),plaza);
    if(benchAt)add('k05',to(benchAt),to(bench,.95));
    const path=l.routes.find(r=>r.id==='largeBeach-smallBeach'||r.id==='smallBeach-largeBeach');
    const beach=l.zones.largeBeach,small=l.zones.smallBeach;
    const sand=path?.points[Math.floor(path.points.length/2)]??beach??small;
    if(sand&&disk(sand,.75))add('k06',to(sand),to(sand,.35));
    if(beach&&disk(beach,.75))add('k07',to(beach),to(beach,1.1));
  }
  if(d.soijak){
    // The destination may still be closed. Use the verified exterior studio
    // action marker by default, keeping its historical evidence distinct.
    const base=d.studio??d.soijak.zones.studio;
    const p=d.chainSites?.first??soijakPaper(story)??(disk(base,.35)?base:null);
    if(p)add('k08',to(p),to(p,1.1),'k08:studio',d.studioFallback?{title:VILLAGE_COPY.look.text13}:{});
  }
  if(so){
    const bollard=d.scenery.mooring_bollard.filter(p=>{const q=pierLocal(so,p.x,p.z);return q.s>=0&&q.s<=so.len&&Math.abs(q.t)<1.5;})
      .sort((a,b)=>pierLocal(so,b.x,b.z).s-pierLocal(so,a.x,a.z).s)[0];
    deck('k09',so,bollard);
  }
  if(seung){
    const vp=d.viewpoints.find(v=>v.id==='seungbong-beach');
    if(vp){
      const p=d.chainSites?.second??seungPaper(story,vp);
      if(p)add('k10',to(p),to(p,1.15));
    }
    for(const prop of d.scenery.pier_ladder.filter(p=>p.pierId===seung.id)){
      const side=pierLocal(seung,prop.x,prop.z).t<0?'left':'right';
      deck('k11',seung,prop,'k11:'+side);
    }
    deck('k12',seung,d.scenery.pier_lifebuoy.find(p=>p.pierId===seung.id));
  }
  if(import.meta.env.DEV)for(const id of Object.keys(title))if(!out.some(t=>t.id===id))console.info('[village:look]',id,'no safe target for current geometry');
  return out;
}

export interface LookFrame {phase:TidePhase;calm:boolean;night:boolean;placed?:Placements;wind?:boolean;chainPoint?:XYZ|null}
export function eligibleTarget(target:LookTarget,frame:LookFrame):boolean {
  return target.id!=='k06'||frame.phase==='low'||frame.phase==='ebb';
}
export function nearbyLook(targets:readonly LookTarget[],p:Point,frame:LookFrame):LookTarget[] {
  let ladder=false;
  return targets.filter(t=>eligibleTarget(t,frame)&&distance(t.at,p)<=LOOK.range)
    .sort((a,b)=>distance(a.at,p)-distance(b.at,p)||a.key.localeCompare(b.key))
    .filter(t=>{if(t.id!=='k11')return true;if(ladder)return false;ladder=true;return true;}).slice(0,LOOK.maxMarks);
}
export function lookLine(t:LookTarget,f:LookFrame,water:number):string {
  const phase=f.phase;
  switch(t.id){
    case 'k01':return phase==='low'?VILLAGE_COPY.look.text14:phase==='high'?VILLAGE_COPY.look.text15:VILLAGE_COPY.look.text16;
    case 'k02':return VILLAGE_COPY.look.text17;
    case 'k03':return VILLAGE_COPY.look.text18;
    case 'k04':return f.wind?VILLAGE_COPY.look.text19:VILLAGE_COPY.look.text20;
    case 'k05':return phase==='high'&&f.placed?.sol?.visible&&f.placed.sol.activity==='crouch'&&distance(f.placed.sol,t.at)<5?VILLAGE_COPY.look.text21:VILLAGE_COPY.look.text22;
    case 'k06':return VILLAGE_COPY.look.text23;
    case 'k07':return VILLAGE_COPY.look.text24;
    case 'k08':return t.title===VILLAGE_COPY.look.text13?VILLAGE_COPY.look.text25:t.key==='k08:lookout'?VILLAGE_COPY.look.text26:VILLAGE_COPY.look.text27;
    case 'k09':return VILLAGE_COPY.look.text28;
    case 'k10':return water<=-.9?VILLAGE_COPY.look.text29:VILLAGE_COPY.look.text30;
    case 'k11':return phase==='low'?VILLAGE_COPY.look.text31:phase==='high'?VILLAGE_COPY.look.text32:VILLAGE_COPY.look.text33;
    case 'k12':return VILLAGE_COPY.look.text34;
  }
}
/** Frame-independent continuous dwell. Discontinuities and targets reset. */
export class LookDwell {
  private key:string|null=null;
  private seconds=0;
  private last:Point|null=null;
  reset(){this.key=null;this.seconds=0;this.last=null;}
  advance(target:string|null,p:Point,dt:number):boolean {
    const jump=this.last&&distance(this.last,p)>6*dt+.12;
    this.last={x:p.x,z:p.z};
    if(!target||!Number.isFinite(dt)||dt<=0||dt>.25||jump){this.key=null;this.seconds=0;return false;}
    if(this.key!==target){this.key=target;this.seconds=0;}
    const old=this.seconds;this.seconds+=dt;
    return old+1e-9<LOOK.readSeconds&&this.seconds+1e-9>=LOOK.readSeconds;
  }
}

interface LookOptions {
  targets:readonly LookTarget[];scene:Scene;journal:Journal;enabled:boolean;
  gate:LookSiteOptions['gate'];
}
export class LookController {
  private readonly marks:LookMarks;
  private readonly button:HTMLButtonElement;
  private readonly line:HTMLElement;
  private readonly dim:HTMLElement;
  private readonly dwell=new LookDwell();
  private remaining=0;
  private visible=false;
  private lineLeft=0;
  private lineTarget:LookTarget|null=null;
  private announcedEmpty=false;
  private count=-1;
  private noRepeatNow=new Set<string>();
  private readonly generationChanged:()=>void;
  private generation:number;
  private memory:VillageMemory;
  constructor(private readonly d:LookOptions) {
    this.marks=new LookMarks(d.scene,d.targets.find(t=>t.id==='k06')?.at);
    this.button=document.createElement('button');this.button.type='button';this.button.id='look-scan';this.button.textContent=VILLAGE_COPY.look.text35;
    this.button.hidden=true;this.button.setAttribute('aria-pressed','false');
    document.getElementById('shot')?.insertAdjacentElement('afterend',this.button);
    this.line=document.createElement('aside');this.line.id='village-look-line';this.line.className='card';this.line.setAttribute('role','status');this.line.hidden=true;
    this.dim=document.createElement('div');this.dim.id='village-look-dim';this.dim.hidden=true;this.dim.setAttribute('aria-hidden','true');
    document.getElementById('hud')?.append(this.dim,this.line);
    this.button.addEventListener('click',()=>{
      if(!this.visible)return;
      if(this.active)this.cancel();
      else {
        this.remaining=LOOK.seconds;this.dwell.reset();this.noRepeatNow.clear();this.announcedEmpty=false;this.count=-1;
        this.button.setAttribute('aria-pressed','true');this.dim.hidden=false;
      }
    });
    this.memory=d.journal.villageMemory;this.generation=this.memory.generation;
    this.generationChanged=d.journal.onChange(()=>{
      this.memory=d.journal.villageMemory;const g=this.memory.generation;
      if(g!==this.generation){this.generation=g;this.cancel();}
    });
  }
  get active():boolean{return this.remaining>0;}
  private say(text:string,t?:LookTarget){this.line.textContent=t?t.title+' · '+text:text;this.line.hidden=false;this.lineLeft=LOOK.lineSeconds;this.lineTarget=t??null;}
  cancel(){this.remaining=0;this.button.setAttribute('aria-pressed','false');this.dim.hidden=true;this.line.hidden=true;this.lineLeft=0;this.lineTarget=null;this.dwell.reset();this.marks.hide();}
  tick(p:PlaySession,dt:number,blocked:boolean,f:LookFrame){
    const {x,z}=p.at,support=p.walkSupport;
    const enabled=this.d.enabled&&!blocked&&!p.missedOpen&&!p.warnOn&&!p.uiLock&&p.mode==='walk'&&p.lv<=support.y&&Number.isFinite(support.y);
    this.visible=enabled;this.button.hidden=!enabled;
    if(!enabled){this.cancel();return;}
    if(!(dt>0&&dt<=.25)){this.dwell.reset();this.marks.hide();if(this.active&&Number.isFinite(dt)&&dt>.25){this.remaining=Math.max(0,this.remaining-dt);if(!this.active)this.cancel();}return;}
    if(this.lineLeft>0){
      this.lineLeft-=dt;
      if(this.lineLeft<=0||this.lineTarget&&distance(p.at,this.lineTarget.at)>LOOK.readRange+.4){this.line.hidden=true;this.lineTarget=null;}
    }
    if(!this.active)return;
    this.remaining=Math.max(0,this.remaining-dt);
    if(!this.active){
      this.marks.hide();this.dim.hidden=true;this.button.setAttribute('aria-pressed','false');this.dwell.reset();return;
    }
    const memory=this.memory;
    const near=nearbyLook(this.d.targets,{x,z},f);
    const marks=near.map(t=>({distance:distance(t.at,p.at),at:t.marker,read:!!memory.looked[t.key]?.any,soft:this.d.gate(x,z,t.at.x,t.at.z)!=='ok'}));
    const paper=f.chainPoint;
    if(paper&&distance(paper,p.at)<=LOOK.range&&!near.some(t=>distance(t.at,paper)<2.5)){
      marks.push({distance:distance(paper,p.at),at:{...paper,y:paper.y+1.2},read:false,soft:this.d.gate(x,z,paper.x,paper.z)!=='ok'});
    }
    const markers=marks.sort((a,b)=>a.distance-b.distance).slice(0,LOOK.maxMarks);
    this.marks.show(markers,f.night,f.calm,(f.phase==='low'||f.phase==='ebb')&&near.some(t=>t.id==='k06'));
    if(!markers.length&&!this.announcedEmpty){this.say(VILLAGE_COPY.look.text36);this.announcedEmpty=true;}
    if(markers.length&&markers.length!==this.count&&!this.lineLeft){this.say(markers.length+VILLAGE_COPY.look.text37);this.count=markers.length;}
    const t=near.find(t=>distance(t.at,{x,z})<=LOOK.readRange&&Math.abs(support.y-t.at.y)<1.3&&
      (t.deck?support.kind==='deck'&&support.pierId===t.pierId:support.kind==='ground')&&this.d.gate(x,z,t.at.x,t.at.z)==='ok');
    if(this.dwell.advance(t?.key??null,{x,z},dt)&&t){
      this.say(lookLine(t,f,p.lv),t);
      // Respect the live stable water phase and never turn ebb/flood into
      // a comparison. The actual water height is still used by cue text.
      const phase=f.phase==='low'||f.phase==='high'?f.phase:undefined;
      const old:LookEvidence|undefined=memory.looked[t.key];
      const evidenceKey=t.key+':'+(phase??'any');
      if((!old?.any||(phase!==undefined&&!old[phase]))&&!this.noRepeatNow.has(evidenceKey)){
        this.noRepeatNow.add(evidenceKey);
        void this.d.journal.updateVillage({type:'observeLook',id:t.key,phase},memory);
      }
    }
  }
  dispose(){this.cancel();this.generationChanged();this.button.remove();this.line.remove();this.dim.remove();this.marks.dispose();}
}
