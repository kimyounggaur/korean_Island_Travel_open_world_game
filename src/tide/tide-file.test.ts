import { describe, expect, it } from 'vitest';
import { hourOfISO, makeTideFile, type TideSeries } from './tide-file';
import { level, springNeap, term, type TideModel } from './model';

const truth: TideModel = {
  z0: 0,
  terms: [term('M2', 2.9, 20), term('S2', 1.1, 60), term('N2', 0.55, 350), term('K1', 0.4, 300), term('O1', 0.3, 250), term('M4', 0.08, 90), term('MS4', 0.05, 140)],
};

function makeSeries(days: number): TideSeries {
  const values: number[] = [];
  for (let m = 0; m < days * 24 * 60; m += 10) values.push(level(truth, m / 60));
  return { format: 'iiv-tide-series', version: 1, source: '시험용 합성 자료', startISO: '2027-04-01T00:00:00+09:00', intervalMin: 10, values };
}

describe('물때 파일 만들기', () => {
  it('30일 시계열에서 물때 파일을 만든다', () => {
    const f = makeTideFile(makeSeries(30));
    expect(f.format).toBe('iiv-tide');
    expect(f.rms).toBeLessThan(0.01);
    expect(f.model.terms.map((c) => c.name)).toEqual(['M2', 'S2', 'N2', 'K1', 'O1', 'M4', 'MS4']);
    expect(f.fittedFrom.count).toBe(30 * 144);
  });
  it('만든 파일에 실제 날짜가 들어 있지 않다(배포물에 들어가는 파일이라서)', () => {
    const f = makeTideFile(makeSeries(30));
    expect(JSON.stringify(f)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(Object.keys(f)).not.toContain('createdAt');
  });
  it('시작 시각은 사리 무렵 날의 아침 7시', () => {
    const f = makeTideFile(makeSeries(30));
    const hour = (((f.start + f.clockOffset) % 24) + 24) % 24;
    expect(hour).toBeCloseTo(7, 6);
    expect(springNeap(f.model, f.start)!.daysFromSpring).toBeLessThan(1.2);
  });
  it('시각 읽기', () => {
    expect(hourOfISO('2027-04-01T06:30:00+09:00')).toBeCloseTo(6.5, 9);
    expect(() => hourOfISO('2027-04-01')).toThrow();
  });
});
