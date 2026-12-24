import {LOOP_ACTION_T as T} from './texts';

interface Item { id:string; kind:'stamp'|'neap'|'village'; message:string; at:number; retried:boolean }
type Group = Item[];

/** Existing notices take priority. Record notices age by wall time, even when rendering pauses. */
export class Toaster {
  private left = 0;
  private pending:Group[]=[];
  private showing:Group=[];
  private since=0;
  private gapUntil=0;
  canShow=()=>true;
  constructor(private readonly el: HTMLElement, private readonly now=()=>performance.now()/1000) {}
  get busy():boolean { return this.left>0; }
  get waiting():number { return this.pending.length; }
  showIfIdle(msg:string, sec=3.2):boolean {
    if(this.busy) return false;
    this.show(msg,sec);
    return true;
  }
  /** Optional voyage guidance never jumps in front of record notices. */
  showIfQuiet(msg:string, sec=3.2):boolean {
    this.expire(this.now());
    if (this.busy || this.waiting || !this.canShow()) return false;
    this.show(msg,sec);
    return true;
  }
  private display(msg:string,sec:number):void {
    this.el.textContent=msg;
    this.el.classList.add('on');
    this.left=sec;
  }
  show(msg:string,sec=3.2):void {
    if(this.showing.length) this.interrupt(this.now());
    this.display(msg,sec);
  }
  private pack():void {
    // A return and a notebook line are distinct from a stamp summary, even
    // under back pressure. Only compact adjacent groups of record notices.
    while(this.pending.length>6) {
      const i=this.pending.findIndex((g,i)=>i>0 && g[0].kind!=='village' && this.pending[i-1][0].kind!=='village');
      if(i<0)break;
      this.pending.splice(i-1,2,this.pending[i-1].concat(this.pending[i]));
    }
  }
  private expire(now:number):void {
    this.pending=this.pending.map(g=>g.filter(item=>now-item.at<=40)).filter(g=>g.length);
  }
  queue(message:string,id:string,kind:Item['kind']='stamp'):void {
    const at=this.now();
    this.expire(at);
    const duplicate=(x:Item)=>x.id===id && x.kind===kind;
    if(this.showing.some(duplicate) || this.pending.some(g=>g.some(duplicate))) return;
    const tail=this.pending.at(-1);
    const item={id,kind,message,at,retried:false};
    if(kind==='village'){
      // Notebook reconciliation can finish before the last decoration write.
      // A pending notebook line must still follow the return, one line each.
      const book=id==='village-return-changed'?this.pending.findIndex(g=>g[0].id==='village-book'):-1;
      this.pending.splice(book<0?this.pending.length:book,0,[item]);
    } else if(tail && tail[0].kind!=='village' && at-tail[0].at<.6 && !tail[0].retried) tail.push(item);
    else this.pending.push([item]);
    this.pack();
  }
  private interrupt(now:number):void {
    if(now-this.since<1.5) {
      const retry=this.showing.filter(i=>!i.retried && now-i.at<=40);
      if(retry.length) this.pending.unshift(retry.map(i=>({...i,retried:true})));
      this.pack();
    }
    this.clear();
  }
  clear():void {
    if(this.busy) this.gapUntil=this.now()+.4;
    this.showing=[];
    this.left=0;
    this.el.classList.remove('on');
  }
  resetQueue():void {
    this.pending=[];
    if(this.showing.length) this.clear();
  }
  tick(dt:number):void {
    if(!this.busy && !this.pending.length) return;
    const now=this.now();
    if(this.busy) {
      if(this.showing.length && !this.canShow()) this.interrupt(now);
      else if(this.showing.length ? now-this.since>=this.left : this.left<=dt) this.clear();
      else if(!this.showing.length) this.left-=dt;
    }
    if(!this.pending.length || this.busy || now<this.gapUntil) return;
    this.expire(now);
    const g=this.pending[0];
    if(!g || now<g[0].at+.6 || !this.canShow()) return;
    this.showing=this.pending.shift()!;
    this.since=now;
    const stamps=g.filter(i=>i.kind==='stamp');
    const neap=g.find(i=>i.kind==='neap');
    const text=g[0].kind==='village'?g[0].message:[stamps.length>1?T.stamps(stamps.length):stamps[0]?.message,neap?.message].filter(Boolean).join(' · ');
    this.display(text,g.length===1?3.2:4);
  }
}
