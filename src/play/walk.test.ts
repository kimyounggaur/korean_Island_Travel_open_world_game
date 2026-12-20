import { describe, expect, it } from 'vitest';
import { PROTOTYPE_MODEL, level, nextCrossing, nextExtreme } from '../tide';
import { MSG, WALK, isMissed, moveVector, rampRun, skipBlocked, stepWalk, walkSpeed, warnHtml, warnInfo } from './walk';

const m = PROTOTYPE_MODEL;
const CREST = -2.0;

describe('걷기', () => {
  it('걷는 속도: 마른 땅 2.8, 물이 0.15 m 넘게 찬 곳은 1.3', () => {
    expect(walkSpeed(-1)).toBe(2.8);
    expect(walkSpeed(0.15)).toBe(2.8);
    expect(walkSpeed(0.2)).toBe(1.3);
  });

  it('달리기 섞기와 수심 경계를 적용한 속도', () => {
    expect(walkSpeed(0, 0)).toBe(2.8);
    expect(walkSpeed(0, .5)).toBeCloseTo(4.2);
    expect(walkSpeed(0, 1)).toBe(5.6);
    expect(walkSpeed(0, -1)).toBe(2.8);
    expect(walkSpeed(0, 3)).toBe(5.6);
    expect(walkSpeed(.15, 1)).toBe(5.6);
    expect(walkSpeed(.1501, 1)).toBe(1.3);
    expect(walkSpeed(.2, .5)).toBe(1.3);
  });

  it('달리기 가속·감속을 실제 0.25초 동안 선형으로 적용한다', () => {
    let mix = 0;
    for (let i = 0; i < 15; i++) mix = rampRun(mix, true, 1 / 60);
    expect(mix).toBeCloseTo(1);
    for (let i = 0; i < 15; i++) mix = rampRun(mix, false, 1 / 60);
    expect(mix).toBeCloseTo(0);
    expect(rampRun(0, true, .125)).toBe(.5);
    expect(rampRun(1, false, .125)).toBe(.5);
    expect(rampRun(.5, true, 1)).toBe(1);
    expect(rampRun(.5, false, 1)).toBe(0);
  });

  it('정속 달리기 거리 및 조이스틱 비율·대각선 입력을 유지하고 깊은 물에 들어가지 않는다', () => {
    const p = { x: 0, z: 0, yaw: 0 };
    const diag = moveVector(0, { x: 1, y: 1 })!;
    expect(stepWalk(p, diag, .5, () => -1, 1).moved).toBe(true);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(2.8);
    const half = { x: 0, z: 0, yaw: 0 };
    stepWalk(half, moveVector(0, { x: 0, y: .5 }), .5, () => -1, 1);
    expect(half.z).toBeCloseTo(1.4);
    const blocked = stepWalk(half, [0, 1], .5, (_x, z) => z > 1.5 ? .32 : -1, 1);
    expect(blocked).toMatchObject({ moved: false, blocked: true });
    expect(half.z).toBeCloseTo(1.4);
  });

  it('움직임 방향: yaw 0이면 앞 = 남쪽(+z), 오른쪽 = 서쪽(−x)', () => {
    const f = moveVector(0, { x: 0, y: 1 })!;
    expect(f[0]).toBeCloseTo(0);
    expect(f[1]).toBeCloseTo(1);
    const r = moveVector(0, { x: 1, y: 0 })!;
    expect(r[0]).toBeCloseTo(-1);
    expect(r[1]).toBeCloseTo(0);
  });

  it('대각선 입력도 길이는 1을 넘지 않고, 아주 작은 입력은 무시한다', () => {
    const d = moveVector(0.7, { x: 1, y: 1 })!;
    expect(Math.hypot(d[0], d[1])).toBeCloseTo(1, 6);
    expect(moveVector(0, { x: 0.03, y: 0.02 })).toBeNull();
    const half = moveVector(0, { x: 0, y: 0.5 })!;
    expect(Math.hypot(half[0], half[1])).toBeCloseTo(0.5, 6);
  });

  it('마른 땅에서는 dt × 2.8 m 만큼 간다', () => {
    const p = { x: 0, z: 0, yaw: 0 };
    const r = stepWalk(p, [0, 1], 0.5, () => -1);
    expect(r.moved).toBe(true);
    expect(p.z).toBeCloseTo(1.4, 6);
    expect(r.angle).toBeCloseTo(0);
  });

  it('물이 찬 곳(0.2 m)에서는 느리게 간다', () => {
    const p = { x: 0, z: 0, yaw: 0 };
    stepWalk(p, [1, 0], 1, () => 0.2);
    expect(p.x).toBeCloseTo(1.3, 6);
  });

  it('다음 자리 깊이가 0.32 m 이상이면 막히고, 한계는 놓침 기준(0.35 m)보다 낮다', () => {
    expect(WALK.maxDepth).toBe(0.32);
    expect(WALK.maxDepth).toBeLessThan(WALK.missedDepth);
    const p = { x: 0, z: 0, yaw: 0 };
    const deepAhead = (_x: number, z: number) => (z > 0.5 ? 0.32 : -1);
    const r = stepWalk(p, [0, 1], 1, deepAhead);
    expect(r.blocked).toBe(true);
    expect(r.moved).toBe(false);
    expect(p.z).toBe(0);
    const ok = stepWalk(p, [0, 1], 0.1, deepAhead); // 0.28 m 앞: 아직 마른 땅
    expect(ok.moved).toBe(true);
  });

  it('0.32~0.35 m 물에 잠겼을 때는 더 깊은 쪽은 막고, 얕은 쪽으로는 물러날 수 있다', () => {
    const slope = (_x: number, z: number) => 0.33 + z * 0.01;
    const retreat = { x: 0, z: 0, yaw: 0 };
    const rBack = stepWalk(retreat, [0, -1], 0.5, slope);
    expect(rBack.moved).toBe(true);
    expect(rBack.blocked).toBe(false);
    expect(retreat.z).toBeLessThan(0);

    const deeper = { x: 0, z: 0, yaw: 0 };
    const rFwd = stepWalk(deeper, [0, 1], 0.5, slope);
    expect(rFwd.moved).toBe(false);
    expect(rFwd.blocked).toBe(true);
    expect(deeper.z).toBe(0);
  });

  it('입력이 없으면 아무 일도 없다', () => {
    const p = { x: 3, z: 4, yaw: 0 };
    const r = stepWalk(p, null, 1, () => -1);
    expect(r).toMatchObject({ moved: false, blocked: false });
    expect(p).toMatchObject({ x: 3, z: 4 });
  });

  it('선 자리 물이 0.35 m보다 깊으면 물때를 놓친 것', () => {
    expect(isMissed(0.35)).toBe(false);
    expect(isMissed(0.36)).toBe(true);
    expect(isMissed(-2)).toBe(false);
    expect(WALK.missedDepth).toBe(0.35);
  });
});

