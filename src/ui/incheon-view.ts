/**
 * 해도의 '인천 전체' 보기(설계 05의 B-2): 계산은 모두 이 파일의 순수 함수로 두어 시험한다.
 *  - 명부(197곳)와 해도 자리(공식 대표점 165곳과 지형 자료로 정한 제안 자리)를 합친 목록, 등급·확인 여부에 따른 색
 *  - 확대·이동의 한계, 손가락 두 개로 벌리고 모으기, 누른 자리에서 가까운 섬 찾기, 겹치지 않게 이름표 놓기
 * 그리기와 손가락·마우스 처리는 src/ui/incheon-chart.ts가 한다. 좌표는 모두 게임 m다(실제 좌표 없음, AGENT_RULES 10).
 */
import type { ChartFile, ChartIsland } from '../data/incheon-chart';
import type { Grade } from '../data/island-facts';
import { isInhabited, isUnnamed, type People, type RegistryFile, type RegistryIsland } from '../data/island-registry';
import { mapBounds, type Bounds, type XZ } from './chart-view';

/**
 * 등급 색. 색을 가리기 어려운 사람도 구별되도록 오키노-이토 팔레트에서 골랐고, 종이색 바탕에서 읽힌다.
 * ⑥(그리지 않는 것)은 지도에 점으로 그릴 일이 없지만 목록·범례를 위해 잉크색을 둔다.
 */
export const GRADE_CSS: Record<Grade, string> = {
  1: '#009e73',
  2: '#0072b2',
  3: '#e69f00',
  4: '#cc79a7',
  5: '#d55e00',
  6: '#3b2a0b',
};
/** 아직 확인하지 않은 섬(등급은 초안)의 색 */
export const DRAFT_CSS = '#a8a294';

/** 등급이 정해진 근거: 사람이 검수표에서 확인함 / 사람이 등급을 적음 / 게임에서 정함 / 확인 전(규칙으로 맨 초안) */
export type Status = 'reviewed' | 'human' | 'game' | 'draft';

export const statusOf = (s: Pick<RegistryIsland, 'reviewed' | 'why'>): Status => (s.reviewed ? 'reviewed' : s.why === 'human' ? 'human' : s.why === 'game' ? 'game' : 'draft');

/** 해도와 목록이 함께 쓰는 섬 하나 */
export interface ChartItem {
  id: string;
  name: string;
  unnamed: boolean;
  inhabited: boolean;
  people: People;
  grade: Grade;
  status: Status;
  sigungu: string;
  eupmyeon: string | null;
  mgmt: string | null;
  /** 해도 자리(게임 m). 자리가 없으면 null: 목록에만 있다 */
  at: XZ | null;
  /** 자리가 공식 대표점이 아니라 지형 자료로 AI가 대략 정한 제안 자리인가(사람이 확인하기 전) */
  proposed: boolean;
}

/** 명부의 모든 섬(명부 순서)에 해도 자리를 붙인다. 자리 파일에 있는데 명부에 없는 섬은 버린다. */
export function buildItems(reg: RegistryFile, chart: ChartFile): ChartItem[] {
  const spot = new Map<string, ChartIsland>(chart.islands.map((c) => [c.id, c]));
  return reg.islands.map((s) => {
    const c = spot.get(s.id);
    return {
      id: s.id,
      name: s.name,
      unnamed: isUnnamed(s),
      inhabited: isInhabited(s),
      people: s.people,
      grade: s.grade,
      status: statusOf(s),
      sigungu: s.sigungu,
      eupmyeon: s.eupmyeon,
      mgmt: s.mgmt,
      at: c ? ([c.x, c.z] as XZ) : null,
      proposed: c?.p === true,
    };
  });
}

/** 점의 색: 확인 전은 회색, 그 밖은 등급 색 */
export const colorOf = (it: Pick<ChartItem, 'grade' | 'status'>): string => (it.status === 'draft' ? DRAFT_CSS : GRADE_CSS[it.grade]);

/** 목록 순서: 이름순(가나다), 이름 없는 섬은 맨 뒤, 같으면 공식 ID 순 */
export function listOrder(items: readonly ChartItem[]): ChartItem[] {
  return [...items].sort((a, b) => Number(a.unnamed) - Number(b.unnamed) || (a.unnamed ? 0 : a.name.localeCompare(b.name, 'ko')) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** 등급을 정한(확인 전이 아닌) 섬의 수 */
export const decidedCount = (items: readonly ChartItem[]): number => items.filter((i) => i.status !== 'draft').length;

/**
 * 지금 바다의 네모(center 둘레 ±half)와 모든 대표점이 들어오는 범위.
 * center는 이 바다의 한가운데가 '인천 전체' 지도에 놓인 자리다(권역 설명의 chart). 안 적으면 원점(대이작도 권역)이다
 */
export function chartBounds(items: readonly ChartItem[], half: number, center: XZ | null = [0, 0], extra: readonly XZ[] = []): Bounds {
  const pts: XZ[] = [...extra];
  if (center) {
    const [cx, cz] = center;
    pts.push([cx - half, cz - half], [cx + half, cz + half]);
  }
  for (const it of items) if (it.at) pts.push(it.at);
  return mapBounds(pts, 0.05);
}

// 기존 호출부와 단위 시험을 위해 공통 변환 API를 다시 노출한다.
export { MAX_ZOOM, limitsOf, toPx, toWorld, clampView, zoomAt, panBy, centerOn, pinchView, hitTest, placeLabels, type View, type Limits, type Hit, type LabelReq, type LabelPos } from './chart-view';
