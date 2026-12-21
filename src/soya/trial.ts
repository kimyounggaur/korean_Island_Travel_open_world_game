import { SOYA_T_TEXT } from '../ui/texts';
/**
 * SY-1 창작 시험 잔교. 실제 선촌항 위치/시설이 아니다.
 * 반드시 import.meta.env.DEV 분기에서만 동적 import 한다.
 * 검수 전 선착장이나 등급 1 카드가 운영 빌드에 들어가지 않는다.
 */
import { toGamePlaces, validatePlaces, type Places } from '../world/places';

export const SOYA_TRIAL_PIER = 'soya-test-pier';
export function makeSoyaTrialPlaces(scale: number, realSize: number): Places {
  if (scale !== .25 || realSize !== 16000) throw new Error(SOYA_T_TEXT.trial_001);
  // 원자료(실제 크기 m)를 작성한 후 기존 함수로 한 번만 축척한다.
  const raw: Places = {
    format: 'iiv-places', version: 1,
    notes: SOYA_T_TEXT.trial_002,
    start: { x: 1784, z: 1600, heading: 0 },
    piers: [{ id: SOYA_TRIAL_PIER, name: SOYA_T_TEXT.scene_001, x: 2340, z: 444, len: 280, dirDeg: 270 }],
    viewpoints: [],
    labels: [{ name: SOYA_T_TEXT.trial_003, x: 2920, z: 980 }],
    cards: [], breakwaters: [], shelters: [],
  };
  const errors = validatePlaces(raw, { size: realSize });
  if (errors.length) throw new Error(errors.join('\n'));
  return toGamePlaces(raw, scale);
}

/** 잔교 경사판 검사 범위. 일반 해변 하선은 이 함수와 별도로 전체 차단한다. */
export function soyaTrialRampBlocked(x: number, z: number): boolean {
  return !Number.isFinite(x) || !Number.isFinite(z) || x < 584.5 || x > 605 || z < 103 || z > 119;
}
