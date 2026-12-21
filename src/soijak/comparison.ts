import type { PhotoView } from '../journal/journal';

export const LOOKOUT='soijak-lookout';
export const BUOY='buoy-keunpulan';
export const SOIJAK_POSE='soijak-v1';
export type Tide='low'|'high';
export type PairSelection = { A:PhotoView|null; B:PhotoView|null };
export type ComparisonMode = 'overlay'|'alongside'|'practice';
export function latestAt(photos:readonly PhotoView[],vp:string,slot:Tide):PhotoView|null{
  return photos.filter(p=>p.vp===vp&&p.slot===slot).sort((a,b)=>b.seq-a.seq)[0]??null;
}
export function twoTides(photos:readonly PhotoView[]):PairSelection{
  return {A:latestAt(photos,LOOKOUT,'low'),B:latestAt(photos,LOOKOUT,'high')};
}
export function twoViews(photos:readonly PhotoView[],a?:Tide,b?:Tide):PairSelection{
  const candidates=(['low','high'] as const).map(slot=>({slot,A:latestAt(photos,BUOY,slot),B:latestAt(photos,LOOKOUT,slot)}));
  if(a&&b) return {A:latestAt(photos,BUOY,a),B:latestAt(photos,LOOKOUT,b)};
  const paired=candidates.filter(p=>p.A&&p.B).sort((a,b)=>Math.min(b.A!.seq,b.B!.seq)-Math.min(a.A!.seq,a.B!.seq)||(a.slot==='low'?-1:1));
  if(paired.length) return {A:paired[0].A,B:paired[0].B};
  return {A:photos.filter(p=>p.vp===BUOY&&p.slot!=='free').sort((a,b)=>b.seq-a.seq)[0]??null,
    B:photos.filter(p=>p.vp===LOOKOUT&&p.slot!=='free').sort((a,b)=>b.seq-a.seq)[0]??null};
}
export function comparisonMode({A,B}:PairSelection):ComparisonMode{
  if(!A||!B) return 'practice';
  const pose=(p:PhotoView)=>(p as PhotoView & {poseVersion?:string}).poseVersion;
  return A.id!==B.id&&A.vp===LOOKOUT&&B.vp===LOOKOUT&&A.slot!==B.slot&&A.slot!=='free'&&B.slot!=='free'&&pose(A)===SOIJAK_POSE&&pose(B)===SOIJAK_POSE?'overlay':'alongside';
}
export function latestFirst(pair:PairSelection):[PhotoView|null,PhotoView|null]{
  const {A,B}=pair;
  return (B?.seq??-1)>(A?.seq??-1)?[B,A]:[A,B];
}
/** Strictly more than half width; cancellation restores prior state. */
export function sheetTurn(start:number,end:number,width:number,cancelled=false):boolean{
  return !cancelled&&width>0&&(start-end)>width/2;
}
