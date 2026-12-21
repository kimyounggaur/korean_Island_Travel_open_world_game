/**
 * 항해록 화면(#journal): 발견 도장, 지점별 물때 짝 사진, 물음 카드, 앨범, 기록 지우기.
 * 글자는 모두 이 파일에서 만들고, 안에 들어가는 이름은 HTML로 쓰기 전에 걸러 낸다.
 */
import type { Journal, Pair, PhotoView } from '../journal/journal';
import { getNeighbor } from '../data/neighbors';
import { NeighborCard } from './neighbor-card';
import { esc } from './html';
import { fmtLevel } from './tide-card';
import { JOURNAL_T, JOURNAL_NEIGHBOR_T, JOURNAL_TABS_T as TABS } from './texts';
import { noteIds, noteTargets, villageStampId, type NoteId, type HintId } from '../journal/record-box';
import './journal-tabs.css';

type Tab = 'found' | 'photos';

interface JournalLoop {
  tabs: boolean;
  board: boolean;
  tides: boolean;
  noteText(id: NoteId): string;
  hintName?(id: HintId): string;
}

export interface JournalVp {
  id: string;
  name: string;
}

export const JT = JOURNAL_T;

/** 해당 지점에서 서로 다른 두 물때 사진이 모두 있을 때만 지명 기록으로 연결한다. */
export function isNeighborPair(spotId: string, pair: Pair): boolean {
  return (spotId === 'buoy-keunpulan' || spotId === 'soijak-lookout')
    && !!pair.low && !!pair.high && pair.low.vp === spotId && pair.high.vp === spotId
    && pair.low.slot === 'low' && pair.high.slot === 'high'
    && pair.low.id !== pair.high.id;
}

interface ReadingReturn {
  generation: number;
  spotId: string;
  lowId: string;
  highId: string;
  button: HTMLButtonElement;
  sheet: HTMLElement;
  panel: HTMLElement;
  card: NeighborCard;
  scrollTop: number;
  relativeTop: number;
  sheetWidth: number;
  sheetHeight: number;
  bodyHidden: HTMLElement['hidden'];
  bodyInert: boolean;
}

export { esc };

function slot(rec: PhotoView | null, label: string): string {
  const safe = esc(label);
  return rec
    ? `<div class="slot" data-record-id="${esc(rec.id)}" tabindex="-1"><img src="${esc(rec.url)}" alt="${esc(JT.photoAlt(label))}"><span>${safe} · ${esc(rec.clock)} · ${fmtLevel(rec.level)}</span></div>`
    : `<div class="slot">${JT.slotEmpty(safe)}</div>`;
}

/** 두 사진의 시각 차이(바다 시간)를 '1시간 5분'처럼 */
export function hoursText(dt: number): string {
  const d = Math.abs(dt);
  let h = Math.floor(d);
  let m = Math.round((d - h) * 60);
  if (m === 60) {
    h += 1;
    m = 0;
  }
  return JT.hours(h, m);
}

export class JournalUi {
  private loop?: JournalLoop;
  private selected: Tab = 'found';
  private armed = false;
  private clearTimer: ReturnType<typeof setTimeout> | null = null;
  private clearing = false;
  private reading: ReadingReturn | null = null;
  private readingDirty = false;

