/**
 * 섬 카드에 들어가는 관광공사 자료(src/data/islands.json)의 형식과 검사.
 * 이 파일은 `npm run tour:fetch`가 받은 원문을 정리해 만든다(scripts/fetch-tour.ts). 손으로 고치지 않는다.
 * 검사가 지키는 것:
 *  - 사진은 공공누리 제1유형(kogl: 1)만, 주소는 https. 사진을 내려받아 다시 올리지 않는다(API가 준 주소를 그대로 쓴다).
 *  - 볼거리는 관광지(12)·문화시설(14)·축제행사(15)·레포츠(28)만. 숙박(32)·음식점(39)·쇼핑(38)은 넣지 않는다.
 *  - 실제 좌표와 실제 날짜(연-월-일)가 없다. 기준일은 '2026년 12월'처럼 연·월만 적는다.
 */
import { CARD_IDS, type CardId } from './island-facts';
import raw from './islands.json';

export const SIGHT_TYPES = [12, 14, 15, 28] as const;
export type SightType = (typeof SIGHT_TYPES)[number];

export interface Sight {
  name: string;
  /** 관광타입 ID(12 관광지, 14 문화시설, 15 축제공연행사, 28 레포츠) */
  type: SightType;
}

export interface Photo {
  /** API가 준 사진 주소(https). 다시 올리지 않고 그대로 쓴다 */
  url: string;
  /** 공공누리 유형. 1만 허용 */
  kogl: 1;
  /** 사진 설명(없어도 됨) */
  title?: string;
}

export interface IslandData {
  /** 소개 2~3문장(비어 있으면 아직 받지 않은 것) */
  intro: string[];
  /** 볼거리 3~5개(비어 있으면 아직 받지 않은 것) */
  sights: Sight[];
  photo: Photo | null;
}

export interface IslandsFile {
  format: 'iiv-islands';
  version: 1;
  /** 자료 기준일('2026년 12월'). 아직 받지 않았으면 null */
  asOf: string | null;
  islands: Record<CardId, IslandData>;
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** 검사: 문제 문장 목록(비어 있으면 통과) */
export function validateIslands(j: unknown): string[] {
  const e: string[] = [];
  const o = j as Partial<IslandsFile> | null;
  if (!o || typeof o !== 'object') return ['섬 자료가 객체가 아닙니다'];
  if (o.format !== 'iiv-islands') e.push('format은 "iiv-islands"여야 합니다');
  if (o.version !== 1) e.push('version은 1이어야 합니다');
  const hasData = !!o.islands && Object.values(o.islands).some((d) => d && (d.intro?.length || d.sights?.length || d.photo));
  if (o.asOf === null || o.asOf === undefined) {
    if (hasData) e.push('자료가 들어 있는데 asOf(기준일)가 없습니다');
  } else if (typeof o.asOf !== 'string' || !/^\d{4}년 \d{1,2}월$/.test(o.asOf)) {
    e.push('asOf는 "YYYY년 M월"처럼 연·월만 적어야 합니다(실제 날짜 전체를 쓰지 않습니다)');
  }
  const isl = o.islands as Record<string, IslandData> | undefined;
  if (!isl || typeof isl !== 'object') return [...e, 'islands가 객체가 아닙니다'];
  for (const k of Object.keys(isl)) if (!(CARD_IDS as readonly string[]).includes(k)) e.push(`알 수 없는 섬 id입니다: ${k}`);
  for (const id of CARD_IDS) {
    const d = isl[id];
    const tag = `islands.${id}`;
    if (!d || typeof d !== 'object') {
      e.push(`${tag}가 없습니다`);
      continue;
    }
    if (!Array.isArray(d.intro) || d.intro.length > 3 || !d.intro.every((s) => isStr(s) && s.length <= 160)) e.push(`${tag}.intro는 160자 이하 문장 3개 이하의 목록이어야 합니다`);
    if (!Array.isArray(d.sights) || d.sights.length > 5) e.push(`${tag}.sights는 5개 이하의 목록이어야 합니다`);
    else
      d.sights.forEach((s, i) => {
        if (!s || !isStr(s.name) || s.name.length > 40) e.push(`${tag}.sights[${i}].name이 비었거나 40자를 넘습니다`);
        if (!s || !(SIGHT_TYPES as readonly number[]).includes(s.type)) e.push(`${tag}.sights[${i}].type은 12·14·15·28 중 하나여야 합니다(숙박·음식점·쇼핑은 넣지 않습니다)`);
      });
    if (d.photo !== null && d.photo !== undefined) {
      const p = d.photo;
      if (!isStr(p.url) || !/^https:\/\/[^\s]+$/.test(p.url)) e.push(`${tag}.photo.url은 https 주소여야 합니다`);
      if (p.kogl !== 1) e.push(`${tag}.photo.kogl은 1(공공누리 제1유형)이어야 합니다`);
      if (p.title !== undefined && !isStr(p.title)) e.push(`${tag}.photo.title이 문자열이 아닙니다`);
    }
  }
  const text = JSON.stringify(j);
  if (/\d{4}-\d{2}-\d{2}/.test(text)) e.push('실제 날짜(연-월-일)가 들어 있습니다');
  if (/"(mapx|mapy|mapX|mapY|lat|lng|lon|latitude|longitude)"/.test(text)) e.push('실제 좌표 항목이 들어 있습니다');
  return e;
}

/** 번들에 들어 있는 섬 자료. 형식이 틀리면 비어 있는 자료로 대신한다(카드는 고정 내용만 보인다). */
export function loadIslands(json: unknown = raw): IslandsFile {
  const errs = validateIslands(json);
  if (errs.length === 0) return json as IslandsFile;
  console.warn('섬 자료에 문제가 있어 쓰지 않습니다:', errs);
  const empty = {} as Record<CardId, IslandData>;
  for (const id of CARD_IDS) empty[id] = { intro: [], sights: [], photo: null };
  return { format: 'iiv-islands', version: 1, asOf: null, islands: empty };
}
