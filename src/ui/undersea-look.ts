/** A nonmodal surface-viewing window. It observes the boat without changing its movement or time. */
import './undersea-look.css';
import { UNDERSEA_T as T } from './texts';

export interface UnderseaLookState {
  available: boolean;
  inBoat: boolean;
  explorer: boolean;
  blocked: boolean;
  night: boolean;
  speed: number;
  depth: number;
  bottom: number;
  calm: boolean;
}

export interface LensCircle { x: number; y: number; diameter: number }
export interface LensObstacle { left: number; right: number; top: number; bottom: number; kind?: 'tide'|'acts' }
interface LensScene { setUnderseaLens(circle: LensCircle | null, amount?: number): void }
interface LookOptions { toast: (text: string) => void; onVisible?: () => void; onPair?: () => void }

export const LOOK_TEXT = {
  wait: T.lookSpeed, fast: T.fast, boat: T.explorerOnly, dark: T.night,
  small: T.small, first: T.first, note: T.disclaimer, exposed: T.uncovered,
  unavailable: T.unavailable, blocked: T.lookBlocked,
} as const;

export function lookReason(s: UnderseaLookState): string | null {
  if (!s.available || !s.inBoat) return LOOK_TEXT.unavailable;
  if (!s.explorer) return LOOK_TEXT.boat;
  if (s.blocked) return LOOK_TEXT.blocked;
  if (s.night) return LOOK_TEXT.dark;
  if (!Number.isFinite(s.speed) || s.speed >= 2.2) return LOOK_TEXT.wait;
  return null;
}
export function lookLabel(depth:number, bottom:number):string {
  if (!Number.isFinite(depth) || !Number.isFinite(bottom)) return T.invalidDepth;
  if (depth <= 0) return LOOK_TEXT.exposed;
  if (depth > 8) return T.deepLabel(depth);
  return T.lookLabel(depth,bottom);
}

const clamp01=(x:number)=>Math.max(0,Math.min(1,x));
const sm=(a:number,b:number,x:number)=>{const t=clamp01((x-a)/(b-a));return t*t*(3-2*t);};
/** Matches the glass-opacity portion of the shader (without foam and scene fog). */
export function glassOpacity(depth:number,distance:number):number {
  const glass=Math.min(.06+.16*sm(0,6,depth)+.62*sm(6,8,depth)+.30*sm(22,70,distance),.97);
  return glass+(1-glass)*sm(6,8,depth);
}

/** Circle stays in the unoccupied band on portrait devices and in the centre in landscape.
 * Rectangles are in CSS viewport pixels; clearance uses actual circle/rectangle distance. */
export function lensCircle(w:number,h:number,rects:readonly LensObstacle[]):LensCircle|null {
  if (w<=0 || h<=0 || !Number.isFinite(w+h)) return null;
  const gap=8, x=w/2;
  let y=h/2;
  let diameter=Math.min(360,h*.73);
  if (h>=w){
    const top=Math.max(0,...rects.filter(r=>r.kind==='tide').map(r=>r.bottom))+gap;
    const bottom=Math.min(h,...rects.filter(r=>r.kind==='acts').map(r=>r.top))-gap;
    if (bottom<=top) return null;
    y=(top+bottom)/2;
    diameter=Math.min(360,w*.8,bottom-top);
  }
  diameter=Math.min(diameter, 2*Math.min(x,w-x,y,h-y));
  for (const r of rects){
    if(r.right<=r.left || r.bottom<=r.top) continue;
    const dx=Math.max(r.left-x,0,x-r.right);
    const dy=Math.max(r.top-y,0,y-r.bottom);
    diameter=Math.min(diameter,2*(Math.hypot(dx,dy)-gap));
  }
  if(diameter<220) return null;
  return {x,y,diameter};
}

export class UnderseaLook {
  private readonly el=document.createElement('section');
  private readonly label=document.createElement('span');
  private readonly note=document.createElement('span');
  private readonly pair=document.createElement('button');
  private readonly abort=new AbortController();
  private readonly obstacles:HTMLElement[];
  private readonly observer?:ResizeObserver;
  private circle:LensCircle|null=null;
  private target=false;
  private strength=0;
  private calm=false;
  private first=true;
  private visibleLogged=false;
  private layoutDirty=true;
  private delay=0;
  private viewportW=0;
  private viewportH=0;
  private pairAvailable=false;
  private lastStrength=-1;
  private lastCircleKey='';
  constructor(private readonly sea:LensScene, private readonly options:LookOptions){
    this.el.id='underseaLook';
    this.el.hidden=true;
    this.el.setAttribute('role','group');
    this.el.setAttribute('aria-label',T.look);
    this.label.className='undersea-look-caption';
    this.note.className='undersea-look-note';
    this.note.textContent=LOOK_TEXT.note;
    this.pair.type='button';
    this.pair.className='btn undersea-look-pair';
    this.pair.textContent=T.capture;
    this.pair.hidden=true;
    this.pair.addEventListener('click',()=>{if(this.target && this.pairAvailable) this.options.onPair?.();},{signal:this.abort.signal});
    const area=document.createElement('div');
    area.className='undersea-look-reading';
    area.append(this.label,this.note,this.pair);
    this.el.append(area);
    (document.getElementById('hud')??document.body).prepend(this.el);

    this.obstacles=['tide','acts','tools','miniMap','stick','helm','keys','pierHud'].flatMap(id=>{
      const node=document.getElementById(id); return node?[node]:[];
    });
    if(typeof ResizeObserver!=='undefined'){
      this.observer=new ResizeObserver(()=>{this.layoutDirty=true;});
      this.obstacles.forEach(node=>this.observer?.observe(node));
    }
    addEventListener('resize',()=>{this.layoutDirty=true;},{signal:this.abort.signal});
  }

