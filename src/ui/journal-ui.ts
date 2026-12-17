/**
 * 항해록 화면(#journal): 발견 도장, 지점별 물때 짝 사진, 물음 카드, 앨범, 기록 지우기.
 * 글자는 모두 이 파일에서 만들고, 안에 들어가는 이름은 HTML로 쓰기 전에 걸러 낸다.
 */
import type { Journal, PhotoView } from '../journal/journal';
import { esc } from './html';
import { fmtLevel } from './tide-card';
import { JOURNAL_T } from './texts';

export interface JournalVp {
  id: string;
  name: string;
}

export const JT = JOURNAL_T;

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
  private armed = false;
  private clearTimer: ReturnType<typeof setTimeout> | null = null;
  private clearing = false;

  constructor(
    private readonly journal: Journal,
    private readonly vps: () => JournalVp[],
    private readonly body: HTMLElement,
    private readonly onCleared: () => void,
  ) {
    journal.onChange(() => {
      if (this.isOpen()) this.render();
    });
    body.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      if (b.dataset.quiz !== undefined) this.answer(b);
      else if (b.id === 'jClear') this.clickClear(b);
    });
  }

  private isOpen(): boolean {
    return this.body.closest('.sheet')?.classList.contains('open') ?? false;
  }

  private answer(b: HTMLButtonElement): void {
    if (this.journal.quiz) return;
    void this.journal.answerQuiz({ ok: b.dataset.ok === '1', pick: b.textContent ?? '' });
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
      b.textContent = JT.clearArmed;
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
    void this.journal
      .clearAll()
      .then(() => {
        if (!this.isOpen()) this.render();
        this.onCleared();
      })
      .finally(() => {
        this.clearing = false;
        b.disabled = false;
      });
  }

  render(): void {
    this.cancelClearTimer();
    this.armed = false;
    const j = this.journal;
    let h = `<h3 tabindex="-1">${JT.stampsH}</h3>`;
    const stamps = j.stamps.all();
    h += stamps.length
      ? `<div class="stamps">${stamps.map((s) => `<div class="stamp" data-record-id="${esc(s.id)}" tabindex="-1">${esc(s.title)}<small>${esc(JT.stampMeta(s.clock, fmtLevel(s.level)))}</small></div>`).join('')}</div>`
      : `<p>${JT.stampsEmpty}</p>`;
    let quizShown = false;
    const vps = this.vps();
    const currentIds = new Set(vps.map((v) => v.id));
    // 다른 권역에서 저장한 짝 사진도 검색 결과에 나오므로 유효한 기록의 진입점을 함께 유지한다.
    const allVps = [...vps, ...j.pairedIds.filter((id) => !currentIds.has(id)).map((id) => ({ id, name: id }))];
    for (const v of allVps) {
      const p = j.pair(v.id);
      h += `<h3 data-spot-id="${esc(v.id)}" tabindex="-1">${esc(JT.pairH(v.name))}</h3><div class="pair">${slot(p.low, JT.low)}${slot(p.high, JT.high)}</div>`;
      if (p.low && p.high && !quizShown) {
        quizShown = true;
        h += this.quizHtml(p.low, p.high);
      }
    }
    h += `<h3>${JT.albumH}</h3>`;
    h += j.album.length ? `<div class="grid">${j.album.map((f) => `<img data-record-id="${esc(f.id)}" tabindex="-1" src="${esc(f.url)}" alt="${esc(JT.photoAlt(f.clock))}">`).join('')}</div>` : `<p>${JT.albumEmpty}</p>`;
    h += `<p class="small" style="margin-top:16px">${JT.storage}</p>`;
    h += `<button class="btn" id="jClear" type="button" style="width:100%;margin-top:8px">${JT.clear}</button>`;
    this.body.innerHTML = h;
  }

  /** 검색 결과의 사진 또는 도장으로 이동한다. 지워진 기록이면 첫 제목을 보여 준다. */
  focusRecord(id: string): boolean {
    return this.focusEntry('recordId', '[data-record-id]', id);
  }

  /** 해도에서 선택한 관측 지점의 물때 짝으로 이동한다. */
  focusSpot(id: string): boolean {
    return this.focusEntry('spotId', '[data-spot-id]', id);
  }

  private focusEntry(key: 'recordId' | 'spotId', selector: string, id: string): boolean {
    // id는 검색·저장된 자료에서 오므로 CSS 선택자에 삽입하지 않는다.
    const entry = Array.from(this.body.querySelectorAll<HTMLElement>(selector)).find((el) => el.dataset[key] === id);
    const target = entry ?? this.body.querySelector<HTMLElement>('h3');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center', behavior: 'auto' });
    return !!entry;
  }

  private quizHtml(low: PhotoView, high: PhotoView): string {
    const q = this.journal.quiz;
    const dh = Math.abs(high.level - low.level).toFixed(1);
    const opts = JT.quizOpts
      .map(([label, ok]) => {
        const cls = q ? (ok ? 'ok' : q.pick === label ? 'no' : '') : '';
        return `<button type="button" data-quiz data-ok="${ok ? 1 : 0}" class="${cls}"${q ? ' disabled' : ''}>${esc(label)}</button>`;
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
