import type { PhotoView } from '../journal/journal';
import { pinPhoto, proposedTagMatches } from '../ijak/exhibit';
import { cleanCaption, type Card, type Face, type FaceKey, type PhotoSource, type Sticker } from './memory';
import { H, W, paintStroke, toLogical, STICKER_SIZE } from './drawing';
import { BUOY, LOOKOUT, latestAt } from './comparison';
import { SOIJAK_FACE_T } from '../ui/texts';


export type CardDraft=Omit<Card,'id'|'revision'|'answeredRevision'>;
export const PAPER:Record<Card['paper'],string>={ivory:'#f6ead0',blue:'#dbe9ed',recycled:'#e6d6bb'};
export function blankDraft():CardDraft{
  return {cover:'A',paper:'ivory',bookmark:'boat',caption:'',A:blankFace('A'),B:blankFace('B')};
}
export function blankFace(key:FaceKey):Face{
  return {source:{kind:'sketch',art:key==='A'?'horizon':'sandbar'},border:'none',strokes:[],stickers:[]};
}
export function draftOf(card:Card):CardDraft {
  const {id:_id,revision:_revision,answeredRevision:_answered,...draft}=card;
  return structuredClone(draft);
}
export function asCard(draft:CardDraft):Card{
  return {...draft,id:'draft',revision:0,answeredRevision:null};
}
export function sourceForPhoto(photo:PhotoView):PhotoSource{
  if((photo.vp===LOOKOUT||photo.vp===BUOY)&&(photo.slot==='low'||photo.slot==='high'))return {kind:'slot',vp:photo.vp,slot:photo.slot};
  const pin=pinPhoto(photo);
  if(pin.kind==='pinned')return pin;
  return {kind:'sketch',art:'horizon'};
}
export function resolvePhotoSource(source:PhotoSource,photos:readonly PhotoView[]):PhotoView|null{
  if(source.kind==='slot')return latestAt(photos,source.vp,source.slot);
  if(source.kind==='pinned')return photos.find(p=>p.id===source.id&&proposedTagMatches(p,source.tag))??null;
  return null;
}
export function photoSourceKey(source:PhotoSource, photos:readonly PhotoView[]):string{
  const photo=resolvePhotoSource(source,photos);
  return JSON.stringify([source,photo?.id,photo?.seq,photo?.displayTag,photo?.t,photo?.url]);
}
export const artFor=(source:PhotoSource,key:FaceKey):'horizon'|'sandbar'=>
  source.kind==='sketch'?source.art:source.kind==='slot'?source.slot==='low'?'sandbar':'horizon':key==='A'?'horizon':'sandbar';
