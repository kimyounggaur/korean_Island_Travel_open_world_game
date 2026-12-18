import type { SeaUniforms } from './sea-scene';

/** 시험에서 SeaScene 없이 물에 젖는 띠의 값(수위 두 개)만 만든다 */
export function makeUniformsForTest(): SeaUniforms {
  return { uWater: { value: 0 }, uWet: { value: 0 } } as unknown as SeaUniforms;
}
