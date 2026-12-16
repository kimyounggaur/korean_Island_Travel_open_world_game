import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FACTS } from './island-facts';
import { loadPortal, portalFor, validatePortal, type PortalFile } from './island-portal';

const shipped = (): PortalFile => JSON.parse(readFileSync('src/data/island-portal.json', 'utf8')) as PortalFile;

describe('섬포털 섬정보(사실만)', () => {
  it('저장소의 파일이 검사를 통과하고, 세 섬의 공식 ID로 적혀 있다', () => {
    const p = shipped();
    expect(validatePortal(p)).toEqual([]);
    expect(Object.keys(p.islands).sort()).toEqual([FACTS.daeijak.registryId, FACTS.soijak.registryId, FACTS.seungbong.registryId].sort());
    expect(loadPortal(p)).toEqual(p);
  });

  it('승봉도 면적은 다른 자료와 맞지 않아 확인 전까지 비워 둔다(설계 05의 2-3)', () => {
    const p = shipped();
    expect(p.islands[FACTS.seungbong.registryId!].areaKm2).toBeNull();
    expect(p.islands[FACTS.daeijak.registryId!].areaKm2).toBe(2.59);
  });

  it('기준 시점은 연·월만, 숙박·식당·전화번호 같은 편의시설 정보는 없다', () => {
    const text = readFileSync('src/data/island-portal.json', 'utf8');
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(text).not.toMatch(/\d{4}\.\s?\d{1,2}\.\s?\d{1,2}/);
    expect(text).not.toMatch(/펜션|민박|식당|횟집|\d{2,4}-\d{3,4}-\d{4}/);
    for (const f of Object.values(shipped().islands)) if (f.population) expect(f.population.asOf).toMatch(/^\d{4}년 \d{1,2}월$/);
  });

  it('잘못된 값은 막는다', () => {
    const p = shipped();
    const bad = (o: unknown) => validatePortal(o).join(' ');
    expect(bad({ ...p, checked: '2026-12-16' })).toContain('연·월만');
    expect(bad({ ...p, islands: { a: { areaKm2: -1, population: null, bridge: null } } })).toContain('areaKm2');
    expect(bad({ ...p, islands: { a: { areaKm2: null, population: { count: 1.5, asOf: '2022년 4월' }, bridge: null } } })).toContain('정수');
    expect(bad({ ...p, islands: { a: { areaKm2: null, population: { count: 1, asOf: '2022.4.' } , bridge: null } } })).toContain('population.asOf');
    expect(bad({ ...p, islands: { a: { areaKm2: null, population: null, bridge: '다리' } } })).toContain('bridge');
    expect(loadPortal({ format: 'x' })).toBeNull();
  });

  it('카드에 짝지은 사실을 찾는다', () => {
    const p = shipped();
    expect(portalFor(p, 'daeijak')?.population?.count).toBe(278);
    expect(portalFor(p, 'pul-deung')).toBeNull();
    expect(portalFor(p, 'mokseom-road')).toBeNull(); // 목섬은 섬포털 섬 페이지가 없다
    expect(portalFor(null, 'daeijak')).toBeNull();
  });
});
