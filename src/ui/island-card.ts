/**
 * 섬 카드(#islandCard): 이름, 접근 등급, 섬 정보, 소개, 볼거리, 사진(공공누리 제1유형), 안전·보호 문구, 출처·기준일.
 * 관광공사 자료(src/data/islands.json)는 바깥에서 온 글이라 모두 걸러서 HTML로 쓴다.
 * '섬 정보'는 인천 섬 목록(src/data/island-registry.json)과 섬포털 섬정보(src/data/island-portal.json)에서 옮긴 사실이다. 없는 줄은 빠진다.
 * 자료가 비어 있으면 빈 것을 알리는 글을 쓰고, 안전·보호 문구와 '실제와 다름'은 자료와 상관없이 늘 붙는다.
 */
import { EMPTY_TOUR, FACTS, GRADE, NOTES, PHOTO_CREDIT, REAL_DIFF, TOUR_SOURCE, tideNote, type CardId } from '../data/island-facts';
import type { IslandsFile } from '../data/islands';
import { portalFor, type PortalFacts, type PortalFile } from '../data/island-portal';
import { EMPTY_REGISTRY, registryFor, type RegistryFile, type RegistryIsland } from '../data/island-registry';
import { esc } from './html';
import { CARD_T, VILLAGE_T } from './texts';
import type { HintId } from '../journal/record-box';
import { hintCards, hintName, visitedHints, visitedSightIndices, type VillageContext } from '../village/notes';
import { SOIJAK_FEATURES, type SoijakFeatures } from '../data/soijak-content';
import { SOIJAK_CARD_T } from './texts';


export const CT = CARD_T;

const SIGHT_TYPE = CT.sightTypes;

/** 카드의 제목 줄(이름) */
export const cardTitle = (id: CardId): string => FACTS[id].name;

/** 섬 정보의 두 출처: 인천 섬 목록(명부)과 섬포털 섬정보 */
export interface CardInfo {
  registry: RegistryFile;
  portal: PortalFile | null;
}

export const NO_INFO: CardInfo = { registry: EMPTY_REGISTRY, portal: null };

/** '섬 정보' 칸의 줄들(글자만, 거르기 전). 명부 줄 하나와 섬포털 줄 하나, 없으면 빠진다. */
export function infoLines(id: CardId, reg: RegistryIsland | null, portal: PortalFacts | null): string[] {
  const lines: string[] = [];
  if (reg) {
    const parts = [CT.people[reg.people] ?? reg.people];
    // 관리유형은 무인도서에만 있다(명부 검사가 유인도의 관리유형을 막는다)
    if (reg.mgmt) parts.push(CT.mgmt(reg.mgmt));
    if (reg.linked) parts.push(CT.linked(reg.linked));
    if (reg.ferry) parts.push(CT.ferry(reg.ferry));
    const prefix = reg.name !== FACTS[id].name ? `${CT.of(reg.name)} ` : '';
    lines.push(prefix + parts.join(' · '));
  }
  if (portal) {
    const parts: string[] = [];
    if (portal.areaKm2 !== null) parts.push(CT.area(portal.areaKm2));
    if (portal.population) parts.push(CT.population(portal.population.count, portal.population.asOf));
    // 명부에 육지 연결이 있으면 섬포털의 연륙 여부는 겹치므로 뺀다
    if (portal.bridge && !reg?.linked) parts.push(portal.bridge);
    if (parts.length) lines.push(parts.join(' · '));
  }
  return lines;
}

export interface IslandCardOptions {
  village?: () => VillageContext | undefined;
  openHint?: (id: HintId) => void;
  soijakExhibited?: () => boolean | undefined;
  openSoijakGuide?: () => void;
}

/** 게임 창작 항목이며 관광공사 원천 자료에 섞지 않는다. 저장 여부만 읽고 기록을 변경하지 않는다. */
export function soijakActivityHtml(features: SoijakFeatures, exhibited?: boolean, hasGuide = false): string {
  if (!features.remaster) return '';
  const access = features.promenade
    ? SOIJAK_CARD_T.soijakActivityHtml_access
    : SOIJAK_CARD_T.soijakActivityHtml_access_2;
  return SOIJAK_CARD_T.soijakActivityHtml
    + SOIJAK_CARD_T.soijakActivityHtml_2
    + SOIJAK_CARD_T.soijakActivityHtml_3(esc(access))
    + (features.editor ? SOIJAK_CARD_T.soijakActivityHtml_4 : '')
    + SOIJAK_CARD_T.soijakActivityHtml_8(exhibited === undefined ? SOIJAK_CARD_T.soijakActivityHtml_5 : exhibited ? SOIJAK_CARD_T.soijakActivityHtml_6 : SOIJAK_CARD_T.soijakActivityHtml_7)
    + (features.mail ? SOIJAK_CARD_T.soijakActivityHtml_9 : '')
    + (hasGuide ? SOIJAK_CARD_T.soijakActivityHtml_10 : '')
    + '</section>';
}

