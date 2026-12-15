import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIT_SET_30_DAYS } from './constituents';
import { PROTOTYPE_MODEL, level, nextExtreme } from './model';
import type { TideFile } from './tide-file';

/**
 * 2단계 결과(src/data/tide.json) 검사.
 * 파일이 없으면(공공데이터포털 인증키로 npm run tide:fetch → tide:fit 를 아직 안 돌린 상태) 시안의 두 성분 모형을 그대로 쓰므로,
 * 그때는 "파일이 없어도 게임이 쓸 모형이 있다"까지만 확인한다.
 */
const path = 'src/data/tide.json';
const has = existsSync(path);

describe('물때 자료(src/data/tide.json)', () => {
  it.skipIf(has)('파일이 아직 없으면 시안의 두 성분 모형이 대신 쓰인다', () => {
    expect(PROTOTYPE_MODEL.terms.map((t) => t.name)).toEqual(['M2', 'S2']);
    expect(level(PROTOTYPE_MODEL, 0)).toBeCloseTo(4.03, 6);
  });

  describe.skipIf(!has)('파일이 있을 때', () => {
    const f = (has ? JSON.parse(readFileSync(path, 'utf8')) : null) as TideFile;
    it('형식', () => {
      expect(f.format).toBe('iiv-tide');
      expect(f.version).toBe(1);
      expect(f.source.length).toBeGreaterThan(5);
    });
    it('성분 7개(M2, S2, N2, K1, O1, M4, MS4)', () => {
      expect(f.model.terms.map((t) => t.name)).toEqual(FIT_SET_30_DAYS);
    });
    it('맞춤 차이 제곱평균 15 cm 이내', () => {
      expect(f.rms).toBeLessThanOrEqual(0.15);
    });
    it('시작 시각은 아침 7시', () => {
      const hour = (((f.start + f.clockOffset) % 24) + 24) % 24;
      expect(hour).toBeCloseTo(7, 3);
    });
    it('하루 두 번의 썰물 높이가 서로 다르다(일조부등)', () => {
      const a = nextExtreme(f.model, f.start, 'low')!;
      const b = nextExtreme(f.model, a + 1, 'low')!;
      expect(Math.abs(level(f.model, a) - level(f.model, b))).toBeGreaterThan(0.03);
    });
    it('실제 날짜가 들어 있지 않다(배포물에 들어가는 파일)', () => {
      expect(readFileSync(path, 'utf8')).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    });
  });
});
