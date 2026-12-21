import type { NoteId, VillageMemory } from '../journal/record-box';
import { noteAuthor, noteState, noteText, type BoardId } from '../village/notes';
import { REST_T, VILLAGE_T as T } from './texts';
import './board.css';

interface PanelActions {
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

export class BoardPanel {
  private readonly dialog = node('dialog');
  private readonly title = node('h2');
  private readonly list = node('div', '', 'vb-list');
  private rows = new Map<NoteId,{ badge:HTMLElement; map:HTMLButtonElement; card:HTMLButtonElement }>();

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
    dialog.append(header,this.list,node('footer',T.boardNote));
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
  open(id: BoardId, notes: NoteId[], memory: VillageMemory): void {
    if (this.isOpen || !notes.length) return;
    this.title.textContent = T.titles[id];
    for (const n of notes) this.addNote(n);
    this.refresh(memory);
    this.dialog.showModal();
    this.dialog.scrollTop = 0;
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
    links.append(map,card);
    const neap = node('p','','vb-neap');
    let saving = false;
    toggle.addEventListener('click', async () => {
      detail.hidden = !detail.hidden;
      toggle.setAttribute('aria-expanded',String(!detail.hidden));
      if (detail.hidden) return;
      neap.textContent = n === 4 && this.actions.neap() ? REST_T.neap : '';
      detail.replaceChildren(node('p',noteText(n)),neap,status,links);
      if (!map.disabled || saving) return;
      saving = true;
      status.textContent = T.saving;
      const ok = await this.actions.read(n);
      saving = false;
      status.textContent = ok ? '' : T.failed;
    });
    this.rows.set(n,{badge,map,card});
    paper.append(toggle,detail);
    this.list.append(paper);
  }
  refresh(memory: VillageMemory): void {
    for (const [n,row] of this.rows) {
      const state = noteState(n,memory);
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
    this.actions.syncLocks();
  }
  dispose(): void {
    this.close();
    this.dialog.remove();
  }
}
