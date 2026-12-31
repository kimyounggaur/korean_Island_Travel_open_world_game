import {scales,tiers,type GfxScale,type GfxPreference} from './quality';
import type {GfxTier} from './gfx-flags';
export class Governor {
 tier:GfxTier;scale:GfxScale;private pref:GfxPreference;private windowTime=0;private count=0;private goodTime=0;private goodWeighted=0;private goodFrames=0;private slowAtFloor=0;
 private wait=5;private raiseAge=Infinity;private restore:{tier:GfxTier;scale:GfxScale}|null=null;private locked=false;
 constructor(tier:GfxTier,private readonly max:GfxTier,pref:GfxPreference='auto',scale:GfxScale=1,readonly fixed=false){this.tier=tier;this.pref=pref;this.scale=scale;}
 private reset(){this.windowTime=0;this.count=0;this.goodTime=this.goodWeighted=this.goodFrames=0;this.slowAtFloor=0;}
 onContextRestored(){
  if(!this.fixed){
   this.tier=this.tier==='high'?'mid':'low';
   this.scale=Math.min(this.scale,.85) as GfxScale;
  }
  this.reset();this.restore=null;this.wait=4;
 }
 setPreference(v:GfxPreference,auto:GfxTier){
  if(v===this.pref||this.fixed)return false;this.pref=v;this.tier=v==='auto'?auto:v;this.scale=1;this.reset();this.wait=4;this.restore=null;this.locked=false;return true;
 }
 add(raw:number,visible=true):boolean{
  if(this.fixed||!visible||raw<=0||raw>=.25||!Number.isFinite(raw)){if(!visible||raw>=.25)this.reset();return false;}
  this.raiseAge+=raw;
  if(this.wait>0){this.wait-=raw;return false;}
  this.windowTime+=raw;this.count++;
  if(this.windowTime+1e-8<2)return false;
  const elapsed=this.windowTime,n=this.count,ms=elapsed/n*1000;
  this.windowTime=this.count=0;
  const prev={tier:this.tier,scale:this.scale};
  if(ms>25+1e-7){
   this.goodTime=this.goodWeighted=this.goodFrames=0;
   if(this.restore&&this.raiseAge<=10){Object.assign(this,this.restore);this.locked=true;this.restore=null;}
   else if(this.scale!==.6){this.scale=scales[scales.indexOf(this.scale)+1];this.slowAtFloor=0;}
   else if(++this.slowAtFloor>=3&&this.pref==='auto'&&this.tier!=='low'){this.tier=tiers[tiers.indexOf(this.tier)-1];this.scale=.85;this.slowAtFloor=0;}
  }else{
   this.slowAtFloor=0;
   if(ms<=20+1e-7){this.goodTime+=elapsed;this.goodWeighted+=elapsed;this.goodFrames+=n;}else this.goodTime=this.goodWeighted=this.goodFrames=0;
   if(!this.locked&&this.goodTime+1e-7>=20&&this.goodWeighted/this.goodFrames*1000<=17.2+1e-7){
    if(this.scale<1)this.scale=scales[scales.indexOf(this.scale)-1];
    else if(this.pref==='auto'&&tiers.indexOf(this.tier)<tiers.indexOf(this.max))this.tier=tiers[tiers.indexOf(this.tier)+1];
    if(this.scale!==prev.scale||this.tier!==prev.tier){this.restore=prev;this.raiseAge=0;}
    this.goodTime=this.goodWeighted=this.goodFrames=0;
   }
  }
  const changed=this.scale!==prev.scale||this.tier!==prev.tier;
  if(changed){this.wait=4;this.reset();}return changed;
 }
}
