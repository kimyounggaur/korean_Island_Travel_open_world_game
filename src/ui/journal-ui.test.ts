import { describe, expect, it } from 'vitest';
import { esc, hoursText, JT } from './journal-ui';

describe('항해록 화면 글자', () => {
  it('시각 차이: 시간과 분으로(분이 60이 되면 올림)', () => {
    expect(hoursText(6.15)).toBe('6시간 9분');
    expect(hoursText(12.4167)).toBe('12시간 25분');
    expect(hoursText(0)).toBe('0시간 0분');
    expect(hoursText(-1.25)).toBe('1시간 15분');
    expect(hoursText(1.9999)).toBe('2시간 0분');
  });

  it('HTML에 쓰기 전에 이름을 걸러 낸다', () => {
    expect(esc('<img src=x onerror="a()">&\'')).toBe('&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;');
    expect(esc('큰풀안 앞 관측 부표')).toBe('큰풀안 앞 관측 부표');
  });

  it('시안의 문구가 그대로다', () => {
    expect(JT.quizYes).toBe('맞아요. 썰물이 하루에 대개 두 번 오기 때문입니다. 다만 조금 무렵에는 물이 덜 빠져 드러나지 않을 수도 있어요.');
    expect(JT.quizNo).toBe('정답은 ‘대개 두 번’입니다. 썰물이 하루에 대개 두 번 오기 때문이에요. 조금 무렵에는 드러나지 않을 수도 있어요.');
    expect(JT.storage).toBe('기록은 이 기기 안에만 저장됩니다.');
    expect(JT.quizOpts.filter(([, ok]) => ok).map(([l]) => l)).toEqual(['대개 두 번']);
  });
});
