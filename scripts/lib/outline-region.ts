/**
 * 덕적도 권역(개발 계획 07의 R-3)처럼 '규칙으로 놓을 것'이 없는 권역의 윤곽 만들기.
 *   지형 후보(data/geo/raw/terrain/<권역>/candidates.json) → 윤곽 파일(iiv-outline)
 *
 * 자동으로 하는 것(지형 자료에서)
 *   - 섬 윤곽: 후보의 윤곽을 그대로 쓴다. 이름은 두 길로 붙인다: ① 섬 명부의 공식 대표점이 윤곽 안에 든 후보(registryId),
 *     ② 공식 대표점이 없는 섬(유인도 대부분)은 윤곽 안의 한 자리(inside, 권역 m)를 품은 후보. 후보가 엉뚱한 섬이 아닌지 넓이 범위로 한 번 더 본다.
 *   - 봉우리: 후보의 높은 곳. 높이는 대이작도 권역과 같은 규칙((실제 − 나무 12 m) ÷ 3)이다(outline-from-dem.ts의 peakOf).
 * 하지 않는 것
 *   - 모래톱과 바닷길: 위치·열리는 물때·안전 안내는 사람이 사실을 확인한 뒤에 손으로 놓는다(개발 계획 07의 R-4).
 *   - 바다 밑 깊이는 지형 자료에 없어서 모형 값(spec.seabed)을 쓴다.
 * 좌표는 후보와 같은 틀(원점 중심, 동쪽 +x, 남쪽 +z, 실제 m)이다. 이 파일에는 위도·경도가 없다(AGENT_RULES 10).
 * 대이작도 권역(목섬·풀등을 규칙으로 놓는 것)은 outline-from-dem.ts의 buildOutline이 맡는다.
 */
import { validateOutline, type Island, type Outline } from '../../src/world/outline';
import { isSimplePolygon, pointInRing, ringArea, type Pt } from './coast';
import { NOTES_CREDIT, NOTES_PENDING, OutlineBuildError, peakOf, ringGap, toVec } from './outline-from-dem';
import type { CandidatesFile } from './terrain-run';

type Cand = CandidatesFile['islands'][number];

/** 후보를 찾는 길 */
export type FindIsland =
  /** 이 공식 번호의 대표점이 윤곽 안에 든 후보 */
  | { readonly registryId: string }
  /** 이 자리(권역 m)를 품은 후보. 대표점이 없는 섬에 쓴다 */
  | { readonly inside: readonly [number, number] };

export interface RegionIslandSpec {
  /** 윤곽 파일의 섬 id(영문 소문자·붙임표) */
  readonly id: string;
  readonly name: string;
  /** 섬 명부의 공식 번호(카드·해도 제안에서 씀). 명부에 없으면 null */
  readonly registryId: string | null;
  readonly find: FindIsland;
  /** 짝지은 후보의 넓이가 이 범위(㎢)에 들어야 한다: 엉뚱한 후보를 짝지었는지 알아채는 확인 */
  readonly areaKm2: readonly [number, number];
  readonly beachTop: number;
  readonly beachWidth: number;
  readonly coastRise: number;
  readonly roughness: number;
  readonly inland: number;
  /** '④ 바다에서 보는 섬'(사람이 확인하기 전 초안): 장소 파일의 '내리지 않는 구역'에 든다(R-4) */
  readonly viewOnly: boolean;
}

export interface RegionSkip {
  readonly find: FindIsland;
  /** 윤곽에 넣지 않는 이유(보고에 적는다) */
  readonly reason: string;
}

export interface RegionBuildSpec {
  /** 윤곽 파일의 name(권역 이름) */
  readonly name: string;
  readonly seabed: Outline['seabed'];
  readonly islands: readonly RegionIslandSpec[];
  /** 윤곽에 넣지 않는 후보(다른 권역의 섬 등) */
  readonly skip: readonly RegionSkip[];
  /** notes의 끝에 덧붙일 말(이 권역에 없는 것, 모형 값인 것) */
  readonly notesTail: string;
  /** 섬 둘레 사이의 최소 거리(m). 이보다 가까우면 두 섬이 붙은 것으로 보고 멈춘다 */
  readonly minGapM?: number;
}

export interface RegionBuildResult {
  outline: Outline;
  report: string[];
  info: {
    /** 장소 파일에서 쓰는 정보: 바다에서 보는 섬 */
    viewOnlyIds: string[];
    /** 윤곽 섬 id → 후보 번호·명부 번호·넓이 */
    islands: { id: string; name: string; candidate: string; registryId: string | null; areaKm2: number; peaks: number }[];
    /** 윤곽에 넣지 않은 후보와 이유 */
    unused: { candidate: string; areaKm2: number; reason: string }[];
  };
}

const ring = (c: Cand): Pt[] => c.outline.map((p): Pt => [p[0], p[1]]);

