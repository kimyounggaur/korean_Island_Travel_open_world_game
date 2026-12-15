/**
 * 조석 분조의 각속도(도/시간). 조석학에서 널리 쓰는 값(일반 지식).
 * 주기(시간) = 360 / 각속도. 예: M2 = 12.4206시간.
 */
export const SPEEDS = {
  M2: 28.9841042,
  S2: 30.0,
  N2: 28.4397295,
  K2: 30.0821373,
  K1: 15.0410686,
  O1: 13.9430356,
  P1: 14.9589314,
  Q1: 13.3986609,
  M4: 57.9682084,
  MS4: 58.9841042,
  MN4: 57.4238337,
  M6: 86.9523127,
} as const;

export type ConstituentName = keyof typeof SPEEDS;

/**
 * 30일 자료로 서로 구별해 맞출 수 있는 성분 묶음.
 * S2와 K2, K1과 P1은 주기가 너무 비슷해 반년 넘는 자료가 있어야 갈린다.
 * 그래서 30일 맞춤에서는 K2는 S2에, P1은 K1에 섞여 들어간다.
 */
export const FIT_SET_30_DAYS: ConstituentName[] = ['M2', 'S2', 'N2', 'K1', 'O1', 'M4', 'MS4'];

export function periodHours(name: ConstituentName): number {
  return 360 / SPEEDS[name];
}
