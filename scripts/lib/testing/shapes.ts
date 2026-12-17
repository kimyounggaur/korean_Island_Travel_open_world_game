/** 시험 전용: 도형 만들기 */
import type { Pt } from '../coast';

/** 원점 중심 반지름 R의 정n각형(땅이 왼쪽이 되는 방향) */
export function circleForTest(R: number, n: number, cx = 0, cz = 0): Pt[] {
  return Array.from({ length: n }, (_, k) => [cx + R * Math.cos((2 * Math.PI * k) / n), cz + R * Math.sin((2 * Math.PI * k) / n)] as Pt);
}
