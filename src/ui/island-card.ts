/**
 * 섬 카드(#islandCard): 이름, 접근 등급, 소개, 볼거리, 사진(공공누리 제1유형), 안전·보호 문구, 출처·기준일.
 * 관광공사 자료(src/data/islands.json)는 바깥에서 온 글이라 모두 걸러서 HTML로 쓴다.
 * 자료가 비어 있으면 빈 것을 알리는 글을 쓰고, 안전·보호 문구와 '실제와 다름'은 자료와 상관없이 늘 붙는다.
 */
import { EMPTY_TOUR, FACTS, GRADE, NOTES, PHOTO_CREDIT, REAL_DIFF, TOUR_SOURCE, type CardId } from '../data/island-facts';
import type { IslandsFile } from '../data/islands';
import { esc } from './html';
import { CARD_T } from './texts';

export const CT = CARD_T;

const SIGHT_TYPE = CT.sightTypes;

/** 카드의 제목 줄(이름) */
export const cardTitle = (id: CardId): string => FACTS[id].name;

/** 카드 본문 HTML */
export function cardHtml(id: CardId, file: IslandsFile): string {
  const f = FACTS[id];
  const g = GRADE[f.grade];
  const d = file.islands[id];
  let h = `<p class="grade"><span class="chip">${g.mark} ${esc(g.name)}</span> ${esc(g.text)}</p>`;

  if (d.photo) {
    const cap = d.photo.title ? `${PHOTO_CREDIT} · ${d.photo.title}` : PHOTO_CREDIT;
    h += `<figure class="cphoto"><img src="${esc(d.photo.url)}" alt="${esc(d.photo.title ?? CT.photoAlt(f.name))}" loading="lazy" decoding="async" referrerpolicy="no-referrer"><figcaption>${esc(cap)}</figcaption></figure>`;
  }

  h += `<h3>${CT.introH}</h3>`;
  h += d.intro.length ? `<p>${d.intro.map(esc).join(' ')}</p>` : `<p class="small">${esc(EMPTY_TOUR)}</p>`;

  if (d.sights.length) {
    h += `<h3>${CT.sightsH}</h3><ul class="sights">${d.sights.map((s) => `<li>${esc(s.name)} <span class="small">${esc(SIGHT_TYPE[s.type] ?? '')}</span></li>`).join('')}</ul>`;
  }

  h += `<h3>${CT.safetyH}</h3>`;
  for (const n of f.notes) {
    if (n === 'protect') h += `<p class="callout">${esc(NOTES.protect)}</p>`;
    else if (n === 'tide') h += `<p class="callout">${esc(NOTES.tide)}</p>`;
    else {
      h += `<div class="callout"><strong class="dh">${esc(NOTES.coastTitle)}</strong><ul>${NOTES.coast.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><p>${esc(NOTES.coastFast)}</p></div>`;
    }
  }
  h += `<p class="small">${esc(REAL_DIFF)}</p>`;

  const any = d.intro.length > 0 || d.sights.length > 0 || d.photo !== null;
  h += `<p class="small">${any ? `${esc(TOUR_SOURCE)} · ${esc(file.asOf ? CT.asOf(file.asOf) : CT.noAsOf)}` : esc(CT.noAsOf)}</p>`;
  return h;
}

/** 섬 카드 화면. 열 때마다 본문을 다시 만들고, 사진이 불러와지지 않으면 사진 칸을 지운다. */
export class IslandCardUi {
  constructor(
    private readonly file: IslandsFile,
    private readonly title: HTMLElement,
    private readonly body: HTMLElement,
  ) {
    // 사진 주소가 막히거나 사라졌을 때(오류 이벤트는 거품이 일지 않아 잡기 단계에서 듣는다)
    body.addEventListener(
      'error',
      (e) => {
        const t = e.target as HTMLElement;
        if (t.tagName === 'IMG') t.closest('figure')?.remove();
      },
      true,
    );
  }

  render(id: CardId): void {
    this.title.textContent = cardTitle(id);
    this.body.innerHTML = cardHtml(id, this.file);
  }
}
