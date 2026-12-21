import { describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import {
  getNeighbor, neighbors, neighborSources, NEIGHBOR_IDS,
  loadNeighbors, validateNeighborChart, validateNeighbors, validateEditorialReviews,
  type EditorialReview, type NeighborStory, type NeighborSource,
} from './neighbors';
import { loadRegistry } from './island-registry';
import { loadChart } from './incheon-chart';
import { generateNeighborFiles, readNeighborPoints, stringifyNeighborFile } from '../../scripts/geo-neighbors';
import { unproject } from '../../scripts/lib/chart';
import sampleChart from '../../tests/fixtures/gimpo/chart.json';
import publishedStories from './neighbor-islands.json';
import publishedSources from './neighbor-sources.json';
import publishedChart from './neighbor-chart.json';

const normalizeLf = (s: string) => s.replace(/\r\n/g, '\n');

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
const stories = readJson<NeighborStory[]>('data/geo/gimpo-stories.json');
const sources = readJson<NeighborSource[]>('data/geo/gimpo-sources.json');
const reviews = readJson<EditorialReview[]>('data/geo/gimpo-review.json');
const sampleOrigin = { lat: 36, lon: 126 }; // 연습용 값이며 김포 섬의 위치가 아니다.
const sampleCsv = '섬_ID,위도,경도,근거코드\ngp-buraedo,36,126,SAMPLE\n';
const toPending = (r: EditorialReview): EditorialReview => ({ ...r, point: 'pending', pointSourceKey: null, reuseChecked: false });
const pendingReviews = reviews.map(toPending);

function withApproval(id = 'gp-buraedo'): EditorialReview[] {
  return pendingReviews.map((r) => r.id === id ? { ...r, point: 'approved', pointSourceKey: 'SAMPLE', reuseChecked: true } : r);
}

describe('김포 공개 자료의 경계', () => {
  it('기존 인천 명부와 해도는 기존 집계를 유지한다', () => {
    const reg = loadRegistry();
    const chart = loadChart(reg);
    expect(reg.islands).toHaveLength(197);
    expect(reg.islands.filter((r) => r.hasPoint)).toHaveLength(165);
    expect(chart.islands.filter((r) => r.p)).toHaveLength(3);
    expect(reg.islands.length - chart.islands.length).toBe(29);
    expect(reg.islands.some((s) => s.id.startsWith('gp-'))).toBe(false);
    expect(chart.islands.some((s) => s.id.startsWith('gp-'))).toBe(false);
  });

  it('실제 배포 후보 파일을 검토 장부와 대조한다. 원자료를 읽지 않는다', () => {
    // 좌표의 원자료는 CI와 일반 사용자 환경에서 접근할 수 없다.
    // 이야기·출처의 공개 범위를 정확하게 비교하고 위치 ID는 승인 장부와 짝을 본다.
    expect(validateNeighbors(publishedStories, publishedChart, publishedSources)).toEqual([]);
    expect(validateEditorialReviews(reviews, stories)).toEqual([]);
    const expected = generateNeighborFiles({ stories, sources, reviews: pendingReviews });
    expect(normalizeLf(readFileSync('src/data/neighbor-islands.json', 'utf8'))).toBe(stringifyNeighborFile(expected['neighbor-islands.json']));
    expect(normalizeLf(readFileSync('src/data/neighbor-sources.json', 'utf8'))).toBe(stringifyNeighborFile(expected['neighbor-sources.json']));
    const approvedIds = reviews.filter((r) => r.story === 'approved' && r.point === 'approved').map((r) => r.id).sort();
    expect(publishedChart.islands.map((p: { id: string }) => p.id)).toEqual(approvedIds);
    expect(normalizeLf(readFileSync('src/data/neighbor-chart.json', 'utf8'))).toBe(stringifyNeighborFile(publishedChart));
  });

  it('목록의 순서를 유지하고 김포의 방문·이동용 데이터나 임시 위치가 없다', () => {
    const items = loadNeighbors();
    expect(items.map((s) => s.id)).toEqual(NEIGHBOR_IDS);
    expect(items.every((s) => s.grade === 5 && s.action === 'observe')).toBe(true);
    expect(items.filter((s) => s.at).map((s) => s.id).sort()).toEqual(
      reviews.filter((r) => r.story === 'approved' && r.point === 'approved').map((r) => r.id).sort());
    expect(getNeighbor('missing-id')).toBeUndefined();
    expect(neighbors.every((s) => s.sourceIds.every((id) => neighborSources.some((r) => r.id === id)))).toBe(true);
  });

  it('시안 전용 위치는 운영 데이터 파일에 참조되지 않는다', () => {
    const data = readFileSync('src/data/neighbors.ts', 'utf8');
    expect(data).not.toMatch(/import[^;]*(?:tests\/fixtures|gimpo-stories|gimpo-review|raw\/gimpo)/);
    const ledger = readJson<EditorialReview[]>('data/geo/gimpo-review.json');
    if (ledger.every((r) => r.point !== 'approved')) expect(publishedChart.islands).toEqual([]);
    expect(existsSync('tests/fixtures/gimpo/chart.json')).toBe(true);
  });

  it('기능을 끈 빌드에서 공개 카드나 자료를 주지 않는다', async () => {
    vi.stubEnv('VITE_GIMPO_OBSERVATION', '0');
    try {
      vi.resetModules();
      const disabled = await import('./neighbors');
      expect(disabled.enableGimpoObservation).toBe(false);
      expect(disabled.neighbors).toEqual([]);
      expect(disabled.neighborSources).toEqual([]);
      expect(disabled.getNeighbor('gp-dokdo')).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});

describe('김포 위치 자료 검증', () => {
  for (let mask = 0; mask < 16; mask++) {
    it(`네 점의 부분집합 ${mask}: 있는 점만 연결한다`, () => {
      const islands = sampleChart.islands.filter((_, i) => mask & (1 << i));
      const projection = { ...sampleChart, islands };
      expect(validateNeighbors(stories, projection, sources)).toEqual([]);
      const items = loadNeighbors(stories, projection, sources);
      expect(items).toHaveLength(4);
      for (const item of items) {
        const pt = islands.find((p) => p.id === item.id);
        expect(item.at).toEqual(pt ? [pt.x, pt.z] : null);
      }
    });
  }

  it.each([
    { id: 'not-gimpo', x: 0, z: 1 },
    { id: 'gp-buraedo', x: Infinity, z: 1 },
    { id: 'gp-buraedo', x: 1.5, z: 0 },
    { id: 'gp-buraedo', x: 100001, z: 1 },
    { id: 'gp-buraedo', x: 1, z: 2, lat: 3 },
    { id: 'gp-buraedo', x: 1, z: 2, position: 'unapproved' },
  ])('손상 위치는 숨긴다: %j', (island) => {
    const bad = { ...sampleChart, islands: [island] };
    expect(validateNeighborChart(bad, stories).length).toBeGreaterThan(0);
    expect(loadNeighbors(stories, bad, sources).map((s) => s.at)).toEqual([null, null, null, null]);
  });

  it('단위가 다르거나 점 ID가 겹치면 지도점 없이 목록으로 읽는다', () => {
    const wrongUnit = {...sampleChart, unit: 'degrees'};
    const duplicate = {...sampleChart, islands: [...sampleChart.islands, sampleChart.islands[0]]};
    for (const bad of [wrongUnit, duplicate, null]) {
      expect(validateNeighborChart(bad, stories).length).toBeGreaterThan(0);
      expect(loadNeighbors(stories, bad, sources).every((s) => s.at === null)).toBe(true);
    }
  });

  it('이야기를 보류하면 지도에 해당 점을 허용하지 않는다', () => {
    const available = stories.filter((s) => s.id !== 'gp-yudo');
    expect(validateNeighborChart(sampleChart, available).join(' ')).toContain('gp-yudo');
    expect(loadNeighbors(available, sampleChart, sources)).toHaveLength(3);
  });
});

describe('검토 장부 기반 공개 파일 생성', () => {
  it('현재 자료와 점 0개를 원자료 없이 반복해서 똑같이 생성한다', () => {
    const input = { stories, sources, reviews: pendingReviews };
    const a = generateNeighborFiles(input);
    const b = generateNeighborFiles(input);
    expect(a).toEqual(b);
    expect(a['neighbor-islands.json']).toHaveLength(4);
    expect(a['neighbor-chart.json'].islands).toEqual([]);
  });

  it('이야기 하나를 보류하면 그 이야기와 위치·전용 출처를 제외한다', () => {
    const hold = withApproval('gp-dokdo').map((r): EditorialReview => r.id === 'gp-dokdo' ? {...r, story: 'hold'} : r);
    const result = generateNeighborFiles({stories, sources, reviews:hold});
    expect(result['neighbor-islands.json'].map((s) => s.id)).not.toContain('gp-dokdo');
    expect(result['neighbor-sources.json'].map((s) => s.id)).not.toContain('D1');
    expect(result['neighbor-sources.json'].map((s) => s.id)).not.toContain('D2');
    expect(result['neighbor-chart.json'].islands).toEqual([]);
  });

  it('서로 다른 검토 상태는 조회할 위치 수만 바꾼다', () => {
    const result = generateNeighborFiles({
      stories, sources, reviews: withApproval(), pointCsv: sampleCsv, origin: sampleOrigin, scale: 0.25,
    });
    expect(result['neighbor-chart.json'].islands).toEqual([{ id: 'gp-buraedo', x: 0, z: 0 }]);
    expect(result['neighbor-islands.json']).toHaveLength(4);
  });

  it('원점에서 동쪽과 북쪽으로 떨어진 연습 위치를 기존 축척으로 한 번 변환한다', () => {
    const real = unproject({ x: 1200, z: -400 }, sampleOrigin);
    const pointCsv = `섬_ID,위도,경도,근거코드\ngp-buraedo,${real.lat},${real.lon},SAMPLE\n`;
    const out = generateNeighborFiles({stories, sources, reviews:withApproval(), pointCsv, origin:sampleOrigin, scale:0.25});
    expect(out['neighbor-chart.json'].islands).toEqual([{id:'gp-buraedo', x:300, z:-100}]);
  });

  it('승인 위치인데 원자료가 없거나 손상되면 생성 실패한다', () => {
    const input = {stories, sources, reviews: withApproval(), origin: sampleOrigin, scale: 0.25};
    expect(() => generateNeighborFiles(input)).toThrow('원자료');
    expect(() => generateNeighborFiles({...input, pointCsv: 'wrong'})).toThrow('머리줄');
    expect(() => generateNeighborFiles({...input, pointCsv: sampleCsv, origin: null})).toThrow('원점');
    expect(() => generateNeighborFiles({...input, pointCsv: sampleCsv, scale: Infinity})).toThrow('배율');
    expect(() => generateNeighborFiles({...input, pointCsv: sampleCsv.replace('SAMPLE', 'OTHER')})).toThrow('근거');
  });

  it('위치 승인에는 근거 코드와 이용 조건 확인이 모두 필요하다', () => {
    const noProof = withApproval().map((r) => r.id === 'gp-buraedo' ? {...r, pointSourceKey:null} : r);
    const notChecked = withApproval().map((r) => r.id === 'gp-buraedo' ? {...r, reuseChecked:false} : r);
    expect(validateEditorialReviews(noProof, stories).join(' ')).toContain('근거');
    expect(validateEditorialReviews(notChecked, stories).join(' ')).toContain('이용 조건');
  });

  it('위치 원자료 오류가 값이나 임의 식별자를 로그에 드러내지 않는다', () => {
    const bad = 'PRIVATE_RAW_VALUE';
    const raw = sampleCsv.replace('36,126', bad + ',0');
    expect(() => readNeighborPoints(raw)).toThrow('2번째 줄');
    try { readNeighborPoints(raw); } catch (error) { expect(String(error)).not.toContain(bad); }
    expect(() => readNeighborPoints(sampleCsv + sampleCsv.split('\n')[1] + '\n')).toThrow('겹칩니다');
  });

  it.each([
    (s: NeighborStory) => ({...s, answer:''}),
    (s: NeighborStory) => ({...s, baseAlt:null}),
    (s: NeighborStory) => ({...s, grade:1}),
    (s: NeighborStory) => ({...s, action:'land'}),
    (s: NeighborStory) => ({...s, sourceIds:['ZZ1']}),
    (s: NeighborStory) => ({...s, sourceIds:['D1']}),
    (s: NeighborStory) => ({...s, detail:'https://example.invalid'}),
    (s: NeighborStory) => ({...s, label:'2026년 12월 19일'}),
    (s: NeighborStory) => ({...s, prompt:'36.12345'}),
    (s: NeighborStory) => ({...s, regionLabel:'지번 9'}),
  ])('문안 오류를 발견하면 공개 파일을 생성하지 않는다', (mutate) => {
    const bad = [mutate(stories[0]), ...stories.slice(1)];
    expect(() => generateNeighborFiles({ stories:bad, sources, reviews })).toThrow();
  });

  it('출처가 없거나 중복되거나 연·월을 벗어날 때 생성하지 않는다', () => {
    const input = { stories, reviews };
    expect(() => generateNeighborFiles({...input, sources:sources.slice(1)})).toThrow('출처');
    expect(() => generateNeighborFiles({...input, sources:[...sources, sources[0]]})).toThrow('겹칩니다');
    expect(() => generateNeighborFiles({...input, sources:[{...sources[0], publishedMonth:'2026년 13월'}, ...sources.slice(1)]})).toThrow('연·월');
    expect(() => generateNeighborFiles({...input, stories:[stories[0], ...stories], sources})).toThrow('겹칩니다');
  });

  it('네 이야기가 모두 보류면 공개할 카드·자료·위치를 만들지 않는다', () => {
    const hold: EditorialReview[] = reviews.map((r) => ({ ...r, story: 'hold' }));
    const out = generateNeighborFiles({stories,sources,reviews:hold});
    expect(out['neighbor-islands.json']).toEqual([]);
    expect(out['neighbor-sources.json']).toEqual([]);
    expect(out['neighbor-chart.json'].islands).toEqual([]);
  });
});
