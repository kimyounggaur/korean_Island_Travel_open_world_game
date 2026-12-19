/**
 * 이웃 김포 네 섬의 관찰 자료. 공식 위치 승인과 이야기 검토를 분리한다.
 * 인천 명부·방문 판정에는 연결하지 않는다. geo:neighbors의 결과만 읽는다.
 */
import storyData from './neighbor-islands.json';
import chartData from './neighbor-chart.json';
import sourceData from './neighbor-sources.json';

export const NEIGHBOR_IDS = ['gp-buraedo', 'gp-yudo', 'gp-dokdo', 'gp-baengmado'] as const;
export type NeighborId = (typeof NEIGHBOR_IDS)[number];
export type Topic = 'bridge' | 'bird' | 'name' | 'future';
export type Layer = 'base' | 'record';
export type Review = 'pending' | 'approved' | 'hold';

export const NEIGHBOR_TOPICS: Readonly<Record<Topic, string>> = {
  bridge: '다리 계획', bird: '생태 조사', name: '지명 기록', future: '강변 구상',
};
const topicById: Readonly<Record<NeighborId, Topic>> = {
  'gp-buraedo': 'bridge', 'gp-yudo': 'bird', 'gp-dokdo': 'name', 'gp-baengmado': 'future',
};

export interface EditorialReview {
  id: NeighborId;
  story: Review;
  point: Review;
  pointSourceKey: string | null;
  reuseChecked: boolean;
  reviewedMonth: string | null;
}

export interface NeighborStory {
  id: NeighborId;
  label: string;
  regionLabel: string;
  aliases: string[];
  keywords: string[];
  topic: Topic;
  grade: 5;
  action: 'observe';
  question: string;
  prompt: string;
  answer: string;
  baseAlt: string;
  recordAlt: string;
  artKey: Topic;
  sourceIds: string[];
}

export interface NeighborSource {
  id: string;
  institution: string;
  title: string;
  publishedMonth: string | null;
  reviewedMonth: string;
  evidence: 'plan' | 'survey' | 'name' | 'statement';
}

export interface NeighborChartFile {
  format: 'iiv-neighbor-chart';
  version: 1;
  unit: 'game-m';
  islands: Array<{ id: NeighborId; x: number; z: number }>;
}

export type NeighborItem = NeighborStory & { at: readonly [number, number] | null };
export const EMPTY_NEIGHBOR_CHART: NeighborChartFile = { format: 'iiv-neighbor-chart', version: 1, unit: 'game-m', islands: [] };

const STORY_KEYS = 'id label regionLabel aliases keywords topic grade action question prompt answer baseAlt recordAlt artKey sourceIds'.split(' ');
const SOURCE_KEYS = 'id institution title publishedMonth reviewedMonth evidence'.split(' ');
const REVIEW_KEYS = 'id story point pointSourceKey reuseChecked reviewedMonth'.split(' ');
const CHART_KEYS = 'format version unit islands'.split(' ');
const POINT_KEYS = 'id x z'.split(' ');
const validObject = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o);
const exactKeys = (o: Record<string, unknown>, keys: string[]) => Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
export const isNeighborId = (id: unknown): id is NeighborId => (NEIGHBOR_IDS as readonly unknown[]).includes(id);
const isReview = (v: unknown): v is Review => v === 'pending' || v === 'approved' || v === 'hold';
const isMonth = (s: unknown): s is string => typeof s === 'string' && /^\d{4}년 (?:[1-9]|1[0-2])월$/.test(s);
const isSourceId = (s: unknown): s is string => typeof s === 'string' && /^[A-Z][1-9]\d*$/.test(s);
const evidenceByTopic: Readonly<Record<Topic, NeighborSource['evidence']>> = {
  bridge: 'plan', bird: 'survey', name: 'name', future: 'statement',
};
const sourced = (story: NeighborStory, byId: ReadonlyMap<string, NeighborSource>): boolean =>
  story.sourceIds.every((id) => byId.get(id)?.evidence === evidenceByTopic[story.topic]);

// 오류에는 원자료 값이나 알 수 없는 필드명을 넣지 않는다.
const notPublic = /data\/geo\/raw|(?:위도|경도|latitude|longitude|lat|lon)\s*[:=]\s*[-+]?\d|https?:\/\/|\b20\d{2}[-./]\s?\d{1,2}[-./]\s?\d{1,2}\b|\b20\d{2}\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일|(?<!\d)20[2-9]\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?!\d)|\b\d+\.\d{3,}\b|지번|필지|<|\r|\n/i;
const safeText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && !notPublic.test(v);
const strings = (a: unknown): a is string[] => Array.isArray(a) && a.length > 0 && a.every(safeText) && a.length === new Set(a).size;
const tagId = (o: Record<string, unknown>, fallback: string) => isNeighborId(o.id) ? o.id : fallback;