  constructor(
    private readonly journal: Journal,
    private readonly vps: () => JournalVp[],
    private readonly body: HTMLElement,
    private readonly onCleared: () => void,
    private readonly onNeighborActive: (active: boolean) => void = () => {},
    private readonly canOpenNeighbor: () => boolean = () => true,
  ) {
    journal.onChange(() => {
      if (this.reading && this.reading.generation !== journal.villageMemory.generation) {
        this.readingDirty = true;
        this.exitNeighbor();
        return;
      }
      if (this.isOpen() && !this.clearing && !journal.isClearing) this.render();
    });
    body.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      if (b.dataset.jTab === 'found' || b.dataset.jTab === 'photos') this.selectTab(b.dataset.jTab);
      else if (b.dataset.neighborSpot !== undefined) this.openNeighbor(b);
      else if (b.dataset.quiz !== undefined) this.answer(b);
      else if (b.id === 'jClear') this.clickClear(b);
    });
    body.addEventListener('keydown', (event) => {
      if (!this.loop?.tabs || event.altKey || event.ctrlKey || event.metaKey ||
          (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
      const tab = (event.target as HTMLElement).closest<HTMLElement>('[data-j-tab]');
      if (!tab) return;
      event.preventDefault();
      event.stopPropagation();
      this.selectTab(tab.dataset.jTab === 'found' ? 'photos' : 'found');
    });
  }

  configureLoop(options: JournalLoop): void {
    this.loop = options;
  }

  open(target?: { recordId: string } | { spotId: string }): void {
    this.exitNeighbor();
    this.selected = this.journal.firstUnseenTab;
    if (target && 'spotId' in target) this.selected = 'photos';
    else if (target && this.journal.stamps.has(target.recordId)) this.selected = 'found';
    else if (target && this.journal.photos.some(p => p.id === target.recordId)) this.selected = 'photos';
    this.journal.markSeen();
    this.render();
    const sheet = this.body.closest?.<HTMLElement>('.sheet');
    if (sheet) sheet.scrollTop = 0;
  }

  private selectTab(tab: Tab, focus = true): void {
    if (!this.loop?.tabs || this.clearing) return;
    this.selected = tab;
    for (const button of this.body.querySelectorAll<HTMLElement>('[data-j-tab]')) {
      const active = button.dataset.jTab === tab;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      if (active && focus) button.focus({ preventScroll: true });
    }
    for (const panel of this.body.querySelectorAll<HTMLElement>('[data-j-panel]')) {
      panel.hidden = panel.dataset.jPanel !== tab;
    }
    this.revealSelected();
    if (focus) {
      const sheet = this.body.closest?.<HTMLElement>('.sheet');
      if (sheet) sheet.scrollTop = 0;
      this.disarm();
    }
  }

  private revealSelected(): void {
    const selected = this.body.querySelector<HTMLElement>('[data-j-tab][aria-selected="true"]');
    const bar = selected?.parentElement;
    if (!selected || !bar) return;
    const start = selected.offsetLeft, end = start + selected.offsetWidth;
    if (start < bar.scrollLeft) bar.scrollLeft = start;
    else if (end > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = end - bar.clientWidth;
  }

  private isOpen(): boolean {
    return this.body.closest?.('.sheet')?.classList.contains('open') ?? false;
  }

  get neighborActive(): boolean {
    return this.reading !== null;
  }

  /** Esc/J는 자료를 먼저 닫고 나서 읽기 패널만 닫는다. */
  backNeighbor(): boolean {
    if (!this.reading) return false;
    if (!this.reading.card.back()) this.exitNeighbor();
    return true;
  }

  private openNeighbor(button: HTMLButtonElement): void {
    const spotId = button.dataset.neighborSpot ?? '';
    if (this.reading || this.clearing || !this.isOpen() || !this.canOpenNeighbor()) return;
    if (spotId !== 'buoy-keunpulan' && spotId !== 'soijak-lookout') return;
    const story = getNeighbor('gp-dokdo');
    const pair = this.journal.pair(spotId);
    if (!story || !isNeighborPair(spotId, pair) || !pair.low || !pair.high) return;
    const sheet = this.body.closest?.<HTMLElement>('.sheet');
    if (!sheet || !this.body.contains(button)) return;
    const panel = document.createElement('div');
    panel.id = 'jNeighborReading';
    panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const accessible = Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex="0"]'))
        .filter((el) => el.tabIndex >= 0 && el.getClientRects().length && !el.closest('[hidden], [inert]'));
      if (!accessible.length) return;
      if (e.shiftKey && document.activeElement === accessible[0]) {
        e.preventDefault();
        accessible.at(-1)?.focus();
      } else if (!e.shiftKey && document.activeElement === accessible.at(-1)) {
        e.preventDefault();
        accessible[0].focus();
      }
    });
    const card = new NeighborCard(panel, { onClose: () => this.exitNeighbor() });
    this.reading = {
      generation: this.journal.villageMemory.generation,
      spotId, lowId: pair.low.id, highId: pair.high.id, button, sheet, panel, card,
      scrollTop: sheet.scrollTop,
      relativeTop: button.getBoundingClientRect().top - sheet.getBoundingClientRect().top,
      sheetWidth: sheet.clientWidth, sheetHeight: sheet.clientHeight,
      bodyHidden: this.body.hidden, bodyInert: this.body.inert,
    };
    this.disarm();
    this.readingDirty = false;
    this.body.insertAdjacentElement('afterend', panel);
    sheet.dataset.neighborReading = '1';
    this.body.hidden = true;
    this.body.inert = true;
    card.show(story);
    sheet.scrollTop = 0;
    card.focus();
    this.onNeighborActive(true);
  }

  /** 읽기 시작 전 상태를 복원한다. 관찰은 저장 기록을 쓰거나 본 것으로 표시하지 않는다. */
  exitNeighbor(): void {
    const r = this.reading;
    if (!r) return;
    this.reading = null;
    r.card.hide();
    r.panel.remove();
    delete r.sheet.dataset.neighborReading;
    this.body.hidden = r.bodyHidden;
    this.body.inert = r.bodyInert;
    const changed = this.readingDirty;
    this.readingDirty = false;
    if (changed) this.render();
    // 기존 두 사진이 그대로인 단추만 복귀 대상으로 삼는다.
    const pair = this.journal.pair(r.spotId);
    const samePair = pair.low?.id === r.lowId && pair.high?.id === r.highId;
    const button = samePair && this.body.contains(r.button)
      ? r.button
      : samePair
        ? Array.from(this.body.querySelectorAll<HTMLButtonElement>('[data-neighbor-spot]')).find((b) => b.dataset.neighborSpot === r.spotId)
        : undefined;
    r.sheet.scrollTop = r.scrollTop;
    if (button) {
      const resized = r.sheet.clientWidth !== r.sheetWidth || r.sheet.clientHeight !== r.sheetHeight;
      if (changed || resized) {
        const desiredTop = Math.max(0, Math.min(r.relativeTop, r.sheet.clientHeight - button.offsetHeight));
        r.sheet.scrollTop += button.getBoundingClientRect().top - r.sheet.getBoundingClientRect().top - desiredTop;
      }
      button.focus({ preventScroll: true });
    } else {
      const spot = Array.from(this.body.querySelectorAll<HTMLElement>('[data-spot-id]')).find((el) => el.dataset.spotId === r.spotId);
      const photo = Array.from(this.body.querySelectorAll<HTMLElement>('[data-record-id]')).find((el) => el.dataset.recordId === r.lowId || el.dataset.recordId === r.highId);
      const fallback = spot ?? photo ?? this.firstHeading();
      fallback?.focus({ preventScroll: true });
      fallback?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
    this.onNeighborActive(false);
  }

  private answer(b: HTMLButtonElement): void {
    if (this.journal.quiz) return;
    void this.journal.answerQuiz({ ok: b.dataset.ok === '1', pick: b.textContent ?? '' });
  }

  private disarm(): void {
    this.cancelClearTimer();
    if (this.armed) {
      this.armed = false;
      const clear = this.body.querySelector<HTMLButtonElement>('#jClear');
      if (clear) {
        clear.textContent = JT.clear;
        clear.classList.remove('warn');
      }
    }
  }

  private cancelClearTimer(): void {
    if (this.clearTimer !== null) {
      clearTimeout(this.clearTimer);
      this.clearTimer = null;
    }
  }

  private clickClear(b: HTMLButtonElement): void {
    if (this.clearing) return;
    if (!this.armed) {
      this.armed = true;
      b.textContent = JT.clearArmed + JT.clearExhibitNote;
      b.classList.add('warn');
      this.cancelClearTimer();
      this.clearTimer = setTimeout(() => {
        this.clearTimer = null;
        this.armed = false;
        if (this.body.contains(b)) {
          b.textContent = JT.clear;
          b.classList.remove('warn');
        }
      }, 4000);
      return;
    }
    this.cancelClearTimer();
    this.armed = false;
    this.clearing = true;
    b.disabled = true;
    b.textContent = JT.clearing;
    this.body.setAttribute('aria-busy', 'true');
    void this.journal
      .clearAll()
      .then((ok) => {
        // 메모리/3D는 삭제 시작 때 비웠어도, 항해록 완료 표시는 실제 트랜잭션 완료 뒤에 한다.
        this.clearing = false;
        this.render();
        if (ok) this.onCleared();
      })
      .finally(() => {
        this.clearing = false;
        this.body.removeAttribute('aria-busy');
        b.disabled = false;
      });
  }

  render(): void {
    // 읽는 동안 기존 본문은 그대로 둔다. 읽기 중 들어온 저장 완료 알림은 돌아갈 때 반영한다.
    if (this.reading) {
      this.readingDirty = true;
      return;
    }
    if (this.clearing || this.journal.isClearing) return;
    this.cancelClearTimer();
    this.armed = false;
    const sheet = this.loop?.tabs ? this.body.closest?.<HTMLElement>('.sheet') : null;
    const scrollTop = sheet?.scrollTop ?? 0;
    const focused = sheet && document.activeElement instanceof HTMLElement &&
      this.body.contains(document.activeElement) ? document.activeElement : null;
    const found = this.foundHtml(), photos = this.photosHtml();
    let h = this.loop?.tabs ? this.tabsHtml({ found, photos }) : found + photos;
    h += `<p class="small" style="margin-top:16px">${JT.storage}</p>`;
    h += `<button class="btn" id="jClear" type="button" style="width:100%;margin-top:8px">${JT.clear}</button>`;
    this.body.innerHTML = h;
    if (!sheet) return;
    this.revealSelected();
    if (focused) {
      const match = Array.from(this.body.querySelectorAll<HTMLElement>('button, [tabindex]')).find(el =>
        (focused.id && el.id === focused.id) ||
        (['recordId', 'spotId', 'neighborSpot', 'quizIndex'] as const).some(key =>
          focused.dataset[key] !== undefined && el.dataset[key] === focused.dataset[key]));
      const fallback = this.body.querySelector<HTMLElement>('[data-j-tab][aria-selected="true"]');
      (match && !match.closest('[hidden], [disabled]') ? match : fallback)?.focus({ preventScroll: true });
    }
    sheet.scrollTop = scrollTop;
  }

  private tabsHtml(content: Record<Tab, string>): string {
    let buttons = '', panels = '';
    for (const [id, title] of TABS.order) {
      if (id !== 'found' && id !== 'photos') continue;
      const active = this.selected === id;
      buttons += `<button type="button" role="tab" id="j-tab-${id}" data-j-tab="${id}" aria-controls="j-panel-${id}" aria-selected="${active}" tabindex="${active ? 0 : -1}">${esc(title)}</button>`;
      panels += `<section role="tabpanel" tabindex="0" id="j-panel-${id}" data-j-panel="${id}" aria-labelledby="j-tab-${id}"${active ? '' : ' hidden'}>${content[id]}</section>`;
    }
    return `<div role="tablist" class="journal-tabs" aria-label="${esc(TABS.label)}">${buttons}</div>${panels}`;
  }

  private foundHtml(): string {
    const j = this.journal;
    const memory = j.villageMemory;
    const visited = new Set<HintId>();
    let rows = '';
    if (this.loop?.board) for (const id of noteIds) {
      const hint = noteTargets[id];
      if (!memory.read.includes(id) || memory.hints[hint] !== 'visited' || visited.has(hint) ||
          (hint === 'largeBeach' && !this.loop.tides)) continue;
      const stamp = j.stamps.all().find(s => s.id === villageStampId(hint));
      const title = this.loop.hintName?.(hint) ?? stamp?.title.replace(TABS.stampPrefix, '');
      if (!title) continue;
      visited.add(hint);
      const note = this.loop.noteText(id).trim();
      const sentence = note.match(/^[^.!?。！？]+[.!?。！？]/u)?.[0] ?? note;
      rows += `<li data-visited-hint="${esc(hint)}"><strong>${esc(title)}</strong>${esc(sentence)}</li>`;
    }
    let h = `<h3 tabindex="-1">${JT.stampsH}</h3>`;
    const visible = new Set(Array.from(visited, villageStampId));
    const stamps = j.stamps.all().filter(s => !s.id.startsWith('village-hint-') || visible.has(s.id));
    h += stamps.length
      ? `<div class="stamps">${stamps.map((s) => `<div class="stamp" data-record-id="${esc(s.id)}" tabindex="-1">${esc(s.title)}<small>${esc(JT.stampMeta(s.clock, fmtLevel(s.level)))}</small></div>`).join('')}</div>`
      : `<p>${JT.stampsEmpty}</p>`;
    if (rows) h += `<h3>${TABS.visited}</h3><ul class="journal-visits">${rows}</ul>`;
    return h;
  }

  private photosHtml(): string {
    const j = this.journal;
    let h = '';
    let quizShown = false;
    const vps = [...new Map(this.vps().map((v) => [v.id, v])).values()];
    const currentIds = new Set(vps.map((v) => v.id));
    // 다른 권역에서 저장한 짝 사진도 검색 결과에 나오므로 유효한 기록의 진입점을 함께 유지한다.
    const allVps = [...vps, ...j.pairedIds.filter((id) => !currentIds.has(id)).map((id) => ({ id, name: id }))];
    const hasNeighborCard = !!getNeighbor('gp-dokdo');
    for (const v of allVps) {
      const p = j.pair(v.id);
      h += `<h3 data-spot-id="${esc(v.id)}" tabindex="-1">${esc(JT.pairH(v.name))}</h3><div class="pair">${slot(p.low, JT.low)}${slot(p.high, JT.high)}</div>`;
      if (hasNeighborCard && isNeighborPair(v.id, p)) {
        h += `<div class="journal-neighbor-link"><p>${JOURNAL_NEIGHBOR_T.prompt}</p><button class="btn" type="button" data-neighbor-spot="${esc(v.id)}">${JOURNAL_NEIGHBOR_T.open}</button></div>`;
      }
      if (p.low && p.high && !quizShown) {
        quizShown = true;
        h += this.quizHtml(p.low, p.high);
      }
    }
    h += `<h3 tabindex="-1">${JT.albumH}</h3>`;
    h += j.album.length ? `<div class="grid">${j.album.map((f) => `<img data-record-id="${esc(f.id)}" tabindex="-1" src="${esc(f.url)}" alt="${esc(JT.photoAlt(f.clock))}">`).join('')}</div>` : `<p>${JT.albumEmpty}</p>`;
    return h;
  }

  /** 검색 결과의 사진 또는 도장으로 이동한다. 지워진 기록이면 첫 제목을 보여 준다. */
  focusRecord(id: string): boolean {
    return this.focusEntry('recordId', '[data-record-id]', id);
  }

  /** 해도에서 선택한 관측 지점의 물때 짝으로 이동한다. */
  focusSpot(id: string): boolean {
    return this.focusEntry('spotId', '[data-spot-id]', id);
  }

  private firstHeading(): HTMLElement | null {
    return this.body.querySelector<HTMLElement>(this.loop?.tabs ? '[data-j-panel]:not([hidden]) h3' : 'h3');
  }

  private focusEntry(key: 'recordId' | 'spotId', selector: string, id: string): boolean {
    this.exitNeighbor();
    // id는 검색·저장된 자료에서 오므로 CSS 선택자에 삽입하지 않는다.
    const entry = Array.from(this.body.querySelectorAll<HTMLElement>(selector)).find((el) => el.dataset[key] === id);
    if (entry && this.loop?.tabs) {
      const tab = entry.closest<HTMLElement>('[data-j-panel]')?.dataset.jPanel;
      if (tab === 'found' || tab === 'photos') this.selectTab(tab, false);
    }
    const target = entry ?? this.firstHeading();
    target?.scrollIntoView({ block: 'center', behavior: 'auto' });
    target?.focus({ preventScroll: true });
    return !!entry;
  }

  private quizHtml(low: PhotoView, high: PhotoView): string {
    const q = this.journal.quiz;
    const dh = Math.abs(high.level - low.level).toFixed(1);
    const opts = JT.quizOpts
      .map(([label, ok], index) => {
        const cls = q ? (ok ? 'ok' : q.pick === label ? 'no' : '') : '';
        return `<button type="button" data-quiz data-quiz-index="${index}" data-ok="${ok ? 1 : 0}" class="${cls}"${q ? ' disabled' : ''}>${esc(label)}</button>`;
      })
      .join('');
    const fb = q ? (q.ok ? JT.quizYes : JT.quizNo) : '';
    return (
      `<div class="quiz" id="quiz"><strong class="dh" style="font-size:18px">${JT.quizH}</strong>` +
      `<p style="margin:6px 0 0">${JT.pairDiff(dh, hoursText(high.t - low.t))}</p>` +
      `<p style="margin:6px 0 0;color:var(--ink)">${JT.quizQ}</p><div class="opts">${opts}</div><p id="qFb" class="small" aria-live="polite">${fb}</p></div>`
    );
  }
}