describe('물이 돌아온다는 경고', () => {
  const tr = nextCrossing(m, nextExtreme(m, 1.13, 'low')!, CREST - 0.02, true)!;

  it('시험 준비: 썰물 뒤 풀등 높이를 다시 넘는 때가 있다', () => {
    expect(tr).toBeGreaterThan(1.13);
    expect(level(m, tr)).toBeCloseTo(CREST - 0.02, 2);
  });

  it('남은 시간이 실제 초로 나온다(시간 압축 60배: 바다 15분 = 실제 15초)', () => {
    const w = warnInfo(m, tr - 0.25, 60, CREST, true);
    expect(w.secs).toBeCloseTo(15, 1);
    expect(w.seaMinutes).toBe(15);
    expect(w.show).toBe(true);
    expect(w.bucket).toBe(30);
  });

  it('60초 안은 60 단계, 110초 안(물이 드는 중)은 경고만 띄운다', () => {
    const a = warnInfo(m, tr - 0.75, 60, CREST, true);
    expect(a.secs).toBeCloseTo(45, 1);
    expect(a.bucket).toBe(60);
    expect(a.show).toBe(true);
    const b = warnInfo(m, tr - 1.5, 60, CREST, true);
    expect(b.secs).toBeCloseTo(90, 1);
    expect(b.bucket).toBe(99);
    expect(b.show).toBe(true);
  });

  it('110초보다 멀면 경고하지 않는다', () => {
    const w = warnInfo(m, tr - 2.5, 60, CREST, true);
    expect(w.secs).toBeGreaterThan(110);
    expect(w.show).toBe(false);
  });

  it('시간 압축이 30배면 같은 바다 시간이 실제로는 두 배 길다', () => {
    const w = warnInfo(m, tr - 0.5, 30, CREST, true);
    expect(w.secs).toBeCloseTo(60, 1);
    const w120 = warnInfo(m, tr - 0.5, 120, CREST, true);
    expect(w120.secs).toBeCloseTo(15, 1);
  });

  it('물이 빠지는 중에는 30초 안일 때만 띄운다(이미 물이 닿은 자리 포함)', () => {
    // t = 1.13: 물 높이 약 +3.4, 빠지는 중. 땅 높이 0 m는 이미 잠겨 있어 남은 시간 0초.
    const wet = warnInfo(m, 1.13, 60, 0, false);
    expect(wet.secs).toBe(0);
    expect(wet.show).toBe(true);
    // 썰물 바닥 가까이에서 빠지는 중: 풀등까지 오려면 한참 남아 경고 없음
    const tl = nextExtreme(m, 1.13, 'low')!;
    const dry = warnInfo(m, tl - 0.3, 60, CREST, false);
    expect(dry.secs).toBeGreaterThan(30);
    expect(dry.show).toBe(false);
  });

  it('물이 끝내 닿지 않는 높이면 무한대로 보고 경고하지 않는다', () => {
    const w = warnInfo(m, 1.13, 60, 50, true);
    expect(w.secs).toBeGreaterThan(1e8);
    expect(w.show).toBe(false);
  });

  it('경고 문구: 초와 바다 시간을 알려 주고 배로 돌아가라고 한다', () => {
    const w = warnInfo(m, tr - 0.25, 60, CREST, true);
    const html = warnHtml(w);
    expect(html).toContain('<big>물이 돌아옵니다</big>');
    expect(html).toContain('약 15초');
    expect(html).toContain('바다 시간 15분');
    expect(html).toContain('배로 돌아가세요.');
    const long = warnHtml({ secs: 90, seaMinutes: 90, show: true, bucket: 99 });
    expect(long).toContain('바다 시간 1시간 30분');
  });
});