/** 카드 본문 HTML */
export function cardHtml(id: CardId, file: IslandsFile, info: CardInfo = NO_INFO, options: IslandCardOptions = {}): string {
  const f = FACTS[id];
  const g = GRADE[f.grade];
  const d = file.islands[id];
  const reg = registryFor(info.registry, id);
  const portal = portalFor(info.portal, id);
  let h = `<p class="grade"><span class="chip">${g.mark} ${esc(g.name)}</span> ${esc(g.text)}</p>`;

  const lines = infoLines(id, reg, portal);
  if (lines.length) h += `<h3>${CT.infoH}</h3><ul class="info">${lines.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;

  if (d.photo) {
    const cap = d.photo.title ? `${PHOTO_CREDIT} · ${d.photo.title}` : PHOTO_CREDIT;
    h += `<figure class="cphoto"><img src="${esc(d.photo.url)}" alt="${esc(d.photo.title ?? CT.photoAlt(f.name))}" loading="lazy" decoding="async" referrerpolicy="no-referrer"><figcaption>${esc(cap)}</figcaption></figure>`;
  }

  h += `<h3>${CT.introH}</h3>`;
  h += d.intro.length ? `<p>${d.intro.map(esc).join(' ')}</p>` : `<p class="small">${esc(EMPTY_TOUR)}</p>`;

  const visits = visitedHints(options.village?.()).filter(hint => hintCards[hint] === id);
  if (d.sights.length) {
    const matched = visitedSightIndices(visits, d.sights.map(s => s.name));
    h += `<h3>${CT.sightsH}</h3><ul class="sights">${d.sights.map((s,i) => `<li>${esc(s.name)} <span class="small">${esc(SIGHT_TYPE[s.type] ?? '')}</span>${matched.has(i) ? ` <span class="chip">${esc(VILLAGE_T.visited)}</span>` : ''}</li>`).join('')}</ul>`;
  }

  if (visits.length) {
    h += `<section class="village-visits"><h3>${esc(VILLAGE_T.visitedTitle)}</h3><ul>`;
    for (const hint of visits) {
      const title = esc(hintName(hint));
      h += options.openHint
        ? `<li><button type="button" data-visit="${esc(hint)}">${title} · ${esc(VILLAGE_T.onMap)}</button></li>`
        : `<li>${title}</li>`;
    }
    h += '</ul></section>';
  }

  if (id === 'soijak') h += soijakActivityHtml(SOIJAK_FEATURES, options.soijakExhibited?.(), !!options.openSoijakGuide);

  h += `<h3>${CT.safetyH}</h3>`;
  for (const n of f.notes) {
    if (n === 'protect') h += `<p class="callout">${esc(NOTES.protect)}</p>`;
    else if (n === 'tide') h += `<p class="callout">${esc(tideNote(id))}</p>`;
    else {
      h += `<div class="callout"><strong class="dh">${esc(NOTES.coastTitle)}</strong><ul>${NOTES.coast.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><p>${esc(NOTES.coastFast)}</p></div>`;
    }
  }
  h += `<p class="small">${esc(REAL_DIFF)}</p>`;

  const any = d.intro.length > 0 || d.sights.length > 0 || d.photo !== null;
  h += `<p class="small">${any ? `${esc(TOUR_SOURCE)} · ${esc(file.asOf ? CT.asOf(file.asOf) : CT.noAsOf)}` : esc(CT.noAsOf)}</p>`;
  if (reg && info.registry.asOf) h += `<p class="small">${esc(CT.registrySrc(info.registry.asOf))}</p>`;
  if (portal && info.portal) h += `<p class="small">${esc(CT.portalSrc(info.portal.checked))}</p>`;
  return h;
}

/** 섬 카드 화면. 열 때마다 본문을 다시 만들고, 사진이 불러와지지 않으면 사진 칸을 지운다. */
export class IslandCardUi {
  private current?: CardId;
  constructor(
    private readonly file: IslandsFile,
    private readonly title: HTMLElement,
    private readonly body: HTMLElement,
    private readonly info: CardInfo = NO_INFO,
    private readonly options: IslandCardOptions = {},
  ) {
    body.addEventListener('click', (e) => {
      const visit = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-visit]')?.dataset.visit;
      if (visit) {
        const hint = visitedHints(this.options.village?.()).find(id => id === visit);
        if (hint) this.options.openHint?.(hint);
      }
      if ((e.target as HTMLElement | null)?.closest('[data-soijak-guide]')) this.options.openSoijakGuide?.();
    });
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

  refreshVillage(): void {
    if (!this.current || !this.body.closest('.sheet.open')) return;
    const target = (document.activeElement as HTMLElement | null)?.dataset.visit;
    this.render(this.current);
    if (target) {
      const focus = Array.from(this.body.querySelectorAll<HTMLButtonElement>('[data-visit]'))
        .find(button => button.dataset.visit === target);
      (focus ?? this.body.closest('.sheet')?.querySelector<HTMLButtonElement>('[data-close]'))?.focus({preventScroll:true});
    }
  }

  render(id: CardId): void {
    this.current = id;
    this.title.textContent = cardTitle(id);
    this.body.innerHTML = cardHtml(id, this.file, this.info, this.options);
  }
}
