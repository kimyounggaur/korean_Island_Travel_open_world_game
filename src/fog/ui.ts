import type { FogSignal } from './route';
import './fog.css';
import {FOG_T} from '../ui/texts';

export const FOG_NOTICE = FOG_T.notice;
export function directionName(angle: number): string {
  const dir = Math.round(angle / (Math.PI / 4));
  return FOG_T.directions[((dir % 8) + 8) % 8];
}
/** Read-only directional cues: visible without sound, never consume a tap. */
export class FogHud {
  private status = '';
  private labels = '';
  private readonly signalNodes = new Map<string,{root:HTMLDivElement; wave:HTMLSpanElement; title:HTMLSpanElement}>();
  constructor(private readonly root:HTMLElement,private readonly state:HTMLElement,private readonly signals:HTMLElement){}
  update(show:boolean,status:string,list:readonly FogSignal[]):void {
    this.root.hidden=!show;
    if(status!==this.status){this.state.textContent=status;this.status=status;}
    const ids=new Set<string>(list.map(s=>s.id));
    for(const [id,el] of this.signalNodes) if(!ids.has(id)){el.root.remove();this.signalNodes.delete(id);}
    for(const signal of list){
      let el=this.signalNodes.get(signal.id);
      if(!el){
        const root=document.createElement('div');root.className='fog-signal';
        const wave=document.createElement('span');wave.className='fog-wave';wave.setAttribute('aria-hidden','true');wave.textContent='⌁';
        const title=document.createElement('span');title.className='fog-signal-name';
        root.append(wave,title);this.signals.append(root);el={root,wave,title};this.signalNodes.set(signal.id,el);
      }
      const angle=signal.relative;
      el.root.style.setProperty('--sx',Math.sin(angle).toFixed(3));el.root.style.setProperty('--sy',(-Math.cos(angle)).toFixed(3));
      el.wave.style.transform=`rotate(${angle}rad)`;el.wave.style.opacity=String(.38+.62*signal.strength);
      const label=signal.name+' · '+directionName(angle);
      if(el.title.textContent!==label)el.title.textContent=label;
    }
    const labels=list.map(s=>s.name+' '+directionName(s.relative)).join(', ');
    if(labels!==this.labels){this.signals.setAttribute('aria-label',labels||FOG_T.noSignal);this.labels=labels;}
  }
}

/** Optional game cues. No sound is needed to use the visual route signals. */
export class FogAudio {
  private clip: HTMLAudioElement|null=null;
  private last=-Infinity;
  private epoch=0;
  private objectUrl:string|null=null;
  update(allowed:boolean,signals:readonly FogSignal[],t:number):void {
    if(!allowed||!signals.length){this.stop();return;}
    if(t-this.last<9)return;
    this.last=t;
    const signal=signals.reduce((a,b)=>a.strength>=b.strength?a:b);
    try {
      this.stop();
      const url=import.meta.env.BASE_URL+'audio/fog/'+signal.id+'.mp3';
      const volume=.12+.2*signal.strength;
      if(import.meta.env.MODE==='offline'){
        const epoch=this.epoch;
        void fetch(url).then(r=>{if(!r.ok)throw Error('Missing cue');return r.blob();}).then(blob=>{
          if(epoch!==this.epoch)return;
          this.objectUrl=URL.createObjectURL(blob);
          this.play(this.objectUrl,volume);
        }).catch(()=>undefined);
      }else this.play(url,volume);
    }catch{/* the visual cue is always available */}
  }
  private play(url:string,volume:number):void{
    this.clip=new Audio(url);this.clip.volume=volume;
    void this.clip.play().catch(()=>undefined);
  }
  stop():void {
    this.epoch++;this.clip?.pause();this.clip=null;
    if(this.objectUrl){URL.revokeObjectURL(this.objectUrl);this.objectUrl=null;}
  }
}
