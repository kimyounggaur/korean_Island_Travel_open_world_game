/**
 * 섬 카드의 '섬 정보' 가운데 인천 섬포털 섬정보에서 옮긴 사실(면적, 인구, 연륙 여부). src/data/island-portal.json
 * 섬포털 섬 페이지는 "공공누리 제1유형 : 출처표시" 조건이다. 사실만 옮기고, 소개 글·사진·편의시설(숙박·식당)은 옮기지 않는다(설계 05의 2-3).
 * 손으로 적는 파일이다: AI가 페이지를 읽고 적고, 사람이 확인한다. 페이지를 읽은 날은 docs/자료출처장부.md에 적고, 이 파일에는 연·월만 둔다.
 * 키는 인천 섬 목록의 공식 ID다(src/data/island-registry.ts와 같은 키).
 */
import raw from './island-portal.json';
import { YEAR_MONTH } from './island-registry';
import { FACTS, type CardId } from './island-facts';

export interface PortalFacts {
  /** 면적(㎢). 다른 자료와 맞지 않아 확인 중이면 null */
  areaKm2: number | null;
  /** 인구와 그 기준(연·월) */
  population: { count: number; asOf: string } | null;
  /** 연륙 여부(섬포털 표기) */
  bridge: '연륙' | '비연륙' | null;
}

export interface PortalFile {
  format: 'iiv-island-portal';
  version: 1;
  /** 페이지를 확인한 때(연·월) */
  checked: string;
  islands: Record<string, PortalFacts>;
  /** 사람이 볼 메모(화면에는 나오지 않음) */
  notes?: string;
}

const BRIDGE = ['연륙', '비연륙'] as const;

export function validatePortal(j: unknown): string[] {
  const e: string[] = [];
  const o = j as Partial<PortalFile> | null;
  if (!o || typeof o !== 'object') return ['섬포털 자료가 객체가 아닙니다'];
  if (o.format !== 'iiv-island-portal') e.push('format은 "iiv-island-portal"이어야 합니다');
  if (o.version !== 1) e.push('version은 1이어야 합니다');
  if (typeof o.checked !== 'string' || !YEAR_MONTH.test(o.checked)) e.push('checked는 "YYYY년 M월"처럼 연·월만 적어야 합니다');
  if (!o.islands || typeof o.islands !== 'object') return [...e, 'islands가 객체가 아닙니다'];
  for (const [id, f] of Object.entries(o.islands)) {
    const tag = `islands.${id}`;
    if (!f || typeof f !== 'object') {
      e.push(`${tag}가 객체가 아닙니다`);
      continue;
    }
    if (f.areaKm2 !== null && !(typeof f.areaKm2 === 'number' && f.areaKm2 > 0 && f.areaKm2 < 500)) e.push(`${tag}.areaKm2는 0~500 사이의 숫자이거나 null이어야 합니다`);
    if (f.population !== null) {
      const p = f.population;
      if (!p || !Number.isInteger(p.count) || p.count < 0) e.push(`${tag}.population.count는 0 이상의 정수여야 합니다`);
      if (!p || typeof p.asOf !== 'string' || !YEAR_MONTH.test(p.asOf)) e.push(`${tag}.population.asOf는 "YYYY년 M월"이어야 합니다`);
    }
    if (f.bridge !== null && !(BRIDGE as readonly unknown[]).includes(f.bridge)) e.push(`${tag}.bridge는 '연륙', '비연륙' 또는 null이어야 합니다`);
  }
  const text = JSON.stringify(j);
  if (/\d{4}-\d{2}-\d{2}/.test(text)) e.push('실제 날짜(연-월-일)가 들어 있습니다');
  if (/\d+\.\d{4,}/.test(text)) e.push('좌표처럼 보이는 숫자(소수점 아래 4자리 이상)가 들어 있습니다');
  return e;
}

/** 번들에 들어 있는 섬포털 사실. 형식이 틀리면 null(카드의 해당 줄만 빠진다). */
export function loadPortal(json: unknown = raw): PortalFile | null {
  const errs = validatePortal(json);
  if (errs.length === 0) return json as PortalFile;
  console.warn('섬포털 자료에 문제가 있어 쓰지 않습니다:', errs);
  return null;
}

/** 카드에 짝지은 섬포털 사실(없으면 null) */
export function portalFor(p: PortalFile | null, id: CardId): PortalFacts | null {
  const rid = FACTS[id].registryId;
  return p && rid !== null ? (p.islands[rid] ?? null) : null;
}
