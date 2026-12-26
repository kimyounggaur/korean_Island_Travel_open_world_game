import {FOG_T} from './texts';
import { VILLAGE_COPY } from "./texts";
import {noteTarget,type NoteId,type VillageMemory,type RouteProfile} from '../journal/record-box';
import { noteAuthor, noteState, noteText, type BoardId } from '../village/notes';
import { REST_T, VILLAGE_T as T } from './texts';
import './board.css';

interface PanelActions {
  route?:RouteProfile;
  fogNote?: () => boolean;
  read: (n: NoteId) => Promise<boolean>;
  map: (n: NoteId) => void;
  card: (n: NoteId) => void;
  neap: () => boolean;
  syncLocks: () => void;
}
function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
}

export interface BoardSnapshot {
  order: NoteId[];
  expanded: NoteId[];
  overflow: boolean;
  scroll: number;
  focus?: NoteId;
}
export class BoardPanel {
  private readonly dialog = node('dialog');
  private readonly title = node('h2');
  private readonly list = node('div', '', 'vb-list');
  private readonly fogNote = node('p',FOG_T.board,'vb-message');
  private readonly past = node('div','','vb-list vb-past');
  private readonly more = node('button',VILLAGE_COPY.board_panel.text01);
  private rows = new Map<NoteId,{badge:HTMLElement;map:HTMLButtonElement;card:HTMLButtonElement;paper:HTMLElement;toggle:HTMLButtonElement;detail:HTMLElement;fill:()=>void;state:'unread'|'read'|'visited'}>();

  constructor(private readonly actions: PanelActions) {
    const { dialog, title } = this;
    dialog.id = 'villageBoard';
    title.id = 'villageBoardTitle';
    dialog.setAttribute('aria-labelledby',title.id);
    const close = node('button',T.close);
    close.id = 'villageBoardClose';
    close.addEventListener('click', () => this.close());
    const header = node('header');
    header.append(title, close);
    this.more.className='vb-more';
    this.more.setAttribute('aria-controls','vb-past');
    this.past.id='vb-past';this.past.hidden=true;
    this.more.addEventListener('click',()=>{
      this.past.hidden=!this.past.hidden;
      this.refreshMore();
    });
    dialog.append(header,this.fogNote,this.list,this.more,this.past,node('footer',T.boardNote));
    dialog.addEventListener('cancel', ev => { ev.preventDefault(); this.close(); });
    dialog.addEventListener('keydown', ev => {
      ev.stopPropagation();
      if (ev.key === 'Escape') { ev.preventDefault(); this.close(); }
    });
    dialog.addEventListener('click', ev => {
      if (ev.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) this.close();
    });
    document.body.append(dialog);
  }
  get isOpen(): boolean { return this.dialog.open; }
  snapshot(focus?:NoteId):BoardSnapshot {
    return {order:[...this.rows.keys()],expanded:[...this.rows].filter(([,r])=>!r.detail.hidden).map(([n])=>n),
      overflow:!this.past.hidden,scroll:this.dialog.scrollTop,focus};
  }
  open(id: BoardId, notes: NoteId[], memory: VillageMemory,restore?:BoardSnapshot): void {
    if (this.isOpen || !notes.length) return;
    this.title.textContent = T.titles[id];
    this.fogNote.hidden = id!=='daeijak' || !this.actions.fogNote?.();
    const ordered=[...notes].sort((a,b)=>Number(noteState(a,memory,this.actions.route)!=='unread')-
      Number(noteState(b,memory,this.actions.route)!=='unread')||a-b);
    const order=restore? [...restore.order.filter(n=>notes.includes(n)),...ordered.filter(n=>!restore.order.includes(n))]:ordered;
    for(const n of order)this.addNote(n);
    if(restore){
      this.past.hidden=!restore.overflow;
      for(const n of restore.expanded){
        const row=this.rows.get(n);if(!row)continue;
        row.fill();row.detail.hidden=false;row.toggle.setAttribute('aria-expanded','true');
      }
    }
    this.refreshMore();
    this.refresh(memory);
    this.dialog.showModal();
    if(restore?.focus) this.rows.get(restore.focus)?.toggle.focus({preventScroll:true});
    this.dialog.scrollTop = restore?.scroll??0;
    this.actions.syncLocks();
  }
  private addNote(n: NoteId): void {
    const paper = node('article');
    const badge = node('span','','vb-state');
    const toggle = node('button','','vb-toggle');
    toggle.dataset.note = String(n);
    toggle.append(node('span',T.noteLabel(n)),node('strong',noteAuthor(n)),badge);
    const detail = node('div','','vb-body');
    detail.id = 'vb-detail-'+n;
    detail.hidden = true;
    toggle.setAttribute('aria-controls',detail.id);
    toggle.setAttribute('aria-expanded','false');
    const map = node('button',T.onMap,'vb-map'), card = node('button',T.onCard,'vb-card');
    map.addEventListener('click', () => this.actions.map(n));
    card.addEventListener('click', () => this.actions.card(n));
    const status = node('p','','vb-message');
    status.setAttribute('role','status');
    const links = node('div','','vb-links');
    if(noteTarget(n,this.actions.route))links.append(map,card);
    const neap = node('p','','vb-neap');
    let saving = false;
    const fill=()=>{
      neap.textContent = n === 4 && this.actions.neap() ? REST_T.neap : '';
      detail.replaceChildren(node('p',noteText(n,this.actions.route)),neap,status,links);
    };
    toggle.addEventListener('click', async () => {
      detail.hidden = !detail.hidden;
      toggle.setAttribute('aria-expanded',String(!detail.hidden));
      if (detail.hidden) return;
      fill();
      if (this.rows.get(n)?.state !== 'unread' || saving) return;
      saving = true;
      status.textContent = T.saving;
      const ok = await this.actions.read(n);
      saving = false;
      status.textContent = ok ? '' : T.failed;
    });
    this.rows.set(n,{badge,map,card,paper,toggle,detail,fill,state:'unread'});
    paper.append(toggle,detail);
    (this.list.children.length<4?this.list:this.past).append(paper);
  }
  private refreshMore():void {
    const count=this.past.children.length;
    this.more.hidden=!count;
    this.more.setAttribute('aria-expanded',String(!this.past.hidden));
    this.more.textContent=this.past.hidden?(VILLAGE_COPY.board_panel.text02 + String(count) + VILLAGE_COPY.board_panel.text03):VILLAGE_COPY.board_panel.text04;
  }
  refresh(memory: VillageMemory,notes?:NoteId[]): void {
    if(this.isOpen&&notes){
      for(const [n,row] of this.rows)if(!notes.includes(n)){row.paper.remove();this.rows.delete(n);}
      for(const n of notes)if(!this.rows.has(n))this.addNote(n);
      this.refreshMore();
    }
    for (const [n,row] of this.rows) {
      const state = row.state = noteState(n,memory,this.actions.route);
      row.badge.textContent = T[state];
      row.badge.dataset.state = state;
      row.map.disabled = row.card.disabled = state === 'unread';
    }
  }
  close(): void {
    if (!this.isOpen) return;
    this.dialog.close();
    this.rows.clear();
    this.list.replaceChildren();
    this.past.replaceChildren();this.past.hidden=true;this.refreshMore();
    this.actions.syncLocks();
  }
  dispose(): void {
    this.close();
    this.dialog.remove();
  }
}
