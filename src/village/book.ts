import { VILLAGE_COPY, UNDERSEA_PAIR_T as UT } from "../ui/texts";
import type { IjakLayout } from '../ijak/layout';
import type { Placements } from '../ijak/residents';
import type { Journal, Pair } from '../journal/journal';
import { bookIds, type BookId, type VillageMemory, type VillageAction, type NoteId } from '../journal/record-box';
import type { PlaySession } from '../play/session';
import { esc } from '../ui/html';
import type { LookTarget } from './look';
import './book.css';

const kinds=['heard','seen','sure'] as const;
type Kind=typeof kinds[number];
export type BookFlags={
  board?:boolean;tides?:boolean;asks?:boolean;look?:boolean;tunes?:boolean;book?:boolean;
  residentComparison?:boolean;musicAvailable?:boolean;doyun?:boolean;haneul?:boolean;undersea?:boolean;
};
export const BOOK_ITEMS:Record<BookId,{title:string;finish:string}>={
  b01:{title:'풀등',finish:VILLAGE_COPY.book.text01},
  b02:{title:VILLAGE_COPY.book.text02,finish:VILLAGE_COPY.book.text03},
  b03:{title:VILLAGE_COPY.book.text04,finish:VILLAGE_COPY.book.text05},
  b04:{title:VILLAGE_COPY.book.text06,finish:VILLAGE_COPY.book.text07},
  b05:{title:VILLAGE_COPY.book.text08,finish:VILLAGE_COPY.book.text09},
  b06:{title:VILLAGE_COPY.book.text10,finish:VILLAGE_COPY.book.text11},
  b07:{title:VILLAGE_COPY.book.text12,finish:VILLAGE_COPY.book.text13},
  b08:{title:VILLAGE_COPY.book.text14,finish:VILLAGE_COPY.book.text15},
  b09:{title:UT.bookTitle,finish:UT.bookFinish},
};
const labels={heard:VILLAGE_COPY.book.text16,seen:VILLAGE_COPY.book.text17,sure:VILLAGE_COPY.book.text18};
const short={heard:VILLAGE_COPY.book.text19,seen:VILLAGE_COPY.book.text20,sure:VILLAGE_COPY.book.text21};
const empty={heard:VILLAGE_COPY.book.text22,seen:VILLAGE_COPY.book.text23,sure:VILLAGE_COPY.book.text24};
const residents=['haneul','doyun','chorong','sol'] as const;
const residentLabel:Record<string,string>={haneul:VILLAGE_COPY.book.text25,doyun:VILLAGE_COPY.book.text26,chorong:VILLAGE_COPY.book.text27,sol:VILLAGE_COPY.book.text28,yeonok:VILLAGE_COPY.book.text29};
const islands:Record<string,string>={daeijak:VILLAGE_COPY.book.text30,soijak:VILLAGE_COPY.book.text31,seungbong:VILLAGE_COPY.book.text32};
const spots:Record<string,string>={'buoy-keunpulan':VILLAGE_COPY.book.text33,'soijak-lookout':VILLAGE_COPY.book.text34,'seungbong-beach':VILLAGE_COPY.book.text35};
const lookLabel:Record<string,string>={k01:VILLAGE_COPY.book.text36,k02:VILLAGE_COPY.book.text37,k03:VILLAGE_COPY.book.text38,k04:VILLAGE_COPY.book.text39,k05:VILLAGE_COPY.book.text40,k06:VILLAGE_COPY.book.text41,k07:VILLAGE_COPY.book.text42,k08:VILLAGE_COPY.book.text43,k09:VILLAGE_COPY.book.text44,k10:VILLAGE_COPY.book.text45,k11:VILLAGE_COPY.book.text46,k12:VILLAGE_COPY.book.text47};

