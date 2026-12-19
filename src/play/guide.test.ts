import { describe, expect, it } from 'vitest';
import { GLOW_ABOVE, GUIDE_NEAR, GUIDE_TEXT, Guide, TIDELINE_AT, guideTextOf, type GuideId, type GuideObs } from './guide';
import { IJAK, PRACTICE } from '../data/regions';

const CREST = -2;
const obs = (o: Partial<GuideObs> = {}): GuideObs => ({
  elapsed: 0,
  mode: 'boat',
  lv: 3.3,
  rt: -1,
  crest: CREST,
  barDist: 300,
  canLand: false,
  lowShot: false,
  highShot: false,
  pairDone: false,
  busy: false,
  ...o,
});

/** 안내를 낼 수 있을 때마다 받아 적으며 관찰값을 차례로 넣는다 */
function run(seq: Partial<GuideObs>[]): GuideId[] {
  const g = new Guide();
  const out: GuideId[] = [];
  for (const s of seq) {
    const id = g.next(obs(s));
    if (id) {
      out.push(id);
      g.mark(id);
    }
  }
  return out;
}

describe('처음 10분 안내', () => {
  it('시작하고 1초가 지나야 첫 조종 안내가 나온다', () => {
    const g = new Guide();
    expect(g.next(obs({ elapsed: 0.5 }))).toBeNull();
    expect(g.next(obs({ elapsed: 1 }))).toBe('drive');
  });

  it('한 번 보여 준 안내는 다시 나오지 않는다', () => {
    expect(run([{ elapsed: 1 }, { elapsed: 2 }, { elapsed: 3 }])).toEqual(['drive']);
  });

  it('보여 주지 못했으면(mark를 안 했으면) 다음에도 같은 안내를 돌려준다', () => {
    const g = new Guide();
    expect(g.next(obs({ elapsed: 1 }))).toBe('drive');
    expect(g.next(obs({ elapsed: 2 }))).toBe('drive');
    g.mark('drive');
    expect(g.next(obs({ elapsed: 3 }))).toBeNull();
  });

  it('0:30에 물때 시계의 점선을 설명한다', () => {
    const g = new Guide();
    g.mark('drive');
    expect(g.next(obs({ elapsed: TIDELINE_AT - 1 }))).toBeNull();
    expect(g.next(obs({ elapsed: TIDELINE_AT }))).toBe('tideline');
  });

  it('흐름 순서: 조종 → 점선 → 모래 빛 → 드러남 → 내리기 → 썰물 사진 → 밀물 사진 → 다음 목표', () => {
    const ids = run([
      { elapsed: 1 },
      { elapsed: 31 },
      { elapsed: 120, lv: CREST + GLOW_ABOVE - 0.1 }, // 모래 빛
      { elapsed: 190, lv: CREST - 0.1 }, // 드러남
      { elapsed: 200, lv: CREST - 0.5, canLand: true }, // 내릴 수 있음
      { elapsed: 210, lv: CREST - 1, canLand: false }, // 썰물 사진 안내
      { elapsed: 330, lv: CREST + 1, rt: 1, lowShot: true }, // 물이 차오름
      { elapsed: 480, lv: 1.6, rt: 1, lowShot: true, highShot: true, pairDone: true }, // 짝 완성
    ]);
    expect(ids).toEqual(['drive', 'tideline', 'glow', 'emerged', 'canLand', 'observe', 'rising', 'next']);
  });

  it('풀등에서 멀리 있으면 모래 빛·드러남 안내는 하지 않는다', () => {
    const g = new Guide();
    g.mark('drive');
    g.mark('tideline');
    expect(g.next(obs({ elapsed: 100, lv: CREST + 0.3, barDist: GUIDE_NEAR + 1 }))).toBeNull();
    expect(g.next(obs({ elapsed: 100, lv: CREST - 0.3, barDist: GUIDE_NEAR + 1 }))).toBeNull();
    expect(g.next(obs({ elapsed: 100, lv: CREST + 0.3, barDist: GUIDE_NEAR - 1 }))).toBe('glow');
  });

  it('물이 차오르는 중에는 모래 빛 안내를 하지 않는다', () => {
    const g = new Guide();
    g.mark('drive');
    g.mark('tideline');
    expect(g.next(obs({ elapsed: 400, lv: CREST + 0.3, rt: 1 }))).toBeNull();
  });

  it('걷는 중이거나 바쁠 때(사진기·항해록·경고·건너뛰기)는 안내를 미룬다', () => {
    const g = new Guide();
    expect(g.next(obs({ elapsed: 5, busy: true }))).toBeNull();
    expect(g.next(obs({ elapsed: 5, mode: 'walk' }))).toBe('drive'); // 조종 안내는 걷는 중에도 나올 수 있지만
    g.mark('drive');
    expect(g.next(obs({ elapsed: 100, mode: 'walk', lv: CREST - 0.5, canLand: true }))).toBeNull(); // 풀등 안내는 배에 있을 때만
    expect(g.next(obs({ elapsed: 100, lv: CREST - 0.5, busy: true }))).toBeNull();
  });

  it('풀등이 없는 권역(연습 바다 등)에서는 풀등 안내가 없다', () => {
    const g = new Guide();
    g.mark('drive');
    expect(g.next(obs({ elapsed: 100, crest: null, lv: -3 }))).toBeNull();
  });

  it('다음 목표는 짝 사진을 완성한 뒤에만', () => {
    const g = new Guide();
    for (const id of ['drive', 'tideline', 'glow', 'emerged', 'canLand', 'observe', 'rising'] as const) g.mark(id);
    expect(g.next(obs({ elapsed: 500, lv: 2, rt: 1, lowShot: true, highShot: true, pairDone: false }))).toBeNull();
    expect(g.next(obs({ elapsed: 500, lv: 2, rt: 1, lowShot: true, highShot: true, pairDone: true }))).toBe('next');
  });

  it('처음부터 다시 하면 안내도 처음부터', () => {
    const g = new Guide();
    g.mark('drive');
    g.reset();
    expect(g.next(obs({ elapsed: 2 }))).toBe('drive');
  });

  it('문구: 모두 있고, 실제 좌표나 날짜가 없다', () => {
    for (const [id, t] of Object.entries(GUIDE_TEXT)) {
      expect(t.msg.length, id).toBeGreaterThan(10);
      expect(t.sec, id).toBeGreaterThanOrEqual(4);
      expect(t.msg).not.toMatch(/위도|경도|\d{4}-\d{2}-\d{2}/);
    }
    expect(GUIDE_TEXT.next.msg).toContain('다음 썰물에 목섬 바닷길이 열립니다');
  });
});