describe('걷는 중 시간 건너뛰기 막기', () => {
  const tl = nextExtreme(m, 1.13, 'low')!;
  const th = nextExtreme(m, tl, 'high')!;

  it('썰물 바닥으로 가는 건 괜찮다(물이 더 빠진다)', () => {
    expect(skipBlocked(m, tl - 0.8, tl, CREST)).toBe(false);
  });

  it('밀물 쪽으로 건너뛰면 물이 서 있는 땅을 넘으므로 막는다', () => {
    expect(skipBlocked(m, tl, th, CREST)).toBe(true);
  });

  it('땅이 물보다 훨씬 높으면(+5 m) 어디로 건너뛰어도 괜찮다', () => {
    expect(skipBlocked(m, tl, th, 5)).toBe(false);
    expect(skipBlocked(m, tl, tl + 100, 5)).toBe(false);
  });

  it('40개 시간 표본 사이의 짧은 만조도 놓치지 않는다', () => {
    const quickPeak = { z0: 0, terms: [{ name: 'test', amp: 1, speed: 7200, phase: 180 }] };
    // 40등분(매 3분)은 저조만 보게 되는 시험 모형. 중간 만조를 검출해야 한다.
    expect(skipBlocked(quickPeak, 0, 2, .9)).toBe(true);
  });

  it('24시간보다 긴 건너뛰기(사리·조금 이동)도 낮은 땅(CREST)에서는 막는다', () => {
    expect(skipBlocked(m, tl, tl + 100, CREST)).toBe(true);
  });
});

describe('화면 글자와 맞춤', () => {
  it('물때 놓침 화면(index.html)의 글이 walk.ts의 문구와 같다', async () => {
    const { readFileSync } = await import('node:fs');
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain(MSG.missedTitle);
    expect(html).toContain(MSG.missedBody);
    expect(html).toContain(MSG.missedButton);
  });
});
