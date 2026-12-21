/** 문갑도 창작 장소명 및 정원 판정 안내. 실제 시설의 명칭이나 위치를 뜻하지 않는다. */
export const MUNGAP_LAYOUT_T = {
  pier: '문갑도 시험 잔교',
  spaces: {
    pier: '선착장', fork: '해당화 꽃길', plaza: '마을 광장',
    seeds: '꽃씨 상점', workshop: '옹기 공방', privateGarden: '나만의 정원',
    homes: '주민 주택가', sharedGarden: '공동정원', cafe: '바다 벤치 카페',
    pines: '해송 숲길', secretGarden: '숲 너머 정원', lookout: '언덕 전망대',
  },
  gardenFailure: {
    invalid: '배치 값을 확인해 주세요.', limit: '배치할 수 있는 물건은 최대 40개예요.',
    path: '길을 비워 주세요.', bounds: '정원 안에 놓아 주세요.', slope: '한쪽 다리가 떠요.',
    wet: '마른 곳에 놓아 주세요.', overlap: '다른 물건이 있어요.', access: '일어설 곳이나 가는 길이 없어요.',
    parent: '받침이나 연결할 자리를 확인해 주세요.',
  },
} as const;
