/**
 * 섬 카드의 고정 내용: 이름, 접근 등급, 안전·보호 문구, 해양경찰 요령 요지.
 * 이 내용은 설계 문서(구상 발전안 7-1·5장 규칙 4, 프롬프트 설계서 단계 9)가 정한 것이라 사람이 정한 글이다.
 * 관광공사에서 받은 소개·볼거리·사진은 src/data/islands.json에 따로 두고, 이 파일에는 섞지 않는다.
 */

export type Grade = 1 | 2 | 3 | 4 | 5 | 6;

/** 접근 등급 ①~⑥(구상 발전안 7-1). 이 게임에서 카드가 되는 곳은 ①과 ③뿐이다. */
export const GRADE: Record<Grade, { mark: string; name: string; text: string }> = {
  1: { mark: '①', name: '걷는 섬', text: '선착장에 대고 탐방 구역을 걷습니다.' },
  2: { mark: '②', name: '내리는 곳만', text: '선착장이나 해변 한 곳에만 내립니다.' },
  3: { mark: '③', name: '물때에 걷는 곳', text: '썰물에만 걸을 수 있습니다. 물때를 읽는 일이 곧 안전입니다.' },
  4: { mark: '④', name: '바다에서 보는 섬', text: '배로 다가가 보기만 합니다. 내리지 않습니다.' },
  5: { mark: '⑤', name: '멀리서만 보는 섬', text: '일정한 거리 안으로 들어가지 않고 멀리서 봅니다.' },
  6: { mark: '⑥', name: '그리지 않는 것', text: '자연 지형만 두고 시설은 그리지 않습니다.' },
};

export type CardId = 'daeijak' | 'soijak' | 'seungbong' | 'pul-deung' | 'mokseom-road';
export type CardKind = 'island' | 'tideway';

export interface CardFacts {
  id: CardId;
  name: string;
  kind: CardKind;
  grade: Grade;
  /** 관광공사 검색에 쓰는 낱말(받기 스크립트용). 섬 이름, 대표 지명 */
  keywords: string[];
  /** 이 카드에 붙는 안전·보호 문구의 키 */
  notes: Array<'protect' | 'tide' | 'coast'>;
  /**
   * 인천 섬 목록의 공식 ID(src/data/island-registry.json, src/data/island-portal.json의 키).
   * 목섬 바닷길 카드는 목섬(무인도서)의 행을 쓴다. 풀등은 섬 목록에 없는 모래톱이라 null.
   */
  registryId: string | null;
}

export const CARD_IDS: readonly CardId[] = ['daeijak', 'soijak', 'seungbong', 'pul-deung', 'mokseom-road'];

export const isCardId = (v: unknown): v is CardId => typeof v === 'string' && (CARD_IDS as readonly string[]).includes(v);

export const FACTS: Record<CardId, CardFacts> = {
  daeijak: { id: 'daeijak', name: '대이작도', kind: 'island', grade: 1, keywords: ['대이작도', '풀등'], notes: ['protect'], registryId: '287201019' },
  soijak: { id: 'soijak', name: '소이작도', kind: 'island', grade: 1, keywords: ['소이작도'], notes: [], registryId: '287201020' },
  seungbong: { id: 'seungbong', name: '승봉도', kind: 'island', grade: 1, keywords: ['승봉도'], notes: [], registryId: '287201021' },
  'pul-deung': { id: 'pul-deung', name: '풀등', kind: 'tideway', grade: 3, keywords: ['풀등'], notes: ['protect', 'tide', 'coast'], registryId: null },
  'mokseom-road': { id: 'mokseom-road', name: '목섬 바닷길', kind: 'tideway', grade: 3, keywords: ['목섬'], notes: ['tide', 'coast'], registryId: '인천-옹진-26-05' },
};

/** 안전·보호 문구(프롬프트 설계서 단계 9의 4번과 구상 발전안 5장 규칙 4의 요지) */
export const NOTES = {
  protect: '풀등 일대는 해양보호구역입니다. 생물과 모래를 가져가지 마세요.',
  tide: '풀등은 썰물 때만 드러납니다. 물때를 확인하고, 안개가 끼면 일행과 떨어지지 마세요.',
  tideRoad: '목섬 바닷길은 썰물 때만 드러납니다. 물때를 확인하고, 안개가 끼면 일행과 떨어지지 마세요.',
  coast: [
    '들어가기 전에 물때를 확인하고 알람을 맞춥니다.',
    '혼자 가지 않습니다.',
    '출입금지 구역에 들어가지 않습니다.',
  ],
  coastTitle: '해양경찰의 갯벌 사고 예방 요령(요지)',
  coastFast: '밀물은 어른의 걸음보다 훨씬 빠르게 들어옵니다.',
} as const;

export const tideNote = (id: CardId): string => (id === 'mokseom-road' ? NOTES.tideRoad : NOTES.tide);

/** 모든 카드에 붙는 문구 */
export const REAL_DIFF = '게임의 섬 모양, 물때, 거리는 실제와 다릅니다. 실제 방문은 여객선 시간표, 물때표, 현장 안내를 따르세요.';

/** 관광공사 자료를 아직 받지 않았을 때 카드의 소개 자리에 쓰는 글 */
export const EMPTY_TOUR = '관광공사의 관광정보를 아직 받지 않아 소개와 사진을 비워 두었습니다.';

/** 공공누리 제1유형 사진의 출처 표시(공공누리 이용 조건: 출처 표시, 후원·특수 관계로 오인하게 하는 표시 금지) */
export const PHOTO_CREDIT = '사진: 한국관광공사 · 공공누리 제1유형';

export const TOUR_SOURCE = '한국관광공사, 국문 관광정보 서비스';