export function validateNeighborStories(json: unknown): string[] {
  if (!Array.isArray(json)) return ['김포 이야기는 목록이어야 합니다'];
  const errors: string[] = [];
  const seen = new Set<NeighborId>();
  json.forEach((o: unknown, i) => {
    if (!validObject(o)) return void errors.push(`이야기 ${i + 1}: 객체가 필요합니다`);
    const tag = tagId(o, `이야기 ${i + 1}`);
    if (!exactKeys(o, STORY_KEYS)) errors.push(`${tag}: 이야기 항목이 올바르지 않습니다`);
    if (!isNeighborId(o.id)) errors.push(`${tag}: ID가 올바르지 않습니다`);
    else {
      if (seen.has(o.id)) errors.push(`${tag}: ID가 겹칩니다`);
      seen.add(o.id);
      if (o.topic !== topicById[o.id] || o.artKey !== o.topic) errors.push(`${tag}: 이야기와 그림 주제가 맞지 않습니다`);
    }
    if (o.grade !== 5 || o.action !== 'observe') errors.push(`${tag}: 해도 관찰 자료만 허용합니다`);
    for (const k of ['label', 'regionLabel', 'question', 'prompt', 'answer', 'baseAlt', 'recordAlt'])
      if (!safeText(o[k])) errors.push(`${tag}: ${k} 문안이 올바르지 않습니다`);
    for (const k of ['aliases', 'keywords']) if (!strings(o[k])) errors.push(`${tag}: ${k} 목록이 올바르지 않습니다`);
    if (!strings(o.sourceIds) || !o.sourceIds.every(isSourceId)) errors.push(`${tag}: 출처 목록이 올바르지 않습니다`);
  });
  return errors;
}

export function validateNeighborSources(json: unknown): string[] {
  if (!Array.isArray(json)) return ['김포 출처는 목록이어야 합니다'];
  const errors: string[] = [];
  const ids = new Set<string>();
  json.forEach((o: unknown, i) => {
    const tag = `출처 ${i + 1}`;
    if (!validObject(o)) return void errors.push(`${tag}: 객체가 필요합니다`);
    if (!exactKeys(o, SOURCE_KEYS)) errors.push(`${tag}: 출처 항목이 올바르지 않습니다`);
    if (!isSourceId(o.id)) errors.push(`${tag}: ID가 올바르지 않습니다`);
    else {
      if (ids.has(o.id)) errors.push(`${tag}: ID가 겹칩니다`);
      ids.add(o.id);
    }
    if (!safeText(o.institution) || !safeText(o.title)) errors.push(`${tag}: 기관·자료명이 올바르지 않습니다`);
    if (!(o.publishedMonth === null || isMonth(o.publishedMonth)) || !isMonth(o.reviewedMonth)) errors.push(`${tag}: 연·월이 올바르지 않습니다`);
    if (!(['plan','survey','name','statement'] as readonly unknown[]).includes(o.evidence)) errors.push(`${tag}: 자료 종류가 올바르지 않습니다`);
  });
  return errors;
}

export function validateNeighborChart(json: unknown, stories?: readonly NeighborStory[]): string[] {
  if (!validObject(json)) return ['김포 해도 위치 파일이 객체가 아닙니다'];
  const errors: string[] = [];
  if (!exactKeys(json, CHART_KEYS) || json.format !== 'iiv-neighbor-chart' || json.version !== 1 || json.unit !== 'game-m')
    errors.push('김포 해도 위치 파일의 형식 또는 단위가 다릅니다');
  if (!Array.isArray(json.islands)) return [...errors, '김포 해도 위치는 목록이어야 합니다'];
  const ids = new Set<NeighborId>();
  const allowed = stories && new Set(stories.map((s) => s.id));
  json.islands.forEach((o: unknown, i: number) => {
    if (!validObject(o)) return void errors.push(`위치 ${i + 1}: 객체가 필요합니다`);
    const tag = tagId(o, `위치 ${i + 1}`);
    if (!exactKeys(o, POINT_KEYS)) errors.push(`${tag}: 위치는 ID와 게임 m 정수만 허용합니다`);
    if (!isNeighborId(o.id) || (allowed && !allowed.has(o.id))) errors.push(`${tag}: 이야기 없는 위치입니다`);
    else {
      if (ids.has(o.id)) errors.push(`${tag}: 위치 ID가 겹칩니다`);
      ids.add(o.id);
    }
    for (const k of ['x','z']) if (typeof o[k] !== 'number' || !Number.isSafeInteger(o[k]) || Math.abs(o[k]) > 100000)
      errors.push(`${tag}: ${k}는 게임 m 범위 안의 정수여야 합니다`);
  });
  return errors;
}

