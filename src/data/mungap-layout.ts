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

/** Fictional village life and expanded land interaction copy. */
export const MUNGAP_VILLAGE_LIFE_T={
 people:{
  kkotnim:{name:'꽃님 할머니',message:'어느 집 앞에 놓으면 좋을까요?'},
  dodam:{name:'도담',message:'같은 물결도 빛에 따라 달라져요.'},
  bomi:{name:'봄이',message:'이쪽 골목으로도 한 줄 이어 볼까요?'},
  yeoul:{name:'여울',message:'오늘은 어느 쪽에 앉을래요?'},
  chorok:{name:'초록',message:'조금 물러서면 손님이 보일 거예요.'},
  duri:{name:'두리',message:'꼬리를 흔들고 걸음을 기다려요.'},
  moka:{name:'모카',message:'화분 곁에서 기지개를 켜요.'},
},
 activities:{
  kkotnim:['화단 물 주기','개인 정원 손질','광장 그늘에서 쉬기','모종 나누기','화단 살피기','집에서 쉬기'],
  dodam:['물레 준비','옹기 만들기','주민과 인사','완성품 검사','공방 정리','공방 카드 남기기'],
  bomi:['모종대 정리','이름표 세우기','공동정원 살피기','꽃다발 건네기','꽃길 살피기','씨앗함에 쪽지 남기기'],
  yeoul:['탁자 닦기','카페에서 차 내기','바다 벤치에서 쉬기','전시 꽃병 옮기기','야외 탁자 정리','명패와 쪽지 남기기'],
  chorok:['길 청소','솔숲 점검','가지 묶기','새집 살피기','등불 안내','집에서 쉬기'],
  duri:['광장 산책','이웃 기다리기','낮잠','짧은 산책','집 앞 산책','잠들기'],
  moka:['창틀 기지개','화분 옆 관찰','낮잠','화분 곁에서 앉기','방석에서 쉬기','잠들기'],
 },
 land:{
  benchHint:' 벤치에서 가상 카페 전시도 살펴보세요.',
  seedsTitle:'가상 꽃씨 상점 · 열두 가지 꽃',
  seedsHint:'꽃의 색과 모양을 고른 뒤 모종을 심어 보세요.',
  plazaTitle:'가상 마을 광장 · 이웃과 계절',
  plazaHint:'마을 게시판, 공동정원, 주민 선물과 계절 축제를 살펴보세요.',
  gardenTitle:'가상 나만의 정원 · 꾸미기',
  gardenHint:'가구를 놓고 꽃을 가꾸며 비워 둔 안길을 살펴보세요.',
 },
 reply:'전에 보내 준 선물의 답례가 도착했어요. 해당 자리에서 확인해 보세요.',
 firstWork:'먼저 작은 화분을 만들어 봐요. 꽃씨 상점에서 모종을 고를 수 있어요.',
} as const;
