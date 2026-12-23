/**
 * 정보 화면(#about): 비영리 고지, '실제와 다름', 기록과 개인정보, 자료 출처, 글꼴 라이선스.
 * 출처 문구는 docs/자료출처장부.md의 '화면에 적을 출처 문구'와 같다. 받지 않은 자료는 받은 것처럼 적지 않는다.
 */
import type { IslandsFile } from '../data/islands';
import { esc } from './html';
import { ABOUT_T, TEXTS } from './texts';

export interface AboutInfo {
  /** 실제 예측 물때 파일(src/data/tide.json)이 들어 있나 */
  tideReal: boolean;
  /** 관광공사 자료(src/data/islands.json) */
  tour: IslandsFile;
  /** 섬포털 섬정보(src/data/island-portal.json)를 카드에 싣는가 */
  portal?: boolean;
  /** 섬 명부(src/data/island-registry.json)를 만들었는가 */
  registry?: boolean;
  /** 해도에 이웃 김포 섬의 점이 있는가(src/data/neighbor-chart.json) */
  neighborPoints?: boolean;
}

export const hasTourData = (f: IslandsFile): boolean => Object.values(f.islands).some((d) => d.intro.length > 0 || d.sights.length > 0 || d.photo !== null);

export function aboutHtml(a: AboutInfo): string {
  const tour = hasTourData(a.tour) ? `${TEXTS.tour}. ${ABOUT_T.asOf(a.tour.asOf ?? ABOUT_T.asOfNone)}` : TEXTS.tourEmpty;
  const src = [
    a.tideReal ? TEXTS.tideReal : TEXTS.tideModel,
    tour,
    TEXTS.islands,
    TEXTS.dem,
    TEXTS.demNotice,
    ...(a.registry ? [TEXTS.registry] : []),
    ...(a.portal ? [TEXTS.portal] : []),
    ...(a.neighborPoints ? [TEXTS.gimpoPoint] : []),
    TEXTS.coast,
    TEXTS.fonts,
  ];
  return (
    `<h3>${ABOUT_T.gameH}</h3><p>${esc(TEXTS.nonProfit)} ${esc(TEXTS.noSponsor)}</p>` +
    `<h3>${ABOUT_T.diffH}</h3><p>${esc(TEXTS.realDiff)} ${esc(TEXTS.model)} ${esc(TEXTS.harbor)}</p>` +
    `<h3>${ABOUT_T.privacyH}</h3><p>${esc(TEXTS.privacy)}</p>` +
    `<h3>${ABOUT_T.sourcesH}</h3><ul class="src">${src.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
  );
}
