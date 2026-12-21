import { VILLAGE_COPY } from "../ui/texts";
import type { PerspectiveCamera, Vector3, Quaternion } from 'three';
import type { GameClock } from '../play/clock';
import type { PlaySession } from '../play/session';
import type { TideModel } from '../tide/model';
import { level } from '../tide/model';
import { bearingDir } from '../world/places';
import { RewindPanel } from '../ui/rewind-panel';
import type { LoopSpots } from './spots';
import type { RestSeat } from './rest';
import { RewindMotion, type RewindView, type RewindWindow, rewindClock, rewindContext, rewindStatus, rewindView, rewindWindow, snapAgo } from './rewind';

interface RewindDependencies {
  clock: GameClock;
  model: TideModel;
  crest: number;
  spots: LoopSpots;
  play: () => PlaySession | undefined;
  seat: () => RestSeat | null;
  ground: (x:number,z:number)=>number;
  blocked: () => boolean; // other UI, port transitions and warnings, excluding this controller's lock
  calm: () => boolean;
  restEnabled: () => boolean;
  canvas: HTMLCanvasElement;
  syncLocks: () => void;
  release: () => void;
  /** Restore visible objects and water on the same frame, before input unlock. */
  onEnd: () => void;
  onShortcut: (key:'KeyJ'|'KeyC'|'KeyM')=>void;
}
export class RewindController {
  private readonly panel: RewindPanel;
  private readonly abort = new AbortController();
  private current: RestSeat|null = null;
  private window: RewindWindow|null = null;
  private motion = new RewindMotion();
  private original: { camera:PerspectiveCamera; fov:number; position:Vector3; rotation:Quaternion }|null = null;
  constructor(private d: RewindDependencies) {
    this.panel = new RewindPanel({
      choose: choice=>{
        if(!this.window || this.motion.closing)return;
        if(choice==='close')this.close();
        else this.choose(choice==='now'?0:choice==='low'?this.window.low:this.window.high);
      },
      manual: n=>{if(this.window){this.motion.set(snapAgo(n,this.window));this.display(false);}},
      interrupt:()=>{if(!this.motion.closing)this.motion.stop();},
      settle:()=>this.display(true),
      boundary: side=>this.panel.message(side==='left'?VILLAGE_COPY.rewind_controller.text01:d.restEnabled()?VILLAGE_COPY.rewind_controller.text02:VILLAGE_COPY.rewind_controller.text03),
    }, d.canvas);
    const signal=this.abort.signal;
    window.addEventListener('keydown', e=>this.key(e),{capture:true,signal});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.cancel(false);},{signal});
    d.canvas.addEventListener('webglcontextlost',()=>this.cancel(false),{signal});
    window.addEventListener('pagehide',()=>this.cancel(false),{signal});
    document.addEventListener('click',e=>{
      if(this.active && e.target instanceof Element && e.target.closest('#bSettings,#bCard,#bSearch,#bMap,#bJournal,#bRollbook')) this.cancel(false);
    },{capture:true,signal});
  }
  get active():boolean {return this.window!==null;}
  get view():RewindView|null {return this.window?rewindView(this.d.model,this.window,this.motion.ago):null;}
  private validPlayer():PlaySession|undefined {
    const {play,seat,clock,blocked,ground,spots} = this.d;
    const p=play(), s=this.current;
    if(!p||!s||s!==seat()||blocked()||clock.skipping||document.hidden||p.mode!=='walk'||p.warnOn||p.missedOpen||p.walkSupport.kind!=='ground')return;
    const center=spots.seats[s],eye=spots.eyes[s],y=ground(p.pl.x,p.pl.z);
    if(!center.valid||!eye.valid||!Number.isFinite(y)||y<=level(this.d.model,clock.t)||
      Math.hypot(p.pl.x-center.x,p.pl.z-center.z)>5||Math.abs(center.y-p.walkSupport.y)>1.3) return;
    return p;
  }
  open(): boolean {
    if(this.active||this.d.clock.skipping)return false;
    this.current=this.d.seat();
    const p=this.validPlayer();
    if(!p||p.uiLock){this.current=null;return false;}
    this.motion=new RewindMotion();
    this.window=rewindWindow(this.d.model,this.d.clock.t,this.d.crest);
    this.d.release();
    this.panel.show(this.window,this.current==='largeBeach'?this.d.crest:null);
    this.display(true);
    this.d.syncLocks();
    return true;
  }
  private display(announce:boolean):void{
    const w=this.window,v=this.view,p=this.d.play();
    if(!w||!v||!this.current||!p)return;
    this.panel.render(v.ago,rewindClock(this.d.clock,w,v),rewindStatus(this.d.model,w,v),
      rewindContext(this.current,this.d.crest,w,v,p.mooring?.berth??null,(b,h)=>p.clearDeparture(b,h)),announce);
  }
  private choose(target:number|null,manual=false):void {
    if(!this.window||this.motion.closing||target===null)return;
    this.panel.message('');
    if(manual) {
      this.motion.set(snapAgo(target,this.window));
      this.display(true);
    } else {
      this.motion.choose(target,this.d.calm());
      this.display(!this.motion.animating);
    }
  }
  private key(e:KeyboardEvent):void {
    if(!this.active||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.code==='KeyJ'||e.code==='KeyC'||e.code==='KeyM') {
      e.preventDefault();e.stopImmediatePropagation();
      if(e.repeat)return;
      this.cancel(false);this.d.onShortcut(e.code);return;
    }
    const keys=['Escape','ArrowLeft','ArrowRight','Home','End','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD'];
    if(!keys.includes(e.code))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(e.code==='Escape'){this.close();return;}
    if(this.motion.closing)return;
    if(e.code==='Home'){this.choose(780,true);return;}
    if(e.code==='End'){this.choose(0,true);return;}
    if(e.code==='ArrowLeft'||e.code==='ArrowRight'){
      const next=this.motion.ago+(e.code==='ArrowLeft'?1:-1)*(e.shiftKey?60:10);
      this.choose(next,true);
      if(next>780)this.panel.message(VILLAGE_COPY.rewind_controller.text01);
      else if(next<0)this.panel.message(this.d.restEnabled()?VILLAGE_COPY.rewind_controller.text02:VILLAGE_COPY.rewind_controller.text03);
    }
  }
  close():void{
    if(!this.active||this.motion.closing)return;
    if(this.motion.choose(0,this.d.calm(),true))this.cancel();
    else this.panel.closing(true);
  }
  /** Called from the view-only branch. Do not advance clock, player, village, or visits while active. */
  advance(dt:number):void{
    if(!this.window)return;
    if(!this.validPlayer()||this.d.clock.t!==this.window.t0){this.cancel(false);return;}
    const animating=this.motion.animating;
    if(this.d.calm()&&this.motion.animating){
      // The controller may be interrupted by the settings panel. A changed OS preference also applies immediately.
      // Advance to the target without animation once calm is enabled.
      dt=4;
    }
    if(this.motion.advance(dt)){this.cancel();return;}
    if(animating)this.display(!this.motion.animating);
  }
  applyCamera(camera:PerspectiveCamera):boolean{
    if(!this.active||!this.current)return false;
    if(!this.original)this.original={camera,fov:camera.fov,position:camera.position.clone(),rotation:camera.quaternion.clone()};
    const eye=this.d.spots.eyes[this.current],plaza=this.current==='plaza',landscape=camera.aspect>1;
    const yaw=plaza?11:landscape?196:195,pitch=(plaza?11:2.5)*Math.PI/180;
    const [dx,dz]=bearingDir(yaw);
    const fov=landscape?40:55;
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
    camera.position.set(eye.x,eye.y+1.25,eye.z);
    camera.lookAt(eye.x+dx*Math.cos(pitch),camera.position.y-Math.sin(pitch),eye.z+dz*Math.cos(pitch));
    return true;
  }
  cancel(restoreFocus=true):void {
    if(!this.active)return;
    this.window=null;this.current=null;this.motion.set(0);
    if(this.original){
      const {camera,fov,position,rotation}=this.original;
      camera.position.copy(position);camera.quaternion.copy(rotation);camera.fov=fov;camera.updateProjectionMatrix();
      this.original=null;
    }
    this.panel.hide(restoreFocus);
    // A render-frame callback restores tide/markers/boat while game input is still locked.
    this.d.onEnd();
    this.d.release();
    this.d.syncLocks();
  }
  dispose():void{this.cancel(false);this.abort.abort();this.panel.dispose();}
}