describe('권역별 안내 글(guideTextOf)', () => {
  const ids = Object.keys(GUIDE_TEXT) as GuideId[];

  it('"default"이거나 권역 설명이 없으면 기본 글을 그대로 낸다(대이작도·연습 바다는 지금과 같다)', () => {
    for (const id of ids) {
      expect(guideTextOf(IJAK.guide, id), id).toEqual(GUIDE_TEXT[id]);
      expect(guideTextOf(PRACTICE.guide, id), id).toEqual(GUIDE_TEXT[id]);
      expect(guideTextOf(undefined, id), id).toEqual(GUIDE_TEXT[id]);
    }
  });

  it('권역이 직접 쓴 말풍선만 바뀌고 나머지는 기본 글이다(마지막 목표 글 포함)', () => {
    const own = { drive: { msg: '소야도 앞바다예요.', sec: 5 }, next: { msg: '다음 목표: 굴업도 쪽으로 가 보세요.', sec: 7 } };
    expect(guideTextOf(own, 'drive')).toEqual({ msg: '소야도 앞바다예요.', sec: 5 });
    expect(guideTextOf(own, 'next')).toEqual({ msg: '다음 목표: 굴업도 쪽으로 가 보세요.', sec: 7 });
    for (const id of ids.filter((x) => x !== 'drive' && x !== 'next')) expect(guideTextOf(own, id), id).toEqual(GUIDE_TEXT[id]);
    // 기본 글은 바뀌지 않는다
    expect(GUIDE_TEXT.next.msg).toContain('목섬 바닷길');
  });
});

describe('쾌속정 안내', () => {
  it('앞선 다음 목표를 실제로 보여 준 뒤 안전한 바다에서만 한번 안내한다', () => {
    const g = new Guide();
    expect(g.next(obs({ canTrySpeedboat: true }))).toBeNull();
    g.mark('next');
    expect(g.next(obs({ canTrySpeedboat: true, busy: true }))).toBeNull();
    expect(g.next(obs({ canTrySpeedboat: true, mode: 'walk' }))).toBeNull();
    expect(g.next(obs({ canTrySpeedboat: false }))).toBeNull();
    expect(g.next(obs({ canTrySpeedboat: true }))).toBe('speedboat');
    expect(g.next(obs({ canTrySpeedboat: true }))).toBe('speedboat');
    g.mark('speedboat');
    expect(g.next(obs({ canTrySpeedboat: true }))).toBeNull();
  });
});