/** 제작 장부 검사는 개발 도구에서만 쓴다. 검토 상태를 런타임 데이터로 만들지 않는다. */
export function validateEditorialReviews(json: unknown, stories: readonly NeighborStory[]): string[] {
  if (!Array.isArray(json)) return ['김포 검토 장부는 목록이어야 합니다'];
  const errors: string[] = [];
  const ids = new Set<NeighborId>();
  const storyIds = new Set(stories.map((s) => s.id));
  json.forEach((o: unknown, i) => {
    if (!validObject(o)) return void errors.push(`검토 ${i + 1}: 객체가 필요합니다`);
    const tag = tagId(o, `검토 ${i + 1}`);
    if (!exactKeys(o, REVIEW_KEYS)) errors.push(`${tag}: 검토 항목이 올바르지 않습니다`);
    if (!isNeighborId(o.id) || !storyIds.has(o.id)) errors.push(`${tag}: 이야기 없는 검토입니다`);
    else {
      if (ids.has(o.id)) errors.push(`${tag}: 검토 ID가 겹칩니다`);
      ids.add(o.id);
    }
    if (!isReview(o.story) || !isReview(o.point)) errors.push(`${tag}: 검토 상태가 올바르지 않습니다`);
    if (typeof o.reuseChecked !== 'boolean') errors.push(`${tag}: 이용 조건 검토의 값이 올바르지 않습니다`);
    const keyOk = typeof o.pointSourceKey === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(o.pointSourceKey);
    if (o.pointSourceKey !== null && !keyOk) errors.push(`${tag}: 위치 근거 코드를 확인하세요`);
    if (o.reviewedMonth !== null && !isMonth(o.reviewedMonth)) errors.push(`${tag}: 검토 연·월이 올바르지 않습니다`);
    if ((o.story === 'approved' || o.point === 'approved') && !isMonth(o.reviewedMonth)) errors.push(`${tag}: 승인 시점을 확인하세요`);
    if (o.point === 'approved' && (!keyOk || o.reuseChecked !== true)) errors.push(`${tag}: 승인 위치의 근거·이용 조건을 확인하세요`);
  });
  for (const id of storyIds) if (!ids.has(id)) errors.push(`${id}: 검토가 없습니다`);
  return errors;
}

export function validateNeighbors(stories: unknown, chart: unknown, sources: unknown): string[] {
  const storyErrors = validateNeighborStories(stories);
  const sourceErrors = validateNeighborSources(sources);
  const errors = [...storyErrors, ...sourceErrors];
  const validStories = storyErrors.length ? undefined : stories as NeighborStory[];
  if (validStories && !sourceErrors.length) {
    const byId = new Map((sources as NeighborSource[]).map((s) => [s.id, s]));
    for (const story of validStories) {
      if (!sourced(story, byId)) errors.push(`${story.id}: 연결할 출처가 없거나 주제가 다릅니다`);
    }
  }
  errors.push(...validateNeighborChart(chart, validStories));
  return errors;
}

/** 위치가 손상돼도 검토된 이야기는 목록으로 읽을 수 있다. */
export function loadNeighbors(stories: unknown = storyData, chart: unknown = chartData, sources: unknown = sourceData): readonly NeighborItem[] {
  if (validateNeighborStories(stories).length || validateNeighborSources(sources).length) return [];
  const byId = new Map((sources as NeighborSource[]).map((s) => [s.id, s]));
  const validStories = (stories as NeighborStory[]).filter((s) => sourced(s, byId));
  const acceptedChart = validateNeighborChart(chart, validStories).length ? EMPTY_NEIGHBOR_CHART : chart as NeighborChartFile;
  const points = new Map(acceptedChart.islands.map((p) => [p.id, [p.x, p.z] as const]));
  // 공개 파일의 정렬은 ID 순으로 유지하지만 사용자 흐름은 구상의 네 이야기 순서를 따른다.
  return NEIGHBOR_IDS.flatMap((id) => {
    const story = validStories.find((s) => s.id === id);
    return story ? [{...story, at: points.get(id) ?? null}] : [];
  });
}

/** 기능을 꺼도 기존 인천 데이터와 저장 자료는 바꾸지 않는다. */
export const enableGimpoObservation = import.meta.env?.VITE_GIMPO_OBSERVATION !== '0';
export const neighbors: readonly NeighborItem[] = enableGimpoObservation ? loadNeighbors() : [];
export const neighborSources: readonly NeighborSource[] =
  enableGimpoObservation && !validateNeighborSources(sourceData).length ? sourceData as NeighborSource[] : [];
export const getNeighbor = (id: string): NeighborItem | undefined => neighbors.find((s) => s.id === id);
