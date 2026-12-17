/**
 * 인천 전체 해도의 섬 자리(src/data/incheon-chart.json): 공식 대표점을 '지금 바다' 한가운데가 (0, 0)인 게임 m로 바꾼 것.
 * `npm run geo:chart`가 data/geo/raw/에서 만든다(scripts/geo-chart.ts). 손으로 고치지 않는다.
 * 지키는 것:
 *  - 실제 위도·경도와 실제 원점은 넣지 않는다. 값은 반올림한 정수 게임 m뿐이다(AGENT_RULES 10).
 *  - 좌표는 게임 안의 좌표와 같은 틀이다: 동쪽이 +x, 남쪽이 +z, '지금 바다'(지형 자료)의 한가운데가 원점.
 *  - 대표점이 없는 섬은 자리를 두지 않고 해도의 목록에만 둔다. 다만 지형 자료(윤곽 파일)를 딴 섬(덕적도·소야도·문갑도)은
 *    AI가 윤곽 안에서 대략 정한 '제안 자리'를 두고, 항목에 p: true를 붙여 공식 대표점과 구별한다(사람이 확인하기 전, 개발 계획 07의 R-3).
 */
import type { RegistryFile } from './island-registry';
import raw from './incheon-chart.json';

export interface ChartIsland {
  /** 명부의 공식 ID */
  id: string;
  /** 게임 m(정수) */
  x: number;
  z: number;
  /**
   * true면 공식 대표점이 아니라 지형 자료로 AI가 대략 정한 '제안 자리'다(명부에서 대표점이 없다고 한 섬에만 둔다).
   * 공식 대표점이면 이 항목이 없다.
   */
  p?: true;
}

export interface ChartFile {
  format: 'iiv-incheon-chart';
  version: 1;
  unit: 'game-m';
  islands: ChartIsland[];
}

/** 이 값(게임 m)을 넘는 자리는 틀린 것으로 본다. 인천 전체는 이 안에 들어온다(실제로는 400 km) */
export const CHART_LIMIT = 100000;

export const EMPTY_CHART: ChartFile = { format: 'iiv-incheon-chart', version: 1, unit: 'game-m', islands: [] };

/** 공식 대표점이 아니라 지형 자료로 정한 제안 자리인가 */
export const isProposal = (s: Pick<ChartIsland, 'p'>): boolean => s.p === true;

/** 검사: 문제 문장 목록(비어 있으면 통과). 명부를 함께 주면 명부와의 짝도 본다 */
export function validateChart(j: unknown, reg?: RegistryFile): string[] {
  const e: string[] = [];
  const o = j as Partial<ChartFile> | null;
  if (!o || typeof o !== 'object') return ['해도 자리 파일이 객체가 아닙니다'];
  if (o.format !== 'iiv-incheon-chart') e.push('format은 "iiv-incheon-chart"여야 합니다');
  if (o.version !== 1) e.push('version은 1이어야 합니다');
  if (o.unit !== 'game-m') e.push('unit은 "game-m"이어야 합니다');
  if (!Array.isArray(o.islands)) return [...e, 'islands가 목록이 아닙니다'];
  const ids = new Set<string>();
  o.islands.forEach((s, i) => {
    const tag = `islands[${i}]`;
    if (!s || typeof s !== 'object') {
      e.push(`${tag}가 객체가 아닙니다`);
      return;
    }
    const keys = Object.keys(s).sort().join(',');
    if (keys !== 'id,x,z' && keys !== 'id,p,x,z') e.push(`${tag}에는 id, x, z만 둡니다(지형 자료로 정한 제안 자리만 p를 더해 id, p, x, z). 지금: ${keys}`);
    else if ('p' in s && s.p !== true) e.push(`${tag}.p는 true여야 합니다(제안 자리가 아니면 p를 두지 않습니다)`);
    if (typeof s.id !== 'string' || s.id.trim() === '') e.push(`${tag}.id가 비었습니다`);
    else if (ids.has(s.id)) e.push(`${tag}.id가 겹칩니다: ${s.id}`);
    else ids.add(s.id);
    for (const k of ['x', 'z'] as const) {
      const v = s[k];
      if (!Number.isInteger(v)) e.push(`${tag}.${k}는 정수(게임 m)여야 합니다`);
      else if (Math.abs(v) > CHART_LIMIT) e.push(`${tag}.${k}가 범위(±${CHART_LIMIT})를 벗어났습니다`);
    }
  });
  const text = JSON.stringify(j);
  if (/\d{4}-\d{2}-\d{2}/.test(text) || /\d{4}\.\s?\d{1,2}\.\s?\d{1,2}/.test(text)) e.push('실제 날짜(연-월-일)가 들어 있습니다');
  if (/"(lat|lng|lon|latitude|longitude|위도|경도)"\s*:/i.test(text)) e.push('위도·경도 항목이 들어 있습니다');
  if (/\d+\.\d{4,}/.test(text)) e.push('좌표처럼 보이는 숫자(소수점 아래 4자리 이상)가 들어 있습니다');
  if (reg) {
    const byId = new Map(reg.islands.map((s) => [s.id, s]));
    const proposed = new Set(o.islands.filter((s) => s && typeof s === 'object' && isProposal(s)).map((s) => s.id));
    for (const id of ids) {
      const s = byId.get(id);
      if (!s) e.push(`명부에 없는 섬입니다: ${id}`);
      else if (s.hasPoint && proposed.has(id)) e.push(`공식 대표점이 있는 섬에는 제안 표시(p)를 둘 수 없습니다: ${id}`);
      else if (!s.hasPoint && !proposed.has(id)) e.push(`명부에서 대표점이 없다고 한 섬에 자리가 있습니다: ${id}(지형 자료로 정한 제안 자리라면 p: true를 붙입니다)`);
    }
    for (const s of reg.islands) if (s.hasPoint && !ids.has(s.id)) e.push(`대표점이 있는 섬의 자리가 빠졌습니다: ${s.id}`);
  }
  return e;
}

/** 번들에 들어 있는 해도 자리. 형식이 틀리면 빈 자리로 대신한다(해도에는 점 없이 목록만 보인다). */
export function loadChart(reg?: RegistryFile, json: unknown = raw): ChartFile {
  const errs = validateChart(json, reg);
  if (errs.length === 0) return json as ChartFile;
  console.warn('인천 해도 자리에 문제가 있어 쓰지 않습니다:', errs);
  return EMPTY_CHART;
}