export function bookSlots(id:BookId,f:BookFlags,targets?:readonly LookTarget[]):Kind[] {
  if(!f.book)return [];
  const has=(...ids:string[])=>!!f.look&&(targets===undefined||targets.some(t=>ids.includes(t.id)));
  const board=!!f.board,tides=!!f.tides,asks=!!f.asks,tunes=!!f.tunes;
  const music=f.musicAvailable!==false,doyun=asks&&f.doyun!==false,haneul=asks&&f.haneul!==false;
  // Match the availability of the underlying sources. Notes 3 and 10
  // require requests, and note 4 requires tide-dependent residents.
  const choices:Record<BookId,boolean[]>={
    b01:[board||tides,true,true],
    b02:[haneul||(board&&doyun),has('k01','k11'),true],
    b03:[tides,has('k01','k02','k07'),has('k01','k11')],
    b04:[(board&&doyun)||tides,doyun,doyun],
    b05:[(board&&music)||tides,music,has('k03')],
    b06:[board,true,true],
    b07:[board&&tides,tides,tides&&f.residentComparison!==false],
    b08:[tunes,tunes,tunes],
    b09:[!!f.undersea&&tides,!!f.undersea,!!f.undersea],
  };
  return kinds.filter((_,i)=>choices[id][i]);
}
export interface EvidenceInput {
  memory:VillageMemory;
  pair:(vp:string)=>Pair;
  stamp:(id:string)=>boolean;
  quiz:boolean;
}
type EvidenceAction=Extract<VillageAction,{type:'addEvidence'}>;
const pValid=(p:Pair,id:string,side:'low'|'high')=>p[side]?.vp===id&&p[side]?.slot===side;
const pairValid=(p:Pair,id:string)=>pValid(p,id,'low')&&pValid(p,id,'high')&&p.low?.id!==p.high?.id;
/** Only actual evidence: no generic album pictures, destination pins or
 * predicted resident positions. New observations are monotonic. */
