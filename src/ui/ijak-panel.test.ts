import { describe, expect, it } from 'vitest';
import { greetingSummary } from './ijak-panel';

describe('대이작도 답례 시각·음성 안내', () => {
  it('다섯 음과 쉼을 한 번에 읽는다', () => {
    expect(greetingSummary([1, 3, 4, 5, 4], [0,425,425,1070,440])).toBe('도, 미, 솔, 길게 쉬고, 라, 솔');
  });
  it('한 음만 남긴 사람의 인사도 표현한다', () => {
    expect(greetingSummary([1], [0])).toBe('도');
  });
  it('같은 음을 반복해도 그대로 읽고 800ms 경계를 구분한다', () => {
    expect(greetingSummary([2,2,2], [0,799,800])).toBe('레, 레, 길게 쉬고, 레');
  });
});