  get isOpen():boolean{return this.target;}
  private layout():LensCircle|null {
    const rects:LensObstacle[]=this.obstacles.flatMap(node=>{
      if (node.hidden || getComputedStyle(node).visibility==='hidden' || getComputedStyle(node).display==='none') return [];
      const r=node.getBoundingClientRect();
      if(r.width<=0 || r.height<=0) return [];
      return [{left:r.left,right:r.right,top:r.top,bottom:r.bottom,
        kind:node.id==='tide'?'tide':node.id==='acts'?'acts':undefined}];
    });
    const resized=this.viewportW!==innerWidth||this.viewportH!==innerHeight;
    this.viewportW=innerWidth;this.viewportH=innerHeight;
    if(resized)this.lastCircleKey='';
    this.circle=lensCircle(innerWidth,innerHeight,rects);
    this.layoutDirty=false;
    this.delay=.25;
    if(this.circle){
      const {x,y,diameter}=this.circle;
      const key=`${x}/${y}/${diameter}`;
      if(key!==this.lastCircleKey){
        this.el.style.left=`${x}px`;
        this.el.style.top=`${y}px`;
        this.el.style.width=this.el.style.height=`${diameter}px`;
      }
    }
    return this.circle;
  }
  private apply(){
    const hidden=this.strength<=0 || !this.circle;
    if(this.el.hidden!==hidden)this.el.hidden=hidden;
    if(this.lastStrength!==this.strength)this.el.style.opacity=String(this.strength);
    const pairHidden=!this.target || !this.pairAvailable || !this.options.onPair;
    if(this.pair.hidden!==pairHidden)this.pair.hidden=pairHidden;
    const key=this.circle?`${this.circle.x}/${this.circle.y}/${this.circle.diameter}`:'none';
    // Avoid reading the canvas layout every frame once the glass has settled.
    if(this.lastStrength!==this.strength||this.lastCircleKey!==key){
      this.sea.setUnderseaLens(this.circle,this.strength);
      this.lastStrength=this.strength;
      this.lastCircleKey=key;
    }
  }
  private updateReading(state:UnderseaLookState):void {
    const text=lookLabel(state.depth,state.bottom);
    if(this.label.textContent!==text)this.label.textContent=text;
    if(!this.visibleLogged && state.depth>0 && state.depth<=8){
      this.visibleLogged=true;
      this.options.onVisible?.();
    }
  }
  open(state:UnderseaLookState):boolean{
    const why=lookReason(state);
    if(why){this.options.toast(why);return false;}
    if(this.target)return true;
    if(!this.layout()){this.options.toast(LOOK_TEXT.small);return false;}
    this.target=true;
    this.calm=state.calm;
    this.visibleLogged=false;
    this.strength=state.calm?1:Math.max(.01,this.strength);
    this.updateReading(state);
    this.apply();
    if(this.first){this.first=false;this.options.toast(LOOK_TEXT.first);}
    return true;
  }
  setPairAvailable(available:boolean):void{
    this.pairAvailable=available;
    const hidden=!this.target || !available || !this.options.onPair;
    if(this.pair.hidden!==hidden)this.pair.hidden=hidden;
  }
  update(state:UnderseaLookState,dt:number):void{
    this.calm=state.calm;
    const step=Number.isFinite(dt)?Math.max(0,Math.min(.3,dt)):0;
    if(this.target){
      if(!state.available || !state.inBoat || !state.explorer || state.blocked) this.close(undefined,true);
      else if(state.night)this.close(LOOK_TEXT.dark);
      else if(!Number.isFinite(state.speed)||state.speed>=2.2)this.close(LOOK_TEXT.fast);
      else {
        this.delay-=step;
        if(this.layoutDirty||this.delay<=0||innerWidth!==this.viewportW||innerHeight!==this.viewportH){
          if(!this.layout())this.close(LOOK_TEXT.small,true);
        }
        if(this.target)this.updateReading(state);
      }
    }
    if(this.target){
      this.strength=state.calm?1:Math.min(1,this.strength+step/.3);
    }else{
      this.strength=state.calm||!state.available||state.blocked||!state.inBoat||!state.explorer?0:Math.max(0,this.strength-step/.3);
    }
    this.apply();
  }
  close(reason?:string,immediate=false):void{
    const was=this.target;
    this.target=false;
    if(immediate||this.calm)this.strength=0;
    this.apply();
    if(was&&reason)this.options.toast(reason);
  }
  dispose():void{
    this.close(undefined,true);
    this.abort.abort();
    this.observer?.disconnect();
    this.el.remove();
  }
}
