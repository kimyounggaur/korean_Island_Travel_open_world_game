import {SM_SCOPE_T} from './texts';
import * as THREE from 'three';
import {SEONMI_FOV,scopeAim,scopeAligned,scopeVisible,wrapAngle,type ScopeAim} from '../seonmi/navigation';
import type {HeightAt} from '../world/pier-plan';
import './seonmi-scope.css';
import {SKY_PATTERNS,type SkyId} from '../seonmi/model';
function button(text:string,action:()=>void){const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',action);return b;}
export interface ScopeOptions {
  camera:THREE.PerspectiveCamera;ground:HeightAt;target:THREE.Vector3;
  eye:()=>THREE.Vector3;water:()=>number;now:()=>number;canOpen:()=>boolean;
  lock:()=>void;restore:()=>void;stage:()=>void;observe:()=>Promise<boolean>;
  reducedMotion:()=>boolean;
}
export class SeonmiScope {
  readonly dialog=document.createElement('dialog');
  private readonly content=document.createElement('div');
  private saved?:{position:THREE.Vector3;quaternion:THREE.Quaternion;fov:number};
  private opener:HTMLElement|null=null;
  private view:'menu'|'scope'|'info'|'sky'='menu';private sky:SkyId='orion';private night=false;private zoom=0;
  private aim:ScopeAim={yaw:0,pitch:0};private alignedFor=0;private initialTime=0;private viewSec=0;private observed=false;private busy=false;private serial=0;
  private eye=new THREE.Vector3();private targetAim:ScopeAim={yaw:0,pitch:0};private visible=false;
  private status=document.createElement('p');private discover?:HTMLButtonElement;private direction?:HTMLElement;
  constructor(private o:ScopeOptions){
    this.dialog.className='sm-scope';this.dialog.setAttribute('aria-label',SM_SCOPE_T.text10);this.content.className='sm-scope-content';this.dialog.append(this.content);document.body.append(this.dialog);
    this.status.setAttribute('role','status');
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.back();});
    this.dialog.addEventListener('keydown',e=>{e.stopPropagation();if(this.view!=='scope')return;const d=SEONMI_FOV[this.zoom]/18*Math.PI/180*2;switch(e.key){case'ArrowLeft':this.rotate(d,0);break;case'ArrowRight':this.rotate(-d,0);break;case'ArrowUp':this.rotate(0,d);break;case'ArrowDown':this.rotate(0,-d);break;case'+':case'=':this.changeZoom(1);break;case'-':this.changeZoom(-1);break;default:return;}e.preventDefault();});
    this.dialog.addEventListener('close',()=>{if(this.saved)this.finish();});
  }
  get isOpen(){return this.dialog.open;}
  get previewNight(){return this.night&&this.isOpen;}
  get phase(){return this.initialTime+this.viewSec;}
  open(){
    if(this.isOpen||!this.o.canOpen())return false;
    const c=this.o.camera;this.saved={position:c.position.clone(),quaternion:c.quaternion.clone(),fov:c.fov};this.opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    this.eye.copy(this.o.eye());this.targetAim=scopeAim(this.eye,this.o.target);this.aim={...this.targetAim};this.visible=scopeVisible(this.eye,this.o.target,this.o.ground,this.o.water());
    this.view='menu';this.night=false;this.zoom=0;this.alignedFor=0;this.initialTime=this.o.now();this.viewSec=0;this.observed=false;this.busy=false;this.serial++;
    this.dialog.showModal();this.render();this.o.lock();return true;
  }
  private finish(){this.serial++;this.busy=false;const saved=this.saved;this.saved=undefined;if(saved){const c=this.o.camera;c.position.copy(saved.position);c.quaternion.copy(saved.quaternion);c.fov=saved.fov;c.updateProjectionMatrix();}this.night=false;this.o.restore();this.o.lock();this.opener?.focus({preventScroll:true});this.opener=null;}
  close(){if(!this.isOpen)return;this.dialog.close();this.finish();}
  private back(){if(this.view==='info'||this.view==='sky'){this.view='scope';this.render();}else if(this.view==='scope'){this.view='menu';this.night=false;this.alignedFor=0;this.render();}else this.close();}
  private rotate(yaw:number,pitch:number){this.aim.yaw=wrapAngle(this.aim.yaw+yaw);this.aim.pitch=Math.max(-10*Math.PI/180,Math.min(80*Math.PI/180,this.aim.pitch+pitch));this.alignedFor=0;}
  private changeZoom(d:number){this.zoom=Math.max(0,Math.min(2,this.zoom+d));this.alignedFor=0;this.render();}
  private toStage(){this.close();this.o.stage();}
  private async record(){
    if(this.busy||!this.isOpen||this.view!=='scope'||this.night||!this.visible||this.alignedFor<.6-1e-9)return;
    const serial=this.serial;this.busy=true;if(this.discover)this.discover.disabled=true;let ok=false;try{ok=await this.o.observe();}catch{}finally{if(serial===this.serial)this.busy=false;}
    if(serial!==this.serial||!this.isOpen)return;this.observed=ok;this.view='info';this.render();
  }
  private render(){
    this.dialog.dataset.view=this.view;this.content.replaceChildren();const head=document.createElement('h2');head.textContent=this.view==='menu'?SM_SCOPE_T.text03:this.view==='scope'?SM_SCOPE_T.text11:this.view==='sky'?SM_SCOPE_T.text12:SM_SCOPE_T.text13;this.content.append(head);
    const choices=document.createElement('div');choices.className='sm-scope-actions';
    if(this.view==='menu'){
      const desc=document.createElement('p');desc.textContent=SM_SCOPE_T.text14;this.content.append(desc);
      choices.append(button(SM_SCOPE_T.text11,()=>{this.view='scope';this.aim={...this.targetAim};this.render();}),button(SM_SCOPE_T.text15,()=>{this.view='scope';this.night=true;this.aim={...this.targetAim};this.render();}),button(SM_SCOPE_T.text16,()=>this.toStage()),button(SM_SCOPE_T.text17,()=>this.close()));
    }else if(this.view==='scope'){
      const pad=document.createElement('div');pad.className='sm-scope-drag';pad.tabIndex=0;pad.setAttribute('aria-label',SM_SCOPE_T.text18);pad.textContent='＋';
      let pt:{id:number;x:number;y:number}|null=null;
      pad.addEventListener('pointerdown',e=>{pt={id:e.pointerId,x:e.clientX,y:e.clientY};pad.setPointerCapture(e.pointerId);});
      pad.addEventListener('pointermove',e=>{if(pt?.id!==e.pointerId)return;const f=SEONMI_FOV[this.zoom]*Math.PI/180;this.rotate(-(e.clientX-pt.x)/Math.max(160,pad.clientWidth)*f*.8,(e.clientY-pt.y)/Math.max(100,pad.clientHeight)*f*.8);pt.x=e.clientX;pt.y=e.clientY;});
      const release=()=>{pt=null;};pad.addEventListener('pointerup',release);pad.addEventListener('pointercancel',release);pad.addEventListener('lostpointercapture',release);
      this.content.append(pad);this.direction=document.createElement('span');this.direction.className='sm-scope-dir';
      choices.append(button('←',()=>this.rotate(.025,0)),button('→',()=>this.rotate(-.025,0)),button('↑',()=>this.rotate(0,.025)),button('↓',()=>this.rotate(0,-.025)),button('−',()=>this.changeZoom(-1)),button('+',()=>this.changeZoom(1)),button(SM_SCOPE_T.text19,()=>{if(this.visible){this.aim={...this.targetAim};this.alignedFor=0;}}),button(this.night?SM_SCOPE_T.text20:SM_SCOPE_T.text21,()=>{this.night=!this.night;this.alignedFor=0;this.render();}));
      this.discover=button(SM_SCOPE_T.text22,()=>void this.record());this.discover.disabled=true;choices.append(this.discover,button(SM_SCOPE_T.text12,()=>{this.view='sky';this.alignedFor=0;this.render();}),button(SM_SCOPE_T.text23,()=>{this.observed=false;this.view='info';this.render();}),button(SM_SCOPE_T.text24,()=>this.back()));
      this.content.append(this.direction,this.status);
    }else if(this.view==='sky'){
      const map=document.createElement('canvas');map.width=480;map.height=180;map.className='sm-sky-map';map.setAttribute('role','img');map.setAttribute('aria-label',SKY_PATTERNS[this.sky].label+SM_SCOPE_T.text25);
      const c=map.getContext('2d'),pattern=SKY_PATTERNS[this.sky];if(c){c.fillStyle='#152942';c.fillRect(0,0,480,180);c.strokeStyle='#b9cfda';c.lineWidth=1.5;for(const edge of pattern.edges){const [a,b]=edge.split('-').map(Number);c.beginPath();c.moveTo(pattern.points[a-1][0]*440+20,pattern.points[a-1][1]*140+20);c.lineTo(pattern.points[b-1][0]*440+20,pattern.points[b-1][1]*140+20);c.stroke();}pattern.points.forEach(([x,y],i)=>{const px=x*440+20,py=y*140+20;c.fillStyle='#fff3c5';c.beginPath();c.arc(px,py,4.5,0,Math.PI*2);c.fill();c.font='12px sans-serif';c.fillText(String(i+1),px+7,py-7);});}
      this.content.append(map);const msg=document.createElement('p');msg.textContent=SM_SCOPE_T.text26;this.content.append(msg);
      for(const id of Object.keys(SKY_PATTERNS) as SkyId[])choices.append(button(SKY_PATTERNS[id].label,()=>{this.sky=id;this.render();}));choices.append(button(SM_SCOPE_T.text27,()=>this.back()));
    }else{
      const p=document.createElement('p');p.textContent=this.observed?SM_SCOPE_T.text28:SM_SCOPE_T.text29;this.content.append(p);choices.append(button(SM_SCOPE_T.text30,()=>this.toStage()),button(SM_SCOPE_T.text27,()=>this.back()));
    }
    this.content.append(choices);if(this.view!=='scope'){this.discover=undefined;this.direction=undefined;}const first=choices.querySelector('button');first?.focus({preventScroll:true});
  }
  update(dt:number){
    if(!this.isOpen)return; if(document.hidden){this.close();return;}
    const valid=Number.isFinite(dt)&&dt>=0&&dt<=.25;
    if(valid&&this.view!=='sky'&&this.view!=='info')this.viewSec+=dt;
    const fov=this.view==='scope'?SEONMI_FOV[this.zoom]:30, aim=this.view==='scope'?this.aim:this.targetAim;
    const c=this.o.camera;c.position.copy(this.eye);c.fov=fov;c.updateProjectionMatrix();
    const h=Math.cos(aim.pitch);c.lookAt(this.eye.x+Math.sin(aim.yaw)*h,this.eye.y+Math.sin(aim.pitch),this.eye.z+Math.cos(aim.yaw)*h);
    if(this.view==='scope'){
      const aligned=valid&&this.visible&&!this.night&&scopeAligned(this.aim,this.targetAim,fov);
      this.alignedFor=aligned?Math.min(.6,this.alignedFor+dt):0;
      if(this.discover)this.discover.disabled=this.busy||this.alignedFor<.6-1e-9;
      const msg=this.night?SM_SCOPE_T.text31:!this.visible?SM_SCOPE_T.text32:this.alignedFor>=.6-1e-9?SM_SCOPE_T.text33:SM_SCOPE_T.text34;
      if(this.status.textContent!==msg)this.status.textContent=msg;
      if(this.direction){const t=`${fov}° · ${Math.round(((180-this.aim.yaw*180/Math.PI)%360+360)%360)}°`;if(this.direction.textContent!==t)this.direction.textContent=t;}
    }
  }
  dispose(){this.close();this.dialog.remove();}
}