function matches(c: Cand, f: FindIsland): boolean {
  if ('registryId' in f) return c.names.some((n) => n.id === f.registryId && n.relation === 'inside');
  return pointInRing(f.inside[0], f.inside[1], ring(c));
}

const describeFind = (f: FindIsland): string => ('registryId' in f ? `공식 번호 ${f.registryId}` : `자리 (${f.inside[0]}, ${f.inside[1]})`);

/** 후보 파일과 권역 설명 → 윤곽. 맞지 않으면 OutlineBuildError(이유가 한국어) */
export function buildRegionOutline(cand: CandidatesFile, spec: RegionBuildSpec): RegionBuildResult {
  const report: string[] = [];
  const used = new Map<string, string>(); // 후보 번호 → 섬 id
  const islands: Island[] = [];
  const rings: { id: string; name: string; points: Pt[] }[] = [];
  const info: RegionBuildResult['info'] = { viewOnlyIds: [], islands: [], unused: [] };

  for (const s of spec.islands) {
    const hits = cand.islands.filter((c) => matches(c, s.find));
    if (hits.length === 0) {
      throw new OutlineBuildError(`${s.name}(${describeFind(s.find)})에 맞는 섬 후보가 없습니다. geo:terrain을 같은 상자·땅 높이로 다시 돌려 보세요(상자나 땅 높이가 달라지면 자리도 달라집니다).`);
    }
    if (hits.length > 1) {
      throw new OutlineBuildError(`${s.name}(${describeFind(s.find)})에 맞는 섬 후보가 ${hits.length}개(${hits.map((h) => h.id).join(', ')})입니다. 자리를 더 좁혀 주세요.`);
    }
    const c = hits[0];
    if (used.has(c.id)) throw new OutlineBuildError(`후보 ${c.id}가 ${used.get(c.id)}와 ${s.id}에 함께 짝지어졌습니다`);
    if (c.clipped) throw new OutlineBuildError(`${s.name}의 윤곽이 상자 가장자리에서 잘렸습니다. --size를 키우거나 권역 원점을 옮겨 다시 돌려 보세요.`);
    if (c.outline.length < 3) throw new OutlineBuildError(`${s.name}의 윤곽 점이 3개보다 적습니다`);
    if (!isSimplePolygon(c.outline)) throw new OutlineBuildError(`${s.name}의 윤곽이 스스로 겹칩니다`);
    const km2 = Math.abs(ringArea(c.outline)) / 1e6;
    if (km2 < s.areaKm2[0] || km2 > s.areaKm2[1]) {
      throw new OutlineBuildError(`${s.name}에 짝지은 후보 ${c.id}의 넓이 ${km2.toFixed(2)} ㎢가 기대 범위(${s.areaKm2[0]} ~ ${s.areaKm2[1]} ㎢) 밖입니다. 엉뚱한 후보일 수 있습니다.`);
    }
    used.set(c.id, s.id);
    rings.push({ id: s.id, name: s.name, points: ring(c) });
    islands.push({
      id: s.id,
      name: s.name,
      outline: c.outline.map(toVec),
      beachTop: s.beachTop,
      beachWidth: s.beachWidth,
      coastRise: s.coastRise,
      roughness: s.roughness,
      inland: s.inland,
      peaks: c.peaks.map(peakOf),
    });
    const tops = c.peaks.map((p) => peakOf(p).height);
    report.push(`${s.name}: 후보 ${c.id}, 점 ${c.outline.length}개, 넓이 ${km2.toFixed(2)} ㎢, 봉우리 ${c.peaks.length}개(최고 ${tops.length ? Math.max(...tops) : 0} 게임 m)${s.viewOnly ? ' [바다에서 보는 섬 초안]' : ''}`);
    if (s.viewOnly) info.viewOnlyIds.push(s.id);
    info.islands.push({ id: s.id, name: s.name, candidate: c.id, registryId: s.registryId, areaKm2: Math.round(km2 * 1000) / 1000, peaks: c.peaks.length });
  }

  // 두 섬이 붙어 있으면 윤곽 하나가 다른 섬의 해변 비탈을 덮는다
  const minGap = spec.minGapM ?? 100;
  for (let a = 0; a < rings.length; a++) {
    for (let b = a + 1; b < rings.length; b++) {
      const g = ringGap(rings[a].points, rings[b].points);
      if (g < minGap) throw new OutlineBuildError(`${rings[a].name}과 ${rings[b].name}의 윤곽이 ${Math.round(g)} m 안으로 가깝습니다(최소 ${minGap} m). 윤곽을 확인하세요.`);
    }
  }

  // 쓰지 않은 후보와 이유
  for (const c of cand.islands) {
    if (used.has(c.id)) continue;
    const km2 = Math.round((Math.abs(ringArea(c.outline)) / 1e6) * 1000) / 1000;
    const sk = spec.skip.find((k) => matches(c, k.find));
    const reason = sk ? sk.reason : c.clipped ? '상자 가장자리에 닿아 윤곽이 잘렸을 수 있어 넣지 않음' : '권역 설명에 없는 후보(이름 없는 작은 섬일 수 있음)';
    info.unused.push({ candidate: c.id, areaKm2: km2, reason });
  }
  for (const u of info.unused) report.push(`넣지 않은 후보 ${u.candidate}(${u.areaKm2} ㎢): ${u.reason}`);

  const outline: Outline = {
    format: 'iiv-outline',
    version: 1,
    name: spec.name,
    size: cand.size,
    seabed: spec.seabed,
    islands,
    sandbars: [],
    notes: NOTES_CREDIT + NOTES_PENDING.replace('{level}', String(cand.level)) + spec.notesTail,
  };
  const errs = validateOutline(outline);
  if (errs.length) throw new OutlineBuildError('만든 윤곽이 형식 검사를 통과하지 못했습니다:\n - ' + errs.join('\n - '));
  return { outline, report, info };
}

