/**
 * 시작 물때 점검: 시작 시각에서 풀등 꼭대기보다 물이 낮아질 때까지(풀등이 드러날 때까지) 걸리는 시간.
 * 처음 10분 흐름의 약속(구상 발전안 6-2): 실제 3분 안팎에 풀등이 드러난다. 물때 파일을 새로 맞췄을 때
 * `npm run tide:start`로 이 값을 보고, 어긋나면 권역 설명(src/data/regions.ts)의 startShiftH로 시작 시각을 옮긴다.
 */
import { level, type TideModel } from './model';

/** 시작(t0, 게임 시간)에서 물이 꼭대기(crest, m) 아래로 처음 내려가는 때까지 게임 시간(시간). 12.4×2시간 안에 없으면 null */
export function hoursToEmerge(model: TideModel, t0: number, crest: number, step = 1 / 120, limit = 26): number | null {
  if (level(model, t0) < crest) return 0;
  for (let h = step; h <= limit; h += step) {
    if (level(model, t0 + h) < crest) return h;
  }
  return null;
}

/** 위의 값을 실제 분으로(시간 압축 comp: 게임 1초 = 실제 comp초가 아니라, 실제 1초 = 게임 comp초) */
export function emergeMinutes(model: TideModel, t0: number, crest: number, comp: number): number | null {
  const h = hoursToEmerge(model, t0, crest);
  return h === null ? null : (h * 3600) / comp / 60;
}

/** 실제 분이 목표(기본 3분)에서 허용 오차(기본 ±0.75분) 안인가 */
export function emergeOnTarget(minutes: number | null, target = 3, tol = 0.75): boolean {
  return minutes !== null && Math.abs(minutes - target) <= tol;
}

/**
 * 목표 분에 맞추려면 시작을 몇 시간 옮겨야 하나. 양수면 시작을 뒤로(더 늦게) 옮긴다.
 * 시작을 옮기면 시작 물높이와 그 뒤 흐름이 바뀌므로, 후보를 5분 간격으로 훑어 가장 가까운 것을 고른다(±maxShift시간).
 */
export function suggestShift(model: TideModel, t0: number, crest: number, comp: number, target = 3, maxShift = 3): number {
  let best = 0;
  let bestErr = Infinity;
  for (let s = -maxShift; s <= maxShift + 1e-9; s += 1 / 12) {
    const m = emergeMinutes(model, t0 + s, crest, comp);
    if (m === null) continue;
    const err = Math.abs(m - target);
    if (err < bestErr - 1e-9) {
      bestErr = err;
      best = s;
    }
  }
  return Math.round(best * 12) / 12;
}
