import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARD_IDS, FACTS } from './island-facts';
import { EMPTY_REGISTRY, countByGrade, loadRegistry, registryFor, validateRegistry, type RegistryFile, type RegistryIsland } from './island-registry';

const isl = (o: Partial<RegistryIsland> = {}): RegistryIsland => ({
  id: '287201019',
  name: '대이작도',
  people: '유인',
  sigungu: '옹진군',
  eupmyeon: null,
  mgmt: null,
  linked: '미연결',
  ferry: '운항',
  region: null,
  grade: 1,
  why: 'game',
  reviewed: false,
  hasPoint: true,
  ...o,
});
const file = (islands: RegistryIsland[], asOf: string | null = '2026년 12월'): RegistryFile => ({ format: 'iiv-island-registry', version: 1, asOf, islands });

describe('섬 명부 형식', () => {
  it('저장소의 명부 파일이 검사를 통과한다(아직 만들지 않았으면 빈 명부)', () => {
    const j = JSON.parse(readFileSync('src/data/island-registry.json', 'utf8'));
    expect(validateRegistry(j)).toEqual([]);
    expect(loadRegistry(j)).toEqual(j);
  });

  it('바른 명부는 통과', () => {
    expect(validateRegistry(file([isl(), isl({ id: '인천-옹진-26-05', name: '목섬', people: '무인', mgmt: '미지정', linked: null, ferry: null, grade: 3 })]))).toEqual([]);
    expect(validateRegistry(file([], null))).toEqual([]);
  });

  it('실제 좌표·실제 날짜·잘못된 값은 막는다', () => {
    const bad = (o: unknown) => validateRegistry(o).join(' ');
    expect(bad({ ...file([isl()]), islands: [{ ...isl(), lat: 1 }] })).toContain('좌표 항목');
    expect(bad(file([isl({ name: '시험 1.23456' })]))).toContain('소수점 아래 4자리');
    expect(bad(file([isl({ ferry: '2026-12-16 운항' })]))).toContain('실제 날짜');
    expect(bad(file([isl()], '2026-12'))).toContain('연·월만');
    expect(bad(file([isl()], null))).toContain('asOf');
    expect(bad(file([isl(), isl()]))).toContain('겹칩니다');
    expect(bad(file([isl({ grade: 7 as never })]))).toContain('grade');
    expect(bad(file([isl({ why: 'guess' as never })]))).toContain('why');
    expect(bad(file([isl({ mgmt: '준보전' })]))).toContain('유인도에는 관리유형');
    expect(bad(file([isl({ people: '사람' as never })]))).toContain("'유인' 또는 '무인'");
    expect(bad(null)).toContain('객체가 아닙니다');
  });

  it('형식이 틀리면 빈 명부로 대신한다', () => {
    expect(loadRegistry({ format: 'x' })).toEqual(EMPTY_REGISTRY);
  });
});

describe('카드와 명부의 짝', () => {
  it('세 섬과 목섬 바닷길은 공식 ID에 짝이 있고, 풀등은 섬 목록에 없다', () => {
    expect(FACTS['pul-deung'].registryId).toBeNull();
    const ids = CARD_IDS.map((id) => FACTS[id].registryId).filter((x): x is string => x !== null);
    expect(ids).toEqual(['287201019', '287201020', '287201021', '인천-옹진-26-05']);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('명부에서 카드의 행을 찾는다', () => {
    const reg = file([isl(), isl({ id: '인천-옹진-26-05', name: '목섬', people: '무인', mgmt: '미지정', linked: null, ferry: null, grade: 3 })]);
    expect(registryFor(reg, 'daeijak')?.name).toBe('대이작도');
    expect(registryFor(reg, 'mokseom-road')?.name).toBe('목섬');
    expect(registryFor(reg, 'soijak')).toBeNull();
    expect(registryFor(reg, 'pul-deung')).toBeNull();
    expect(registryFor(EMPTY_REGISTRY, 'daeijak')).toBeNull();
  });

  it('등급별 섬 수', () => {
    expect(countByGrade(file([isl(), isl({ id: 'b', grade: 4 }), isl({ id: 'c', grade: 4 })]))).toEqual({ 1: 1, 2: 0, 3: 0, 4: 2, 5: 0, 6: 0 });
  });
});

// 저장소의 실제 명부(npm run geo:registry로 만든 것). 사람이 검수해 등급을 바꿔도 깨지지 않도록 '짜임새'만 본다.
describe('저장소의 실제 명부(만든 경우)', () => {
  const real = loadRegistry(JSON.parse(readFileSync('src/data/island-registry.json', 'utf8')));
  const made = real.islands.length > 0;

  it.skipIf(!made)('197곳(유인 40, 무인 157), 공식 ID가 겹치지 않고, 대표점이 있는 섬은 165곳', () => {
    expect(real.islands).toHaveLength(197);
    expect(new Set(real.islands.map((i) => i.id)).size).toBe(197);
    expect(real.islands.filter((i) => i.people === '유인')).toHaveLength(40);
    expect(real.islands.filter((i) => i.people === '무인')).toHaveLength(157);
    expect(real.islands.filter((i) => i.hasPoint)).toHaveLength(165);
  });

  it.skipIf(!made)('카드의 섬이 모두 들어 있고, 등급은 게임에서 정했거나 사람이 고친 것이다', () => {
    for (const id of CARD_IDS) {
      if (FACTS[id].registryId === null) continue;
      const r = registryFor(real, id);
      expect(r, id).not.toBeNull();
      expect(['game', 'human'], id).toContain(r?.why);
    }
    // 아직 검수 전이면 게임에서 정한 등급 그대로
    for (const id of CARD_IDS) {
      const r = registryFor(real, id);
      if (r && r.why === 'game') expect(r.grade, id).toBe(FACTS[id].grade);
    }
  });

  it.skipIf(!made)('모든 섬에 등급과 근거가 있고, 6등급(그리지 않는 곳)은 사람이 정한 곳에만 있다', () => {
    for (const i of real.islands) {
      expect([1, 2, 3, 4, 5, 6], i.name).toContain(i.grade);
      if (i.grade === 6) expect(i.why, i.name).toBe('human');
    }
  });
});
