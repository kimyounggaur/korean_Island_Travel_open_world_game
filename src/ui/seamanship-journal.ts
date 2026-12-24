import type { Journal } from '../journal/journal';
import {
  availableDeeds, DEEDS, deedLines, SKILLS, skillLevelLabel,
  type SeamanshipMemory, type Skill,
} from '../journal/seamanship';
import { esc } from './html';
import { JOURNAL_BOAT_T as T } from './texts';
import './seamanship-journal.css';

const tipOrder = Object.keys(T.tips) as (keyof typeof T.tips)[];
const sketches: Record<Skill, string> = {
  dock: 'M7 8h23m-18 1v13m14-6h12m-12 6h12M26 29V8c0-6 6-6 6-1m6 22V8c0-6 6-6 6-1M4 29q5 4 10 0t10 0t10 0t10 0',
  tide: 'M4 25q12-5 18-12t23 0q-11 1-16 8T4 25Zm15-2 3-2m7-6 3-2M5 12q4 2 8 0t5-1m15 16q5-3 10-1',
  nav: 'M4 26q8-7 12 0t-9 3Zm30-17q4-7 11-2T34 9ZM13 20c-1-10 10-16 11-7s-5 12 4 12q10 0 9-11m-4 4 4-5 4 5',
  rope: 'M5 26Q31-4 41 10C50 25 23 36 22 20S9 1 8 13Q7 26 38 28M10 26l5 2m-8-1 5 2',
  depth:'M3 8q8 5 15 0t15 0t12 0M24 4v19l-4 6h8l-4-6M3 33q11-5 22 0t20 0M12 14h3m-3 5h3m-3 5h3',
};
const boat = 'M5 23h38l-6 7H13ZM23 4v16H8ZM27 8l11 12H27ZM3 33q5 3 10 0t10 0t10 0t10 0';

function ink(path: string): string {
  return `<svg aria-hidden="true" focusable="false" viewBox="0 0 48 36"><path d="${path}"/></svg>`;
}

/** 한 번의 건너가기에도 도움에 따라 여러 문장이 있을 수 있다. 기록의 수는 표시하지 않는다. */
function lines(memory: SeamanshipMemory, skill: Skill): string[] {
  return DEEDS.filter(id => id.startsWith(skill + '.')).flatMap(id => deedLines(memory, id));
}

/** 항해록에서만 쓰는 읽기 전용 보기. 저장, 승급, 알림 수에는 관여하지 않는다. */
export class BoatJournal {
  private previous: SeamanshipMemory;
  private fresh?: Skill;

  constructor(private readonly journal: Journal) {
    this.previous = journal.seamanship;
  }

  observe(): void {
    const current = this.journal.seamanship;
    const before = this.previous;
    this.previous = current;
    if (before.generation !== current.generation || !before.reconciled || !current.deeds.length) {
      this.fresh = undefined;
      return;
    }
    if (before.version === current.version) return;
    const changed = SKILLS.find(skill => {
      if (!availableDeeds(skill, this.journal.seamanshipOptions).length) return false;
      const previous = lines(before, skill);
      return lines(current, skill).some(line => !previous.includes(line));
    });
    if (changed) this.fresh = changed;
  }

  indicator(): string {
    return this.fresh ? `<span class="boat-fresh">${esc(T.fresh)}</span>` : '';
  }

  shortcut(): string {
    return `<button class="boat-jump" type="button" id="jBoatJump" aria-controls="jBoat">${ink(boat)}${esc(T.jump)}${this.indicator()}</button>`;
  }

  containFocus(event: KeyboardEvent, body: HTMLElement): void {
    const sheet = body.closest('.sheet.open');
    if (!sheet) return;
    const focusable = Array.from(sheet.querySelectorAll<HTMLElement>(
      'button:not(:disabled), summary, a[href], [tabindex="0"]',
    )).filter(el => el.tabIndex >= 0 && el.getClientRects().length && !el.closest('[hidden], [inert]'));
    const first = focusable[0], last = focusable.at(-1);
    if (!first || !last) return;
    if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  /** 책갈피의 초점은 그대로 두고 새 갈래만 펼칠 수도 있다. */
  reveal(body: HTMLElement, focus: boolean, skill = this.fresh): void {
    const detail = skill && Array.from(body.querySelectorAll<HTMLDetailsElement>('[data-j-skill]'))
      .find(el => el.dataset.jSkill === skill);
    if (detail) detail.open = true;
    this.fresh = undefined;
    body.querySelector('.boat-fresh')?.remove();
    if (!focus) return;
    const target = detail?.querySelector('summary') ?? body.querySelector<HTMLElement>('#jBoat');
    target?.scrollIntoView({ block: 'start', behavior: 'auto' });
    target?.focus({ preventScroll: true });
  }

  render(body: HTMLElement): string {
    const { seamanship: memory, seamanshipOptions: options, seamanshipTemporary, seamanshipWritable } = this.journal;
    const open = new Map(Array.from(body.querySelectorAll<HTMLDetailsElement>('[data-j-skill]'),
      el => [el.dataset.jSkill, el.open]));
    let rows = '';
    for (const skill of SKILLS) {
      const offered = availableDeeds(skill, options);
      if (!offered.length) continue;
      const entries = lines(memory, skill);
      if (!entries.length) continue;
      const level = memory.best[skill];
      const fluent = level === 'fluent';
      const next = tipOrder.find(id => offered.includes(id) && !memory.deeds.includes(id));
      const tip = next && T.tips[next];
      const expanded = open.size ? open.get(skill) : this.fresh ? skill === this.fresh : !rows;
      rows += `<details data-j-skill="${skill}"${expanded ? ' open' : ''}>
        <summary id="j-skill-${skill}"><strong>${esc(T.branch[skill])}</strong>
          ${level ? `<span>${esc(skillLevelLabel(level))}</span>` : ''}
        </summary>
        <ul>${entries.map(line => `<li>${esc(line)}</li>`).join('')}</ul>
        ${fluent
          ? `<p class="boat-sketch">${ink(sketches[skill])}${esc(T.greetings[skill])}</p>`
          : tip ? `<p class="boat-tip"><strong>${esc(T.tip)}</strong> ${esc(tip)}</p>` : ''}
      </details>`;
    }
    const notice = seamanshipWritable ? (seamanshipTemporary ? T.temporary : '')
      : (seamanshipTemporary ? T.unavailable : T.readOnly);
    return `<div class="boat-page">
      <h3 tabindex="-1" id="jBoat">${ink(boat)}<span><small>${esc(T.boat)}</small>${esc(T.title)}</span></h3>
      ${notice ? `<p class="boat-notice" role="status">${esc(notice)}</p>` : ''}
      ${rows || `<p class="boat-empty">${esc(T.empty)}</p>`}
    </div>`;
  }
}
