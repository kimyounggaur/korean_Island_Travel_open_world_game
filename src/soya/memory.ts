import { SOYA_T_TEXT } from '../ui/texts';
/** DB 트랜잭션 완료 전에는 영속 저장으로 표시하지 않는다. */
import type { JournalStore } from '../journal/store';
import {
  applySoya,defaultSoya,type SoyaMemory,type SoyaMutation,type SoyaWriteResult,type SoyaSampleInput,
  type SoyaRef,type SoyaSettings,
} from './book';

export class SoyaBook {
  private current=SoyaMemoryDefault();
  private canWrite=true;
  private temporary=false;
  private unsaved=false;
  private life=0;
  private clearing=false;
  private chain:Promise<unknown>=Promise.resolve();
  private channel:BroadcastChannel|null=null;
  private legacyChannel:BroadcastChannel|null=null;
  private listeners=new Set<()=>void>();
  private refreshOnFocus=()=>{void this.refresh();};
  constructor(private readonly store:JournalStore,private readonly notice:(msg:string)=>void=()=>{}){}
  get memory():SoyaMemory{return structuredClone(this.current);}
  get season():SoyaMemory['season']{return this.current.season;}
  get pageCount():number{return this.current.pages.length;}
  get paper():boolean{return this.current.paper;}
  get writable():boolean{return this.canWrite&&!this.clearing;}
  get persistent():boolean{return this.store.kind==='idb'&&!this.temporary;}
  onChange(f:()=>void):()=>void{
    this.listeners.add(f);return()=>this.listeners.delete(f);
  }
  private emit():void{for(const f of this.listeners)f();}
  async init():Promise<void> {
    try{const d=await this.store.loadSoya();this.current=d.memory;this.canWrite=d.writable;}
    catch{this.temporary=true;this.notice(SOYA_T_TEXT.memory_001);}
    if(this.store.kind==='idb'&&typeof window!=='undefined'){
      if(typeof BroadcastChannel!=='undefined'&&!this.channel)try {
        this.channel=new BroadcastChannel('iiv-journal:soya');
        this.channel.onmessage=()=>{void this.refresh();};
        this.legacyChannel=new BroadcastChannel('iiv-journal:ijak');
        this.legacyChannel.onmessage=e=>{if(e.data==='changed')void this.refresh();};
      }catch{/* 브라우저 전환 시 재확인으로 대체 */}
      window.addEventListener('focus',this.refreshOnFocus);
    }
    this.emit();
  }
  dispose():void {
    this.life++;
    this.channel?.close();this.channel=null;this.legacyChannel?.close();this.legacyChannel=null;
    if(typeof window!=='undefined')window.removeEventListener('focus',this.refreshOnFocus);
    this.listeners.clear();
  }
  private announce():void{
    try{this.channel?.postMessage({key:this.current.key,generation:this.current.generation,epoch:this.current.epoch,version:this.current.version});}catch{/* 저장은 이미 완료됨 */}
  }
  async refresh():Promise<void> {
    if(this.clearing||this.temporary)return;
    const life=this.life;await this.chain;
    if(life!==this.life||this.clearing||this.temporary)return;
    try{
      const d=await this.store.loadSoya();
      if(life!==this.life||this.clearing||this.temporary)return;
      const old=this.current,n=d.memory;
      if(n.generation<old.generation||n.generation===old.generation&&(n.epoch<old.epoch||n.epoch===old.epoch&&n.version<old.version))return;
      if(n.generation!==old.generation||n.epoch!==old.epoch)this.life++;
      this.current=n;this.canWrite=d.writable;this.emit();
    }catch{/* 쓰기 시 세대 확인 */}
  }
  /** 공통 항해록의 전체 지우기와 같은 세대를 사용한다. */
  beginClear():void{
    this.life++;this.clearing=true;this.emit();
  }
  finishClear(generation:number,success:boolean):void{
    this.current=defaultSoya(generation);this.canWrite=true;this.temporary=!success;this.unsaved=false;this.clearing=false;this.emit();
    if(success)this.announce();
  }
  restore(memory:SoyaMemory,writable:boolean):void{
    this.life++;this.current=structuredClone(memory);this.canWrite=writable;this.temporary=false;this.unsaved=false;this.clearing=false;this.emit();
  }
  mutate(change:SoyaMutation,expected=this.memory):Promise<SoyaWriteResult> {
    const life=this.life,baseline=structuredClone(expected),action=structuredClone(change);
    const rejected=():SoyaWriteResult=>({status:'conflict',memory:this.memory,persisted:false,changed:false});
    const task=this.chain.then(async():Promise<SoyaWriteResult>=>{
      if(life!==this.life||this.clearing)return rejected();
      if(!this.canWrite)return {status:'readonly',memory:this.memory,persisted:false,changed:false};
      if(!this.temporary){
        try{
          // DB 모드는 다른 탭이 바꾼 최신 상태를 CAS가 확인한다.
          const result=await this.store.saveSoya(baseline,action);
          if(life!==this.life||this.clearing)return rejected();
          if(result.memory.generation!==this.current.generation||result.memory.epoch!==this.current.epoch)this.life++;
          this.current=result.memory;this.canWrite=result.writable;this.emit();
          if(result.changed)this.announce();
          return {...result,persisted:this.persistent&&['added','duplicate','updated'].includes(result.status)};
        }catch{
          if(life!==this.life||this.clearing)return rejected();
          this.temporary=true;this.notice(SOYA_T_TEXT.memory_001);
        }
      }
      const result=applySoya(this.current,baseline,action);
      this.current=result.memory;if(result.changed){this.unsaved=true;this.emit();}
      return {...result,persisted:false};
    });
    this.chain=task.catch(()=>{});return task;
  }
  /** No persistent transition while an unsaved fallback or clear is in flight. */
  async flush():Promise<boolean>{await this.chain;return !this.clearing&&!this.unsaved;}
  save(input:SoyaSampleInput,expected=this.memory):Promise<SoyaWriteResult>{return this.mutate({kind:'save',input},expected);}
  replace(input:SoyaSampleInput,replace:SoyaRef,expected=this.memory):Promise<SoyaWriteResult>{return this.mutate({kind:'save',input,replace},expected);}
  setBoard(ref:SoyaRef|null,expected=this.memory):Promise<SoyaWriteResult>{return this.mutate({kind:'board',ref},expected);}
  setPair(a:SoyaRef,b:SoyaRef,expected=this.memory):Promise<SoyaWriteResult>{return this.mutate({kind:'pair',a,b},expected);}
  deleteSample(ref:SoyaRef,expected=this.memory):Promise<SoyaWriteResult>{return this.mutate({kind:'delete',ref},expected);}
  reset(expected=this.memory):Promise<SoyaWriteResult>{return this.mutate({kind:'reset'},expected);}
  updateSettings(patch:SoyaSettings,expected=this.memory):Promise<SoyaWriteResult>{return this.mutate({kind:'settings',patch},expected);}
}
function SoyaMemoryDefault():SoyaMemory{return defaultSoya();}