export function deriveBookEvidence(d:EvidenceInput,flags:BookFlags,targets?:readonly LookTarget[]):EvidenceAction[]{
  const results:EvidenceAction[]=[];
  const m=d.memory;
  function add(id:BookId,kind:Kind,source?:string|false){
    if(!source||m.book[id]?.[kind]||!bookSlots(id,flags,targets).includes(kind))return;
    results.push({type:'addEvidence',id,kind,source});
  }
  const note=(...ids:NoteId[])=>{const id=ids.find(id=>m.read.includes(id));return id?'note:'+id:undefined;};
  const heard=(...ids:string[])=>{const id=ids.find(id=>m.heard.includes(id));return id?'line:'+id:undefined;};
  const anyLook=(...ids:string[])=>Object.keys(m.looked).sort().find(key=>ids.includes(key.split(':')[0])&&m.looked[key]?.any);
  const seen=(...ids:string[])=>{const key=anyLook(...ids);return key?'look:'+key:undefined;};
  const compare=Object.keys(m.looked).sort().find(k=>(k==='k01'||k.startsWith('k11:')||k==='k11')&&m.looked[k]?.low&&m.looked[k]?.high);
  const barSites=['buoy-keunpulan','soijak-lookout'];
  const barPhoto=barSites.find(id=>pValid(d.pair(id),id,'low')||pValid(d.pair(id),id,'high'));
  const barPair=barSites.find(id=>pairValid(d.pair(id),id));
  add('b01','heard',note(1,6,9)??heard('haneul-low','haneul-ebb','haneul-flood','haneul-high') );
  add('b01','seen',d.stamp('bar-found')?'stamp:bar-found':barPhoto?'photo:'+barPhoto:undefined);
  add('b01','sure',barPair&&'pair:'+barPair);
  add('b02','heard',note(10)??(m.asks.haneul&&'ask:haneul'));
  add('b02','seen',seen('k01','k11'));
  add('b02','sure',d.quiz&&'quiz');
  add('b03','heard',heard('doyun-ebb','doyun-low'));
  add('b03','seen',seen('k01','k02','k07'));
  add('b03','sure',compare&&'compare:'+compare);
  add('b04','heard',note(3)??heard('doyun-extra') );
  add('b04','seen',m.lamp.observed&&'lamp:seen');
  add('b04','sure',m.lamp.method&&'lamp:'+m.lamp.method);
  add('b05','heard',note(7)??heard('chorong-ebb','chorong-low','chorong-flood','chorong-high','chorong-extra'));
  // The hint reaches beyond the music zone. Only an actual entry in tick
  // qualifies, including on a walk made before the player has read note 7.
  add('b05','sure',seen('k03'));
  const beach='seungbong-beach',beachPair=d.pair(beach);
  add('b06','heard',note(5,8));
  add('b06','seen',d.stamp('road-found')?'stamp:road-found':pValid(beachPair,beach,'low')||pValid(beachPair,beach,'high')?'photo:'+beach:undefined);
  add('b06','sure',pairValid(beachPair,beach)&&'pair:'+beach);
  add('b07','heard',note(4));
  add('b07','seen',residents.find(r=>m.residents.includes(r))&&'resident:'+residents.find(r=>m.residents.includes(r)));
  add('b07','sure',residents.every(r=>m.residents.includes(r))&&'residents:all');
  add('b08','heard',m.tunes.heard[0]&&'tune:'+m.tunes.heard[0]);
  add('b08','seen',m.tunes.learned[0]&&'learn:'+m.tunes.learned[0]);
  add('b08','sure',m.tunes.carried[0]&&'carry:'+m.tunes.carried[0]);
  add('b09','heard',heard('haneul-high'));
  add('b09','sure',d.stamp('undersea-pair')&&'undersea:pair');
  return results;
}
function evidenceText(source:string){
  const [head,...tail]=source.split(':'),id=tail.join(':');
  switch(head){
    case 'undersea':return id==='look'?UT.bookLook:UT.bookPair;
    case 'note':return VILLAGE_COPY.book.text48+id+VILLAGE_COPY.book.text49;
    case 'line':return (residentLabel[id.split('-')[0]]??VILLAGE_COPY.book.text50)+VILLAGE_COPY.book.text51;
    case 'ask':return (residentLabel[id]??VILLAGE_COPY.book.text50)+VILLAGE_COPY.book.text52;
    case 'photo':return (spots[id]??VILLAGE_COPY.book.text53)+VILLAGE_COPY.book.text54;
    case 'pair':return (spots[id]??VILLAGE_COPY.book.text53)+VILLAGE_COPY.book.text55;
    case 'stamp':return id==='bar-found'?VILLAGE_COPY.book.text56:VILLAGE_COPY.book.text57;
    case 'look':return (lookLabel[id.split(':')[0]]??VILLAGE_COPY.book.text58)+VILLAGE_COPY.book.text59;
    case 'compare':return (lookLabel[id.split(':')[0]]??VILLAGE_COPY.book.text60)+VILLAGE_COPY.book.text61;
    case 'quiz':return VILLAGE_COPY.book.text62;
    case 'lamp':return id==='interval'?VILLAGE_COPY.book.text63:id==='color'?VILLAGE_COPY.book.text64:VILLAGE_COPY.book.text65;
    case 'music':return VILLAGE_COPY.book.text66;
    case 'resident':return (residentLabel[id]??VILLAGE_COPY.book.text50)+VILLAGE_COPY.book.text67;
    case 'residents':return VILLAGE_COPY.book.text68;
    case 'tune':return (islands[id]??VILLAGE_COPY.book.text69)+VILLAGE_COPY.book.text70;
    case 'learn':return (islands[id]??VILLAGE_COPY.book.text69)+VILLAGE_COPY.book.text71;
    case 'carry':{const [a,b]=id.split('>');return (islands[a]??VILLAGE_COPY.book.text72)+VILLAGE_COPY.book.text73+(islands[b]??VILLAGE_COPY.book.text69)+VILLAGE_COPY.book.text74;}
    default:return VILLAGE_COPY.book.text75;
  }
}
export function bookEntries(memory:VillageMemory,flags:BookFlags,targets?:readonly LookTarget[]){
  return bookIds.flatMap(id=>{
    const slots=bookSlots(id,flags,targets),entry=memory.book[id];
    return entry&&slots.some(k=>!!entry[k])?[{id,title:BOOK_ITEMS[id].title,entry,slots,complete:slots.every(k=>!!entry[k])}]:[];
  });
}
export function bookHtml(memory:VillageMemory,flags:BookFlags,targets?:readonly LookTarget[]):string {
  if(!flags.book)return '';
  const entries=bookEntries(memory,flags,targets);
  return VILLAGE_COPY.book.text76+
    (entries.length?entries.map(({id,title,entry,slots,complete})=>
      '<article class="book-fact" data-book-id="'+id+'" data-record-id="village-book-'+id+'" tabindex="-1"><h3>'+esc(title)+'</h3>'+
      '<div class="book-slots">'+slots.map(k=>{
        const source=entry[k];
        return '<div class="book-slot"><b>'+labels[k]+'</b><span class="book-state">'+(source?short[k]:VILLAGE_COPY.book.text77)+'</span><p>'+esc(source?evidenceText(source):empty[k])+'</p></div>';
      }).join('')+'</div>'+(complete?VILLAGE_COPY.book.text78+esc(BOOK_ITEMS[id].finish)+'</p>':'')+'</article>'
    ).join(''):VILLAGE_COPY.book.text79)+'</section>';
}
export interface BookOptions {
  journal:Journal;flags:BookFlags;layout:IjakLayout|null;targets?:readonly LookTarget[];
  notify:()=>void;
}
const residentActivity={haneul:'binoculars',doyun:'rope',chorong:'point',sol:'crouch'} as const;
export class BookController {
  private dirty=true;
  private writing=false;
  private initial=true;
  private generation:number;
  private memory:VillageMemory;
  private pendingNotice=false;
  private last: {x:number;z:number}|null=null;
  private timers=new Map<string,number>();
  private pending=new Set<string>();
  private life=0;
  private readonly unsub:()=>void;
  constructor(private readonly d:BookOptions){
    this.memory=d.journal.villageMemory;
    this.generation=this.memory.generation;
    this.unsub=d.journal.onChange(()=>{
      this.dirty=true;this.memory=d.journal.villageMemory;const g=this.memory.generation;
      if(g!==this.generation){this.generation=g;this.life++;this.pending.clear();this.initial=true;this.pendingNotice=false;this.pause();}
    });
  }
  pause(){this.timers.clear();this.last=null;}
  recordUnderseaLook():void {
    if(!this.d.flags.book||this.memory.book.b09?.seen)return;
    this.save({type:'addEvidence',id:'b09',kind:'seen',source:'undersea:look'},'undersea:look');
  }
  private save(action:VillageAction,key:string){
    if(this.pending.has(key))return;
    this.pending.add(key);
    const life=this.life;
    void this.d.journal.updateVillage(action).then(r=>{
      if(life!==this.life)return;
      this.pending.delete(key);
      if(r.changed&&r.ok&&action.type==='addEvidence')this.pendingNotice=true;
    },()=>{if(life===this.life)this.pending.delete(key);});
  }
  tick(p:PlaySession,dt:number,blocked:boolean,placed?:Placements){
    if(!this.d.flags.book)return;
    if(blocked||p.uiLock||p.warnOn||p.missedOpen){this.pause();return;}
    const j=this.d.journal,m=this.memory;
    if(this.dirty&&!this.writing){
      this.dirty=false;
      const items=deriveBookEvidence({memory:m,pair:id=>j.pair(id),stamp:id=>j.stamps.has(id),quiz:!!j.quiz},this.d.flags,this.d.targets);
      if(items.length){
        this.writing=true;
        const life=this.life,silent=this.initial;
        // Capture the generation, so a delayed sequence cannot repopulate
        // deleted evidence. Explicitly compare before every awaited write.
        void(async()=>{
          let changed=false;
          for(const a of items){
            if(life!==this.life||j.villageMemory.generation!==m.generation)break;
            const r=await j.updateVillage(a,m);if(r.ok&&r.changed)changed=true;
          }
          if(life===this.life&&changed&&!silent)this.pendingNotice=true;
        })().finally(()=>{this.writing=false;});
      }
      this.initial=false;
    }
    // A music visit and derived notebook entries may finish on different
    // frames. Let the writes and their resulting evidence settle together.
    if(this.pendingNotice&&!this.writing&&!this.pending.size){
      this.pendingNotice=false;j.noteNotebookEvidence();this.d.notify();
    }
    const at=p.at,support=p.walkSupport;
    const previous=this.last;this.last={x:at.x,z:at.z};
    if(p.mode!=='walk'||support.kind!=='ground'||p.lv>support.y||dt<=0||dt>.25||!Number.isFinite(dt)||
      previous&&Math.hypot(previous.x-at.x,previous.z-at.z)>6*dt+.12){this.timers.clear();return;}
    const music=this.d.layout?.zones.music;
    if(music&&this.d.flags.musicAvailable!==false&&!m.book.b05?.seen&&Math.hypot(music.x-at.x,music.z-at.z)<=music.radius)
      this.save({type:'addEvidence',id:'b05',kind:'seen',source:'music'},'music');
    if(!this.d.flags.tides){this.timers.clear();return;}
    for(const id of residents){
      const pose=placed?.[id];
      const ok=!m.residents.includes(id)&&pose?.visible&&pose.activity===residentActivity[id]&&
        Math.hypot(pose.x-at.x,pose.z-at.z)<=20&&
        (id==='haneul'?pose.station==='haneul'||pose.station==='haneulFallback':pose.station===id);
      const time=ok?(this.timers.get(id)??0)+dt:0;
      this.timers.set(id,time);
      if(time>=1-1e-9)this.save({type:'observeResident',id},'resident:'+id);
    }
  }
  dispose(){this.life++;this.pending.clear();this.pause();this.unsub();}
}
