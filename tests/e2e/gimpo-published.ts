// 해도 화면 시험이 함께 쓰는 김포 점의 기대값(시험 파일이 아니라 도움 모듈).
// 해도에는 승인 장부(data/geo/gimpo-review.json)에서 이야기와 위치를 모두 승인한 섬만 그린다.
// 공개 파일(src/data/neighbor-chart.json)은 npm run geo:neighbors가 장부로 만든다.
// 승인하지 않은 섬(확인 중·보류)은 그리지 않는다. 승인 섬이 0곳이면 해도는 김포를 더하기 전과 같다.
import reviews from '../../data/geo/gimpo-review.json' with { type: 'json' };
import published from '../../src/data/neighbor-chart.json' with { type: 'json' };

type Review = { id: string; story: string; point: string };
type Point = { id: string; x: number; z: number };

/** 이야기와 위치를 모두 승인한 섬의 ID(정렬) */
export const APPROVED: string[] = (reviews as Review[])
  .filter(r => r.story === 'approved' && r.point === 'approved')
  .map(r => r.id)
  .sort();

/** 공개 파일에 실린 점(ID → 게임 m [x, z]) */
export const PUBLISHED = new Map((published.islands as Point[]).map(p => [p.id, [p.x, p.z] as [number, number]]));

/** 해도 이름표 단추의 data-neighbor(정렬): 점마다 하나, 2곳 이상이면 묶음(@gimpo) 하나 더 */
export const LABEL_IDS: string[] = [...(PUBLISHED.size > 1 ? ['@gimpo'] : []), ...PUBLISHED.keys()].sort();
