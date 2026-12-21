/** 소야도 선상 관측 전용. 실제 여행 위치 또는 접근 허가를 나타내지 않는다. */
import {MungapWorksiteGate, MUNGAP_WORKSITE, type MungapWorksiteInput} from '../mungap/layout';
import { sampleSoyaShoreline, soyaObservationFrame, type SoyaFrame, type SoyaHeightFn, type SoyaPoint3 } from '../soya/observe';
import { splitWaterline, validateWaterline, visibleWaterlineWidth, type SoyaPage, type SoyaSample, type TidePhase } from '../soya/book';

export const BOAT_SHORE_SITE = 'soya-west-boat' as const;
export const BOAT_SHORE_FRAME = Object.freeze({
  site:BOAT_SHORE_SITE,frameRev:1, x:460, y:8, z:180,
  yaw:Math.PI/2,pitch:-10*Math.PI/180,fov:38,width:960,height:720,columns:33,
});
export const BOAT_SHORE_GATE = Object.freeze({x:BOAT_SHORE_FRAME.x,z:BOAT_SHORE_FRAME.z,
  radius:MUNGAP_WORKSITE.radius,showRadius:MUNGAP_WORKSITE.showRadius,hideRadius:MUNGAP_WORKSITE.hideRadius,
  maxSpeed:MUNGAP_WORKSITE.maxSpeed,stillSeconds:MUNGAP_WORKSITE.stillSeconds,minHullDepth:MUNGAP_WORKSITE.minHullDepth});

/** Reuse the established stop contract without modifying its monitored worksite. */
export class BoatShoreGate {
  private gate = new MungapWorksiteGate();
  reset(){this.gate.reset();}
  update(input:MungapWorksiteInput,dt:number){
    return this.gate.update({...input,x:input.x - BOAT_SHORE_FRAME.x + MUNGAP_WORKSITE.x,
      z:input.z - BOAT_SHORE_FRAME.z + MUNGAP_WORKSITE.z},dt);
  }
}

export const boatShoreFrame = ():SoyaFrame => ({x:BOAT_SHORE_FRAME.x,y:BOAT_SHORE_FRAME.y,z:BOAT_SHORE_FRAME.z,
  yaw:BOAT_SHORE_FRAME.yaw,pitch:BOAT_SHORE_FRAME.pitch,fov:BOAT_SHORE_FRAME.fov});
export const boatShoreView = (zoom:1|2|4,yaw=0,pitch=0):SoyaFrame =>
  soyaObservationFrame(boatShoreFrame(),zoom,yaw,pitch);

export interface BoatShoreDraft {
  kind:'boat-shore';
  site:typeof BOAT_SHORE_SITE; frameRev:number; terrainRev:string; modelRef:string;
  gameMinute:number; waterMm:number; phase:TidePhase;
  waterlineY:(number|null)[];
}
export interface BoatShoreRecord extends BoatShoreDraft {id:string; revision:number}
export interface BoatShoreCapture {
  surface:SoyaHeightFn;
  water:number;
  gameMinute:number;
  phase:TidePhase;
  terrainRev:string;
  modelRef:string;
  blocked?:(from:SoyaPoint3,to:SoyaPoint3)=>boolean;
}

/** Viewport size, zoom, camera animation and device orientation do not enter this measurement. */
export function captureBoatShore(data:BoatShoreCapture):BoatShoreDraft|null{
  if(!Number.isFinite(data.water)||!Number.isFinite(data.gameMinute)||!data.terrainRev||!data.modelRef||
      !(['rising','falling','low','high'] as string[]).includes(data.phase))return null;
  const waterMm=Math.round(data.water*1000);
  if(!Number.isSafeInteger(waterMm)||Math.abs(waterMm)>100_000)return null;
  const waterlineY=sampleSoyaShoreline(boatShoreFrame(),data.surface,data.water,data.blocked).waterlineY;
  return {kind:'boat-shore',site:BOAT_SHORE_SITE,frameRev:BOAT_SHORE_FRAME.frameRev,
    terrainRev:data.terrainRev,modelRef:data.modelRef,gameMinute:((Math.floor(data.gameMinute)%1440)+1440)%1440,
    phase:data.phase,waterMm,waterlineY};
}

export interface ComparableShore {
  id:string;site:string;frameRev:number; terrainRev:string;modelRef:string;
  gameMinute:number;waterMm:number; waterlineY:readonly(number|null)[];
  /** Example/trace source isn't recordable through this tool. */
  practice?:boolean;
}
export function comparableLandShore(page:SoyaPage,sample:SoyaSample):ComparableShore{
  return {id:'land:'+page.pageId+':'+sample.sampleId,site:page.site,frameRev:page.frameRev,terrainRev:page.terrainRev,
    modelRef:page.modelRef,gameMinute:sample.clockMinute,waterMm:sample.heightMm,waterlineY:sample.waterlineY,
    practice:page.pageId==='example'||sample.evidence==='trace'};
}
export interface BoatShoreComparison{
  mode:'single'|'overlay'|'parallel';
  recommend:boolean;sectionFirst:boolean;practice:boolean;
  deltaMm:number;medianPx:number|null;commonColumns:number;
}
export function compareBoatShore(a:ComparableShore,b:ComparableShore):BoatShoreComparison{
  const mode=a.id===b.id&&a.site===b.site?'single':
    a.site===b.site&&a.frameRev===b.frameRev&&a.terrainRev===b.terrainRev&&a.modelRef===b.modelRef?'overlay':'parallel';
  const deltas:number[]=[];
  if(validateWaterline(a.waterlineY)&&validateWaterline(b.waterlineY))
    for(let i=0;i<33;i++){
      const y=a.waterlineY[i],z=b.waterlineY[i];
      if(y!==null&&z!==null)deltas.push(Math.abs(y-z));
    }
  deltas.sort((x,y)=>x-y);
  const n=deltas.length;
  const medianPx=n>=8?(deltas[(n-1)>>1]+deltas[n>>1])/2:null;
  const deltaMm=Math.abs(a.waterMm-b.waterMm);
  const sectionFirst=n<8||visibleWaterlineWidth(a.waterlineY)<.2||visibleWaterlineWidth(b.waterlineY)<.2;
  const practice=!!(a.practice||b.practice);
  return {mode,practice,commonColumns:n,medianPx,deltaMm,sectionFirst,
    recommend:mode==='overlay'&&!practice&&(deltaMm>=600||(medianPx??0)>=24)};
}

/** The same split rules for paper and decoration; no fabricated connecting ridges. */
export function waterlineMotif(waterline:readonly(number|null)[]):[number,number][][]{
  if(visibleWaterlineWidth(waterline)<.2)return [];
  return splitWaterline(waterline).map(line=>line.map(([x,y])=>[x/959,y/719]));
}
