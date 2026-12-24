import {SM_UI_T} from '../ui/texts';
/**
 * Seonmido's authored paper cutouts. Local coordinates are millimetres, y up.
 * The vector fallback uses the exact same projection and keyframes as judging.
 * No scenery, movement, or renderer state is modified.
 */
import { ASSETS, poseAt, project, type AssetId, type Draft, type Keyframe, type Track } from '../seonmi/model';
const NS='http://www.w3.org/2000/svg';
export const svgNode=<K extends keyof SVGElementTagNameMap>(tag:K,attrs:Record<string,string|number>={}):SVGElementTagNameMap[K]=>{
  const el=document.createElementNS(NS,tag);for(const [name,value] of Object.entries(attrs))el.setAttribute(name,String(value));return el;
};
function path(root:SVGElement,d:string,fill='currentColor',stroke?:string,width=1){root.append(svgNode('path',{d,fill,...(stroke?{stroke,'stroke-width':width,'stroke-linecap':'round','stroke-linejoin':'round'}:{})}));}
function circle(root:SVGElement,x:number,y:number,r:number,fill='currentColor'){root.append(svgNode('circle',{cx:x,cy:y,r,fill}));}
function ellipse(root:SVGElement,x:number,y:number,rx:number,ry:number,fill='currentColor',attrs:Record<string,string|number>={}){root.append(svgNode('ellipse',{cx:x,cy:y,rx,ry,fill,...attrs}));}
function rect(root:SVGElement,x:number,y:number,w:number,h:number,fill='currentColor',rx=0){root.append(svgNode('rect',{x,y,width:w,height:h,fill,rx}));}
function text(root:SVGElement,x:number,y:number,content:string,fill='#e8d8b3',size=9,anchor='middle'){const t=svgNode('text',{x,y,fill,'font-size':size,'text-anchor':anchor,'font-family':'system-ui,sans-serif'});t.textContent=content;root.append(t);}
const blank='#f5dba6';
const seam='#705f4d';
function starPath(r=8){return Array.from({length:10},(_,i)=>{const a=Math.PI/2+i*Math.PI/5,R=i%2?r*.43:r;return (i?'L':'M')+(Math.cos(a)*R).toFixed(2)+' '+(Math.sin(a)*R).toFixed(2);}).join(' ')+'Z';}
function flower(g:SVGGElement,key:Keyframe){const o=key.opening??(key.pose==='closed'?.05:1);path(g,'M0 0 Q-3 15 0 34','none','currentColor',2);
  path(g,'M-1 12 Q-18 10 -13 24 Q-1 23 -1 12 M0 21 Q17 20 13 31 Q3 33 0 21');
  for(let i=0;i<5;i++){const a=i*72;ellipse(g,0,38+o*5,2.6+o*3.7,4.7,'currentColor',{transform:'rotate('+a+' 0 38)'});}circle(g,0,38,3.2,blank);}
