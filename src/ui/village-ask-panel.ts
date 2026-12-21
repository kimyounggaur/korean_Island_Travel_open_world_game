import { VILLAGE_COPY } from "./texts";
import './village-ask.css';

export interface AskButton {label:string;run:()=>void;}
/** A non-modal panel: the player can depart on foot or turn the camera. */
export class AskPanel {
  private readonly el=document.createElement('aside');
  private readonly title=document.createElement('strong');
  private readonly words=document.createElement('p');
  private readonly buttons=document.createElement('div');
  private readonly resize:ResizeObserver;
  private signature='';
  private actions:readonly AskButton[]=[];
  private opener:HTMLElement|null=null;
  private escape=(e:KeyboardEvent)=>{
    if(e.key==='Escape'&&!this.el.hidden){e.preventDefault();e.stopPropagation();this.close();}
  };
  constructor(private close:()=>void){
    this.el.id='village-ask-panel';
    this.el.className='ijak-reply village-ask-panel';
    this.el.hidden=true;
    this.el.setAttribute('role','region');
    this.el.setAttribute('aria-label',VILLAGE_COPY.village_ask_panel.text01);
    this.words.setAttribute('aria-live','polite');
    this.words.setAttribute('aria-atomic','true');
    this.el.append(this.title,this.words,this.buttons);
    this.el.addEventListener('pointerdown',e=>e.stopPropagation());
    this.el.addEventListener('keydown',e=>{
      const b=e.target instanceof HTMLButtonElement?e.target:null;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.close();}
      else if(b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();if(!e.repeat)b.click();}
    });
    document.addEventListener('keydown',this.escape,true);
    document.body.append(this.el);
    this.resize=new ResizeObserver(()=>this.position());
    this.resize.observe(this.el);
    this.resize.observe(document.body);
  }
  private position():void {
    if(this.el.hidden)return;
    const box=this.el.getBoundingClientRect();
    let limit=innerHeight;
    for(const id of ['ijak-context','stick','acts','keys','soijak-context']){
      const el=document.getElementById(id);
      if(!el||el.hidden||!el.getClientRects().length)continue;
      const r=el.getBoundingClientRect();
      if(r.width&&r.height&&r.left<box.right&&r.right>box.left)limit=Math.min(limit,r.top);
    }
    this.el.style.bottom=Math.max(4,Math.min(innerHeight-box.height-4,innerHeight-limit+8))+'px';
  }
  show(name:string,words:string,actions:readonly AskButton[],focus=false):void{
    const opening=this.el.hidden;
    if(opening)this.opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    this.el.hidden=false;
    this.actions=actions;
    const signature=JSON.stringify([name,words,actions.map(a=>a.label)]);
    if(signature!==this.signature){
      this.signature=signature;
      this.title.textContent=name;
      this.words.textContent=words;
      const previous=[...this.buttons.querySelectorAll('button')].findIndex(b=>b===document.activeElement);
      this.buttons.replaceChildren(...actions.map((a,i)=>{
        const b=document.createElement('button');
        b.className='ijak-btn';b.type='button';b.textContent=a.label;
        b.addEventListener('click',()=>this.actions[i]?.run());
        return b;
      }));
      if(focus||previous>=0)(this.buttons.children[Math.min(Math.max(0,previous),actions.length-1)] as HTMLElement|undefined)?.focus({preventScroll:true});
      this.position();
    }
  }
  hide():void{
    if(this.el.hidden)return;
    const focused=this.el.contains(document.activeElement);
    this.signature='';this.actions=[];this.el.hidden=true;
    if(focused&&this.opener?.isConnected&&this.opener.getClientRects().length)this.opener.focus({preventScroll:true});
    this.opener=null;
  }
  dispose():void{this.hide();document.removeEventListener('keydown',this.escape,true);this.resize.disconnect();this.el.remove();}
}