// ───────────────────────── 덕적도 권역 ─────────────────────────

const BIG = { beachTop: 2.6, roughness: 0.18, coastRise: 70 } as const;
const SMALL = { beachTop: 2.6, roughness: 0.18 } as const;

/**
 * 덕적도 권역의 섬 표(상자 한 변 16 km, 원점은 대이작도 권역 원점에서 서쪽 11.8 km·북쪽 6.5 km, 땅 높이 3 m 기준).
 * 덕적도·소야도·문갑도는 공식 대표점이 없어 윤곽 안의 한 자리(가장 높은 봉우리 자리)로 찾는다.
 * 그 자리는 이 상자·땅 높이로 만든 후보에서 잰 값이다(상자나 땅 높이를 바꾸면 보고가 "맞는 후보가 없다"고 알린다).
 * 해변 폭(beachWidth)은 덕적도·소야도 사이 해협(해안 사이 약 430 m)이 사리 썰물(−4 m)에도 물 2 m 넘게 남도록 320 m로 둔다.
 * 두 섬의 해변 비탈이 겹치는 만큼 해협 바닥이 얕아지는데, 420 m·360 m로 두면 썰물 때 해협이 드러나 두 섬이 걸어서 이어진다.
 */
export const DEOKJEOK_ISLANDS: readonly RegionIslandSpec[] = [
  { id: 'deokjeokdo', name: '덕적도', registryId: '287201008', find: { inside: [-2810, -2520] }, areaKm2: [18, 26], ...BIG, beachWidth: 320, inland: 4, viewOnly: false },
  { id: 'soyado', name: '소야도', registryId: '287201009', find: { inside: [3210, 940] }, areaKm2: [2.5, 4], ...BIG, beachWidth: 320, inland: 4, viewOnly: false },
  { id: 'mungapdo', name: '문갑도', registryId: '287201010', find: { inside: [-3650, 5600] }, areaKm2: [3, 4.5], ...BIG, beachWidth: 320, inland: 4, viewOnly: true },
  { id: 'seonmido', name: '선미도', registryId: '인천-옹진-10-14', find: { registryId: '인천-옹진-10-14' }, areaKm2: [1.2, 2.2], ...SMALL, coastRise: 60, beachWidth: 280, inland: 4, viewOnly: true },
  { id: 'meokdo', name: '먹도', registryId: '인천-옹진-09-16', find: { registryId: '인천-옹진-09-16' }, areaKm2: [0.15, 0.4], ...SMALL, coastRise: 50, beachWidth: 220, inland: 4, viewOnly: true },
];

export const DEOKJEOK_SPEC: RegionBuildSpec = {
  name: '덕적도 권역',
  // 바다 밑 깊이는 모형 값(대이작도 권역과 같은 깊이, 무늬만 다르게)
  seabed: { depth: -9.2, noise: 1.1, noiseScale: 1100, noiseOffset: [11.7, -3.1] },
  islands: DEOKJEOK_ISLANDS,
  skip: [
    { find: { registryId: '인천-옹진-09-17' }, reason: '벌안(벌도)은 대이작도 권역의 섬이라 이 권역에는 넣지 않음' },
    { find: { inside: [7220, 4760] }, reason: '소이작도(대이작도 권역의 섬)의 서쪽 끝이 상자 동쪽 가장자리에 걸려 넣지 않음' },
  ],
  notesTail:
    '이 권역에는 지형 자료에서 딴 섬(덕적도, 소야도, 문갑도, 선미도, 먹도)만 있고 모래톱과 바닷길은 아직 없다(소야도 바닷길은 위치와 열리는 물때를 사람이 확인한 뒤 손으로 만든다). ' +
    '바다 밑 깊이는 모형 값이다. 측량 좌표와 지도 그림은 쓰지 않았다.',
};