function boat(g:SVGGElement,sail:boolean,paper:boolean){const w=paper?32:sail?40:42;
  path(g,'M'+(-w)+' 0 Q'+(-w+4)+' -5 '+(-w+10)+' -6 H'+(w-12)+' Q'+(w-3)+' -2 '+w+' 5 L'+(w-6)+' 9 H'+(-w+4)+'Z');
  if(sail){path(g,'M0 8 V68','none','currentColor',2);path(g,'M-2 67 L-34 17 H-2Z M3 59 L32 17 H3Z');}
  else if(paper){path(g,'M-19 8 L0 23 L19 8 M0 23 L0 3','none',blank,1.5);}
  else {rect(g,-14,9,26,14,'currentColor',1.5);rect(g,-9,14,7,6,blank,1);rect(g,2,14,7,6,blank,1);path(g,'M-18 22 H16 L20 25 H-22Z M10 25 V32 H27 L10 27');}
  path(g,'M'+(-w+8)+' 0 H'+(w-8),'none',blank,1.1);
}
export function paperCutout(asset:AssetId,key:Keyframe):SVGGElement {
  const g=svgNode('g');
  switch(asset){
    case 'moka':{
      const curled=key.pose==='curl',stretch=key.pose==='pawFull'||key.pose==='reach',look=key.pose==='look'||stretch;
      if(curled){ellipse(g,-2,14,24,14);ellipse(g,12,22,12,10);path(g,'M3 28 L5 40 L14 31 L23 37 L24 25Z M-23 11 Q-38 29 -12 29 Q3 21 -7 14 L-11 17 Q-4 24 -17 24 Q-27 21 -23 11Z');ellipse(g,18,24,2,.8,blank);rect(g,-11,0,19,6,'currentColor',3);}
      else{
        path(g,'M-16 9 Q-34 19 -27 35 Q-18 48 -24 58 Q-14 55 -14 42 Q-17 29 -8 26 L-8 15Z');
        ellipse(g,-4,27,17,25);ellipse(g,4,52,19,16);path(g,'M-12 59 L-14 72 L-1 65 L12 65 L22 72 L21 54Z');
        ellipse(g,12,51,3,2,blank);ellipse(g,-3,53,2,2,blank);path(g,'M18 47 L23 45 L18 43Z',blank);
        rect(g,-16,0,13,13,'currentColor',4);rect(g,-1,0,13,12,'currentColor',4);path(g,'M-12 2 H-5 M3 2 H8','none',blank,1.5);
        if(stretch){const u=Math.max(0,Math.min(1,(key.angle??(key.pose==='pawFull'?105:0))/105)),px=12+20*u,py=34+34*u;path(g,'M8 24 Q16 29 '+(px-4)+' '+(py-9)+' L'+px+' '+py,'none','currentColor',7);circle(g,px,py,3);circle(g,px+.4,py,1.15,blank);circle(g,7,28,1.6,seam);}
        else {path(g,look?'M9 24 Q23 27 20 44':'M9 22 Q17 10 11 7','none','currentColor',7);circle(g,9,24,1.4,seam);}
      }break;
    }
    case 'duri':{ellipse(g,-3,24,27,17);ellipse(g,21,38,16,14);ellipse(g,33,33,6,6);path(g,'M15 47 L4 55 Q-3 40 13 33 M18 26 L10 17 L28 20Z M-27 23 Q-42 32 -31 45 Q-34 28 -26 30Z');rect(g,-23,0,9,18,'currentColor',3);rect(g,10,0,9,18,'currentColor',3);circle(g,25,41,2,blank);path(g,'M34 33 L39 34 L36 30Z',blank);break;}
    case 'gull':path(g,'M-42 19 Q-24 33 -5 18 Q0 16 5 18 Q24 33 42 19 Q24 26 8 9 L16 2 L4 5 L0 0 L-4 5 L-16 2 L-8 9 Q-24 26 -42 19Z');break;
    case 'rabbit':ellipse(g,0,18,18,18);ellipse(g,9,40,12,13);ellipse(g,2,56,4,13);ellipse(g,13,55,4,13,'currentColor',{transform:'rotate(-12 13 55)'});ellipse(g,-17,12,5,5);ellipse(g,6,1,12,3);circle(g,14,43,1.7,blank);break;
    case 'tower':path(g,'M-13 0 H13 L8 61 H-8Z M-16 61 H16 V65 H-16Z M-10 65 H10 V72 H-10Z M-12 72 L0 78 L12 72Z');rect(g,-2,0,4,11,blank,2);rect(g,-6,65,4,6,blank);rect(g,2,65,4,6,blank);break;
    case 'island':path(g,'M-66 0 Q-49 3 -37 17 Q-22 14 -9 30 Q0 38 12 23 Q25 16 35 19 Q56 1 66 0Z');path(g,'M-30 16 Q-16 10 -6 13 Q19 7 35 17','none',blank,.7);break;
    case 'pine':path(g,'M-4 0 H4 L5 60 H-4Z M-30 28 Q-4 23 4 56 Q-16 50 -24 60 H-8 Q-21 63 0 82 Q12 64 25 64 L12 53 H31 Q22 34 5 36 Q13 31 24 28Z');break;
    case 'cloud':path(g,'M-44 4 Q-50 12 -39 17 Q-30 16 -28 13 Q-27 29 -11 26 Q1 35 13 23 Q26 30 33 15 Q46 18 45 9 Q45 1 33 2Z');break;
    case 'moon':path(g,'M9 48 Q-19 43 -20 22 Q-18 -1 4 0 Q22 0 20 18 Q5 9 -1 23 Q-8 40 9 48Z');break;
    case 'star':path(g,starPath());break;
    case 'flower':flower(g,key);break;
    case 'wave':path(g,'M-72 0 Q-60 12 -48 5 Q-36 -2 -24 5 Q-12 12 0 5 Q12 -2 24 5 Q36 12 48 5 Q60 -2 72 5 V-7 H-72Z');break;
    case 'chair':rect(g,-19,1,4,23);rect(g,15,1,4,23);rect(g,-21,22,42,5,'currentColor',2);rect(g,-18,25,6,23,'currentColor',2);rect(g,12,25,6,23,'currentColor',2);rect(g,-18,42,36,6,'currentColor',2);break;
    case 'pot':path(g,'M-14 25 H14 L10 0 H-10Z M-16 24 H16 V28 H-16Z');path(g,'M-11 19 Q0 13 11 19 M-9 8 Q0 4 9 8','none',blank,1.25);break;
    case 'blanket':path(g,'M-30 2 L19 0 Q33 10 25 28 Q2 24 -28 30 Q-19 12 -30 2Z');path(g,'M-20 4 Q-12 15 -19 24 M-4 4 L4 23 M10 3 L20 24','none',blank,1.2);break;
    case 'ladder':rect(g,-14,0,4,82,'currentColor',1);rect(g,10,0,4,82,'currentColor',1);for(let y=5;y<80;y+=12)rect(g,-12,y,25,3,'currentColor',1);break;
    case 'boat':boat(g,false,false);break;
    case 'sailboat':boat(g,true,false);break;
    case 'paperboat':boat(g,false,true);break;
    case 'welcomeBoat':boat(g,false,false);break;
    case 'butterfly':{const folded=key.pose==='land'||key.pose==='closed'?.35:1;ellipse(g,-8*folded,6,8*folded,12,'currentColor',{transform:'rotate(25 -8 6)'});ellipse(g,8*folded,6,8*folded,12,'currentColor',{transform:'rotate(-25 8 6)'});ellipse(g,-6*folded,-4,6*folded,7);ellipse(g,6*folded,-4,6*folded,7);path(g,'M0 -10 V14 M0 12 L-4 19 M0 12 L4 19','none','currentColor',1.5);break;}
    case 'stool':rect(g,-24,11,48,5,'currentColor',2);path(g,'M-18 12 L-22 0 H-17 L-12 12 M18 12 L22 0 H17 L12 12Z');break;
  }
  return g;
}
function appendStarDots(g:SVGElement){for(let i=0;i<21;i++){const x=(i*73+31)%369+5,y=(i*29+19)%112+8;circle(g,x,y,i%4===0?1.1:.45,'#a28c66');}}
let stageSerial=0;
export function createPaperStage():SVGSVGElement{
  const serial=++stageSerial,gradientId='sm-paper-glow-'+serial,clipId='sm-paper-clip-'+serial;
  const view=svgNode('svg',{viewBox:'0 0 384 216',class:'sm-stage','aria-label':SM_UI_T.label166,role:'img'});
  const defs=svgNode('defs');
  const grad=svgNode('radialGradient',{id:gradientId,cx:'49%',cy:'43%',r:'72%'});
  for(const [offset,c] of [['0%','#fff2c8'],['62%','#f4d89f'],['100%','#d9a96d']])grad.append(svgNode('stop',{offset,'stop-color':c}));
  const clip=svgNode('clipPath',{id:clipId});clip.append(svgNode('rect',{width:384,height:216,rx:3}));defs.append(grad,clip);view.append(defs);
  const bg=svgNode('g',{'clip-path':'url(#'+clipId+')'});rect(bg,0,0,384,216,'url(#'+gradientId+')',3);
  appendStarDots(bg);path(bg,'M0 174 Q58 157 105 173 Q174 148 232 169 Q316 152 384 169 V216 H0Z','#cba77d');
  path(bg,'M0 192 Q50 187 90 192 T180 192 T270 192 T384 192 V216 H0Z','#b88d64');
  path(bg,'M0 180 H384','none','#ab8259',.55);path(bg,'M0 190 H384','none','#9e7d5a',.5);
  const art=svgNode('g',{'data-shadow-layer':'true'});bg.append(art);view.append(bg);return view;
}
export function updatePaperStage(view:SVGSVGElement,draft:Draft,tick:number,selected='',temporary?:{id:string;key:Keyframe}):void{
  const art=view.querySelector('[data-shadow-layer]')!;const frag=document.createDocumentFragment();
  const ordered=[...draft.tracks].sort((a,b)=>a.layer-b.layer);
  for(const track of ordered){const key=temporary?.id===track.id?temporary.key:poseAt(track,tick);if(!key?.visible)continue;
    const p=project(track,key),asset=ASSETS[track.asset];
    const g=svgNode('g',{transform:'translate('+(192+p.x)+' '+(108-p.y)+') scale('+(p.m*track.scale[0]/track.scale[1])+' '+(-p.m*track.scale[0]/track.scale[1])+')','data-track-id':track.id,color:'#282923'});
    const outline=paperCutout(track.asset,key);
    if(track.design?.paper==='hanji'){outline.setAttribute('opacity','.55');outline.setAttribute('color',track.design.color);}
    if(track.design?.paper==='cutout')outline.setAttribute('color',track.design.color);
    if(track.design){for(const [index,variant] of track.design.variants.entries()){if(!variant)continue;const y=asset.height*(.16+index*.14),r=1+variant*.14;circle(outline,0,y,r,blank);circle(outline,asset.width*.12,y,r*.75,blank);}}
    if(track.design?.paper==='cutout'){outline.setAttribute('opacity','.91');circle(outline,0,Math.max(3,asset.height*.22),Math.min(2.5,asset.width*.08),blank);}
    if(key.angle&&track.asset!=='moka')outline.setAttribute('transform','rotate('+(-key.angle)+')');
    g.append(outline);
    if(track.id===selected){g.append(svgNode('rect',{x:-asset.width/2-3,y:-4,width:asset.width+6,height:asset.height+7,rx:2,fill:'none',stroke:'#0b786f','stroke-width':1/p.m,'stroke-dasharray':'3 2','pointer-events':'none'}));circle(g,0,0,2.5,'#ef7d42');}
    // Transparent hit target also covers tiny silhouettes without changing judgement.
    const hit=svgNode('rect',{x:-Math.max(asset.width/2,16),y:-9,width:Math.max(asset.width,32),height:Math.max(asset.height,31)+11,fill:'transparent','pointer-events':'all'});
    g.insertBefore(hit,g.firstChild);frag.append(g);
  }
  art.replaceChildren(frag);
}
export function sideStage(track:Track|undefined,key:Keyframe|null):SVGSVGElement{
  const v=svgNode('svg',{viewBox:'0 0 384 158',class:'sm-side',role:'img','aria-label':SM_UI_T.label167});
  rect(v,0,0,384,158,'#183e43',5);
  path(v,'M25 130 H357','none','#dfbc8a',4);
  const sx=42,screen=342,px=screen-(key?.d??100),y=70;
  path(v,'M'+sx+' '+y+' L'+screen+' 18 M'+sx+' '+y+' L'+screen+' 122','none','#bb9f64',1);
  rect(v,screen-3,18,6,104,'#f3dbac',2);rect(v,screen-9,15,18,5,'#795944',2);rect(v,screen-9,121,18,5,'#795944',2);
  circle(v,sx,y,13,'#f2a856');circle(v,sx,y,6,'#fff0af');rect(v,sx-8,y+13,16,9,'#7d644b',3);
  path(v,'M'+px+' 124 V'+(y-15),'none','#dfbf86',1.4);
  if(track&&key){const puppet=paperCutout(track.asset,key);puppet.setAttribute('transform','translate('+px+' '+(y+25)+') scale(.34 -.34)');puppet.setAttribute('color','#ece1b7');v.append(puppet);}
  path(v,'M'+px+' 142 H'+screen,'none','#e8cf98',1.3);path(v,'M'+px+' 138 V146 M'+screen+' 138 V146','none','#e8cf98',1);
  text(v,sx,102,SM_UI_T.label168, '#ead8b6',9);text(v,px,14,SM_UI_T.label169, '#ead8b6',9);text(v,screen,11,SM_UI_T.label170, '#ead8b6',9);text(v,(px+screen)/2,153,(key?.d??100)+' mm','#f3dca6',9);
  return v;
}
export function cabinIllustration(opening=false):SVGSVGElement{
  const v=svgNode('svg',{viewBox:'0 0 560 310',class:'sm-room',role:'img','aria-label':SM_UI_T.label171});
  const defs=svgNode('defs');const sky=svgNode('linearGradient',{id:'sm-window-sky',x1:0,y1:0,x2:0,y2:1});sky.append(svgNode('stop',{offset:'0%','stop-color':'#304e69'}),svgNode('stop',{offset:'100%','stop-color':'#ad9686'}));defs.append(sky);v.append(defs);
  rect(v,0,0,560,310,'#c9ad82',8);
  path(v,'M0 0 H560 V195 L0 246Z','#d0b58b');
  path(v,'M0 246 L560 195 V310 H0Z','#927151');
  path(v,'M0 0 H72 V254 L0 282Z','#6c4b39');
  path(v,'M515 0 H560 V195 L515 215Z','#79553e');
  rect(v,78,10,435,9,'#75543c',3);rect(v,78,68,435,4,'#a68761');
  for(let j=0;j<8;j++)path(v,'M'+(74+j*53)+' 20 V208','none','#c09e71',.6);
  rect(v,288,36,196,112,'#75543a',11);rect(v,297,44,178,95,'url(#sm-window-sky)',6);
  circle(v,428,63,14,'#f5deaa');circle(v,434,58,13,'#405872');
  path(v,'M297 110 Q341 97 378 107 Q421 100 475 118 V140 H297Z','#42727b');
  path(v,'M303 119 H347 M382 131 H457 M314 134 H368','none','#aac2b7',1);
  rect(v,385,44,4,95,'#806347');rect(v,297,90,178,3,'#806347');
  // Table and shadow theatre cabinet with brass corners and two separate drawer handles.
  path(v,'M123 205 L457 172 L516 206 L183 249Z','#5e422f');
  path(v,'M183 249 L516 206 V217 L183 261Z','#392e28');
  path(v,'M140 206 L455 178 L499 201 L185 238Z','#e0b884');
  path(v,'M184 246 V303 H198 L209 242 M469 216 L481 270 H492 L494 213Z','#694d39');
  rect(v,86,145,72,80,'#664633',4);rect(v,92,152,61,33,'#b3855c',2);rect(v,92,188,61,30,'#a47751',2);rect(v,110,165,24,4,'#e6c081',2);rect(v,110,202,24,4,'#e6c081',2);
  const stage=svgNode('g',{class:opening?'sm-box-unfolding':'sm-box-closed'});
  path(stage,'M198 203 L369 183 L422 205 L249 228Z','#513c2f');
  path(stage,'M249 228 L422 205 V217 L249 242Z','#402c25');
  path(stage,'M198 203 L249 228 V242 L198 217Z','#755338');
  path(stage,'M198 196 L369 177 L422 199 L249 221Z','#b78951');
  const lid=svgNode('g',{class:'sm-box-lid'});
  path(lid,'M198 196 L369 177 L422 199 L249 221Z','#af7c46');
  path(lid,'M205 194 L369 179 L414 199 L250 217Z','none','#dcb27a',1.5);
  path(lid,'M257 198 Q300 183 347 188','none','#805a37',1);
  for(const [x,y] of [[201,196],[368,178],[419,198],[249,220]] as const)circle(lid,x,y,3,'#e1bc7b');
  stage.append(lid);
  const frame=svgNode('g',{class:'sm-box-frame'});
  path(frame,'M214 192 L214 91 L391 72 L391 199','none','#69503b',5);
  path(frame,'M214 91 L391 72 L391 163 L214 182Z','#f7d8a1','#896547',2);
  path(frame,'M222 173 Q245 160 265 170 Q290 142 325 167 Q354 149 384 154','none','#bdab80',2);
  stage.append(frame);path(stage,'M320 216 l15 -2 v10 l-15 2Z','#dfb778');circle(stage,328,221,2,'#695033');v.append(stage);
  rect(v,433,186,27,16,'#724e34',3);rect(v,439,184,15,4,'#e7c486',1);circle(v,447,195,3,'#e6b475');
  path(v,'M72 294 L550 238 M72 269 L550 217','none','#79563c',1.2);
  return v;
}