export function normalizeCaption(input:string):string{return cleanCaption(input);}
export function captionLength(input:string):number{
  const segments=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter('ko',{granularity:'grapheme'}).segment(input),s=>s.segment):Array.from(input);
  return segments.filter(g=>g!=='\n').length;
}
export function fitPhoto(width:number,height:number):[number,number,number,number]{
  const s=Math.min(W/Math.max(width,1),H/Math.max(height,1));
  return [(W-width*s)/2,(H-height*s)/2,width*s,height*s];
}
export async function loadPhoto(photo:PhotoView|null):Promise<HTMLImageElement|null>{
  if(!photo)return null;
  try {
    const img=new Image(); img.src=photo.url; await img.decode(); return img;
  } catch {return null;}
}
function path(ctx:CanvasRenderingContext2D,points:[number,number][],close=false):void{
  ctx.beginPath();if(points.length)ctx.moveTo(...points[0]);
  for(const p of points.slice(1))ctx.lineTo(...p);
  if(close)ctx.closePath();
}
export function paintSketch(ctx:CanvasRenderingContext2D,art:'horizon'|'sandbar',onlyLines=false,paper:CardDraft['paper']='ivory'):void{
  ctx.save();
  if(!onlyLines){
    const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,paper==='blue'?'#bbd5e3':paper==='recycled'?'#d8c7a8':'#e6dcc2');sky.addColorStop(.52,PAPER[paper]);sky.addColorStop(.53,'#91b7b5');sky.addColorStop(1,'#acc4ba');
    ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
  }
  ctx.lineWidth=3;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#627d74';
  ctx.beginPath();ctx.moveTo(0,365);ctx.bezierCurveTo(130,325,137,349,223,345);ctx.bezierCurveTo(257,350,289,322,348,354);ctx.lineTo(430,366);
  ctx.moveTo(565,366);ctx.bezierCurveTo(655,349,716,325,795,350);ctx.bezierCurveTo(843,337,894,362,960,355);ctx.stroke();
  if(!onlyLines) {
    ctx.strokeStyle='#5f9695';ctx.globalAlpha=.42;
    for(let i=0;i<10;i++){const y=390+i*30;ctx.beginPath();ctx.moveTo(30+i*8,y);ctx.quadraticCurveTo(180,y-9,380,y);ctx.quadraticCurveTo(625,y+6,925-i*7,y);ctx.stroke();}
    ctx.globalAlpha=1;
  }
  if(art==='sandbar'){
    ctx.beginPath();ctx.moveTo(85,622);ctx.bezierCurveTo(218,590,298,525,405,508);ctx.bezierCurveTo(565,477,739,536,895,592);ctx.bezierCurveTo(720,608,574,652,384,660);ctx.bezierCurveTo(260,665,174,641,85,622);
    if(!onlyLines){ctx.fillStyle='#e7c99b';ctx.fill();}
    ctx.strokeStyle='#947654';ctx.stroke();
    ctx.beginPath();ctx.moveTo(240,615);ctx.bezierCurveTo(325,578,493,548,667,587);ctx.moveTo(429,633);ctx.quadraticCurveTo(620,594,770,606);ctx.stroke();
  }
  if(!onlyLines){
    ctx.strokeStyle='#884b35';ctx.fillStyle='#9e5c46';ctx.beginPath();ctx.arc(710,455,6,0,Math.PI*2);ctx.fill();
    path(ctx,[[710,455],[710,431],[723,438]]);ctx.stroke();
  }
  ctx.restore();
}
function paintSticker(ctx:CanvasRenderingContext2D,s:Sticker):void{
  ctx.save();ctx.translate(...toLogical([s.x,s.y]));ctx.rotate(s.rotation*Math.PI/180);ctx.scale(s.scale,s.scale);
  const r=STICKER_SIZE/2;ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#465b55';ctx.fillStyle='#f5e6b9';
  if(s.type==='boat'){
    path(ctx,[[-r+3,10],[-27,34],[28,34],[r-3,10]],true);ctx.fillStyle='#c3d7d3';ctx.fill();ctx.stroke();
    path(ctx,[[-24,8],[-3,-36],[35,7]],true);ctx.fillStyle='#f8ead0';ctx.fill();ctx.stroke();path(ctx,[[-3,-36],[-3,10]]);ctx.stroke();
  }else if(s.type==='gull'){
    ctx.beginPath();ctx.moveTo(-42,-8);ctx.quadraticCurveTo(-18,-18,0,10);ctx.quadraticCurveTo(19,-18,42,-8);ctx.stroke();
  }else if(s.type==='hydrangea'){
    ctx.fillStyle='#528372';ctx.beginPath();ctx.ellipse(-17,28,25,13,.55,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.ellipse(20,28,25,13,-.55,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#8694c0';for(const [x,y] of [[-22,-7],[0,-26],[22,-7],[-8,14],[12,13]]){ctx.beginPath();ctx.arc(x,y,19,0,Math.PI*2);ctx.fill();ctx.stroke();}
  }else if(s.type==='pencil'){
    path(ctx,[[-35,34],[-26,14],[28,-40],[40,-27],[-14,29]],true);ctx.fillStyle='#cf9f4e';ctx.fill();ctx.stroke();path(ctx,[[-35,34],[-26,14],[-14,29]],true);ctx.fillStyle='#e8d2b3';ctx.fill();ctx.stroke();
  }else if(s.type==='pine'){
    ctx.strokeStyle='#46725a';path(ctx,[[0,42],[0,-41]]);ctx.stroke();
    for(let y=-32;y<31;y+=14){path(ctx,[[-34,y-8],[0,y+12],[34,y-8]]);ctx.stroke();}
  }else{
    ctx.beginPath();ctx.moveTo(0,37);ctx.bezierCurveTo(-70,4,-38,-42,0,-32);ctx.bezierCurveTo(38,-42,70,4,0,37);ctx.fillStyle='#eab7a1';ctx.fill();ctx.stroke();
    for(const x of [-28,-10,10,28]){path(ctx,[[0,30],[x,-25]]);ctx.stroke();}
  }
  ctx.restore();
}
export interface RenderFaceOptions {
  width?:number;
  blank?:boolean;
  bookmark?:boolean;
  clip?:'left'|'right';
  original?:boolean;
  highlightedStroke?:number;
  selectedSticker?:number;
  liveStroke?:Face['strokes'][number];
  sketchLines?:'horizon'|'sandbar';
  stamp?:boolean;
}
function paintBorder(ctx:CanvasRenderingContext2D,kind:Face['border']):void{
  if(kind==='none')return;
  ctx.save();ctx.strokeStyle='#64786f';ctx.lineWidth=3;
  if(kind==='pencil'){ctx.strokeRect(26,26,W-52,H-52);ctx.globalAlpha=.45;ctx.strokeRect(31,30,W-63,H-61);}
  else {
    for(const [x,y,dx,dy] of [[26,26,1,0],[W-26,26,0,1],[W-26,H-26,-1,0],[26,H-26,0,-1]]){
      ctx.beginPath();ctx.moveTo(x,y); const len=dx?W-52:H-52;
      const n=Math.floor(len/27);const w=len/n;
      for(let i=0;i<n;i++)ctx.quadraticCurveTo(x+dx*(i+.5)*w-dy*8,y+dy*(i+.5)*w+dx*8,x+dx*(i+1)*w,y+dy*(i+1)*w);ctx.stroke();
    }
  }ctx.restore();
}
export function paintFace(canvas:HTMLCanvasElement,card:CardDraft,key:FaceKey,image:HTMLImageElement|null,opts:RenderFaceOptions={}):void{
  const ctx=canvas.getContext('2d');if(!ctx)return;
  const face=card[key];
  ctx.save();ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
  ctx.fillStyle=PAPER[card.paper];ctx.fillRect(0,0,W,H);
  if(opts.blank){/* full-size unprinted sheet */}
  else if(image)ctx.drawImage(image,...fitPhoto(image.naturalWidth,image.naturalHeight));
  else {
    paintSketch(ctx,artFor(face.source,key),false,card.paper);
    ctx.fillStyle='#243a38';ctx.font='24px sans-serif';ctx.fillText(face.source.kind==='sketch'?SOIJAK_FACE_T.paintFace:SOIJAK_FACE_T.paintFace_2,40,680);
  }
  if(!opts.original){
    if(!opts.blank){paintBorder(ctx,face.border);
    face.strokes.forEach((s,i)=>paintStroke(ctx,s,i===opts.highlightedStroke));
    if(opts.liveStroke)paintStroke(ctx,opts.liveStroke);
    face.stickers.forEach((s,i)=>{
      paintSticker(ctx,s);
      if(i===opts.selectedSticker){
        const [x,y]=toLogical([s.x,s.y]);ctx.strokeStyle='#254a72';ctx.lineWidth=3;ctx.setLineDash([7,5]);ctx.strokeRect(x-58,y-58,116,116);ctx.setLineDash([]);
      }
    });
    if(key!==card.cover&&card.caption){
      ctx.fillStyle='#f6ead0ee';ctx.fillRect(48,H-125,W-96,83);
      ctx.fillStyle='#303c41';ctx.textAlign='center';ctx.font='29px sans-serif';
      card.caption.split('\n').forEach((line,i)=>ctx.fillText(line,W/2,H-92+i*37,W-128));ctx.textAlign='start';
    }
    }
    if(opts.bookmark){
      ctx.fillStyle=card.bookmark==='boat'?'#d59f54':'#668e77';
      path(ctx,[[W-118,0],[W-42,0],[W-42,104],[W-80,83],[W-118,104]],true);ctx.fill();
      paintSticker(ctx,{type:card.bookmark,x:Math.round((W-80)/W*4095),y:Math.round(40/H*4095),scale:.75,rotation:0});
    }
    if(opts.clip){
      const x=opts.clip==='left'?100:W-100;ctx.fillStyle='#aa7955';ctx.fillRect(x-21,0,42,96);
      ctx.fillStyle='#694a36';ctx.fillRect(x-21,42,42,7);
    }
    if(opts.stamp){
      ctx.strokeStyle='#a54b42';ctx.fillStyle='#a54b42';ctx.lineWidth=4;ctx.beginPath();ctx.arc(108,149,40,0,Math.PI*2);ctx.stroke();ctx.font='20px sans-serif';ctx.textAlign='center';ctx.fillText(SOIJAK_FACE_T.paintFace_3,108,156);ctx.textAlign='start';
    }
  }
  if(opts.sketchLines){ctx.fillStyle='rgba(246,234,208,.18)';ctx.fillRect(0,0,W,H);paintSketch(ctx,opts.sketchLines,true);}
  ctx.restore();
}
export async function renderFace(card:Card|CardDraft,key:FaceKey,photos:readonly PhotoView[],opts:RenderFaceOptions={}):Promise<HTMLCanvasElement>{
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(opts.width??W));canvas.height=Math.round(canvas.width*H/W);
  const image=opts.blank?null:await loadPhoto(resolvePhotoSource(card[key].source,photos));paintFace(canvas,card,key,image,opts);return canvas;
}
