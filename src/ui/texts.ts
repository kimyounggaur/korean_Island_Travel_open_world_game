/**
 * 화면에 꼭 있어야 하는 고지와 출처 문구를 한곳에 둔다(AGENT_RULES 11·15, 상세 설계서 6장, 제작 계획 4-4).
 * 시작 화면(index.html), 정보 화면(src/ui/about.ts), 섬 카드(src/data/island-facts.ts)가 같은 글을 쓰는지 시험이 확인한다.
 */
/**
 * Copernicus DEM 이용 조건(6(b))이 정한 출처 문구. 자료를 바꾸거나 다듬어 쓸 때 영어 원문 그대로 적는다.
 * 문구의 연도(2010-2014, 2018)는 저작권 표시일 뿐 게임의 날짜가 아니다(texts.test.ts가 이 문구만 날짜 점검에서 뺀다).
 */
export const DEM_CREDIT_EN =
  'produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved';

export const TEXTS = {
  /** 시작 화면과 정보 화면 */
  nonProfit: '개인이 만든 비영리 게임입니다. 등장하는 기관의 공식 콘텐츠가 아닙니다.',
  noSponsor: '어떤 기관의 후원이나 보증을 받은 것이 아닙니다.',
  realDiff: '게임의 섬, 물때, 거리는 실제와 다릅니다. 실제 방문은 물때표와 현장 안내를 따르세요.',
  model: '섬은 실제를 닮게 만든 모형이며 측량 자료가 아닙니다.',
  /** 정보 화면의 '실제와 다릅니다' 문단 끝(항구 상세 설계서 8-4) */
  harbor: '방파제, 등대, 대합실은 모양과 자리를 줄여 넣은 것이라 실제 시설과 다릅니다.',
  privacy: '이 게임에는 결제, 광고, 로그인이 없고 개인정보를 모으지 않습니다. 항해록의 도장과 사진, 설정은 이 기기 안에만 저장됩니다.',

  /** 자료 출처(docs/자료출처장부.md의 '화면에 적을 출처 문구') */
  tideReal: '국립해양조사원, TideBED 예측 조위(공공누리 제1유형)를 바탕으로 게임용으로 다시 계산함',
  tideModel: '지금의 물때는 연습용 모형입니다. 실제 예측 자료를 반영하면 이곳에 출처가 적힙니다.',
  tour: '한국관광공사, 국문 관광정보 서비스(이용허락 범위 제한 없음). 사진은 공공누리 제1유형',
  tourEmpty: '섬 카드의 소개와 사진은 한국관광공사 국문 관광정보 서비스에서 받아 채웁니다. 아직 받지 않아 비어 있습니다.',
  islands: '섬의 크기와 위치 관계는 한국학중앙연구원 한국민족문화대백과(대이작도, 소이작도, 승봉도 항목)의 설명을 참고했습니다.',
  /** 섬 카드의 '섬 정보'(src/data/island-portal.json): 사실만 옮김 */
  portal: '인천 섬포털 섬정보(인천관광공사, 공공누리 제1유형): 섬 카드의 면적, 인구, 연륙 여부',
  /** 섬 명부(src/data/island-registry.json). 명부를 만든 뒤에만 정보 화면에 적는다 */
  registry: '인천 섬포털 「인천 섬 목록」(공공누리 제1유형): 섬 카드의 유인·무인, 관리유형, 육지 연결, 여객선',
  /** 섬 윤곽과 높이를 딴 지형 자료(Copernicus DEM, GLO-30). 이용 조건 6(b): 바꾸거나 다듬은 자료를 쓸 때의 출처 문구라서 영어 원문을 그대로 적는다 */
  dem: `섬의 윤곽과 높이는 유럽 코페르니쿠스 지형 자료(Copernicus DEM, 30 m 칸)에서 딴 값을 게임용으로 줄이고 고친 것입니다. ${DEM_CREDIT_EN}`,
  /** 같은 이용 조건 6(c): 이 문장은 번역해서 적어도 된다 */
  demNotice: '코페르니쿠스 사업을 법이나 위임으로 맡은 기관들은 Copernicus WorldDEM-30의 어떤 사용에 대해서도 책임을 지지 않습니다.',
  coast: '갯벌 안전 요령은 해양경찰의 안내 요지를 다시 쓴 것입니다.',
  fonts: '글꼴: Do Hyeon, IBM Plex Sans KR(Google Fonts, SIL Open Font License 1.1)',
} as const;

/** 시작 화면(#start). 고지(비영리·실제와 다름)는 위의 TEXTS를 그대로 쓴다. */
export const START_T = {
  tag: '서해의 물때 여행 · 시험판',
  title: '인천 섬항해록',
  lead: '큰풀안 앞바다에서 물이 빠지면 모래섬 풀등이 드러납니다. 배에서 내려 모래 위를 걷고, 물이 돌아오기 전에 다시 배에 오르세요.',
  /** 실제 예측 물때 파일이 없을 때만 시작 화면에 보인다(받지 않은 자료를 받은 것처럼 적지 않는다) */
  modelNote: '지금의 물때는 연습용 모형입니다.',
  go: '출항하기',
  about: '정보 · 자료 출처',
} as const;

/** 설정 화면(#settings) */
export const SET_T = {
  title: '설정',
  compH: '시간 압축',
  comp30: '30배',
  comp60: '60배',
  comp120: '120배',
  /** 시간 압축 설명: 지금 배율의 이름과, 물때 한 바퀴(약 12.4시간)가 실제로 몇 분인지 */
  compNote: (compName: string, minutes: string) => `게임의 ${compName}. 물때 한 바퀴(약 12.4시간)가 실제 ${minutes}분입니다.`,
  tideH: '물때 맞추기',
  toSpring: '사리 무렵으로',
  toNeap: '조금 무렵으로',
  tideNote: '사리는 물이 크게 드나드는 때, 조금은 작게 드나드는 때입니다.',
  viewH: '소리와 보기',
  sound: '소리',
  soundNote: '파도 소리, 알림음, 찰칵 소리가 나요. 아이폰은 무음 스위치가 켜져 있으면 들리지 않을 수 있어요.',
  calm: '흔들림 줄이기',
  calmNote: '물결과 배의 흔들림을 약하게 해요. 기기의 ‘동작 줄이기’ 설정이 켜져 있으면 저절로 따라가요.',
  calmNoteOs: '기기의 ‘동작 줄이기’ 설정이 켜져 있어서 흔들림이 약하게 보여요. 끄려면 기기 설정에서 바꿔 주세요.',
  follow: '화면이 몸 따라 돌기',
  followNote: '걸을 때 화면이 몸 뒤로 천천히 따라 돌고, 끌어서 돌려 둔 화면은 다시 움직이면 뒤로 돌아와요. 흔들림 줄이기를 켜면 더 천천히 돌아요.',
  runToggle: '달리기 켜고 끄기',
  runToggleNote: 'Shift나 달리기 단추를 한 번 누르면 계속 달리고, 다시 누르면 걸어요. 누르고 있기 힘들 때 켜 주세요.',
  big: '글자 크게',
  bigNote: '안내, 설정, 항해록의 글자를 크게 보여 줘요.',
  mini: '작은 해도 보기',
  miniNote: '놀이 화면 오른쪽 위에 작은 지도를 띄워요. 지금 있는 자리가 늘 가운데에 오고, 북쪽이 위예요.',
  lever: '레버 조종',
  leverNote: '배의 속도를 레버로 한 칸씩 정해 두고 달려요. 컴퓨터는 W·S로 한 칸씩 올리고 내리고, X로 중립, A·D로 방향을 잡아요. 폰은 화면 오른쪽 아래 조종대에서 칸을 골라요. 화면의 속도는 게임 속 숫자이고 실제 항해에는 쓸 수 없어요.',
  perf: '성능 보기',
  saved: '설정은 이 기기 안에만 저장됩니다.',
  notSaved: '이 기기에서는 설정을 저장할 수 없어요. 지금 접속해 있는 동안만 기억합니다.',
  restartH: '다시 하기',
  restart: '처음 물때부터 다시',
  aboutH: '정보',
  about: '정보 · 자료 출처',
} as const;

/** 화면 가장자리의 단추·시계·안내(index.html의 고정 글). 움직이며 바뀌는 글(물 높이 숫자 등)은 각 화면 코드가 만든다. */
export const HUD_T = {
  canvas: '바다 3D 화면',
  tide: '물때 시계',
  tideLevel: '물 높이',
  phaseInit: '사리 무렵',
  compInit: '1분 = 바다 1시간',
  skipLow: '썰물 때까지 시간 건너뛰기',
  skipHigh: '밀물 때까지 시간 건너뛰기',
  lowBtn: '썰물로',
  highBtn: '밀물로',
  openCard: '섬 카드 열기',
  openMap: '해도 열기',
  /** 작은 해도(미니맵) 단추의 이름: 누르면 큰 해도가 열린다 */
  openMini: '작은 해도. 누르면 해도가 열려요',
  openJournal: '항해록 열기',
  openSettings: '설정 열기',
  view: '시점 바꾸기',
  viewHigh: '높이 보기',
  viewNear: '가까이 보기',
  shot: '사진',
  shotObs: '관측 사진',
  actBoat: '배 타는 중',
  actWalk: '걷는 중',
  actRun: '달리는 중',
  run: '달리기',
  runHold: '달리기(누르는 동안)',
  runToggle: '달리기(누르면 켜고 끄기)',
  keys: 'W A S D·방향키 이동 · Shift 달리기 · E 내리기/오르기 · F 사진 · J 항해록 · M 해도 · C 섬 카드 · V 시점 · 화면 끌기 둘러보기',
  keysLever: 'W S 레버 · A D 조향 · X 중립 · E 내리기/오르기 · F 사진 · J 항해록 · M 해도 · C 섬 카드 · V 시점 · 화면 끌기 둘러보기',
  close: '닫기',
} as const;

/** 쾌속정 변신 버튼과 이유별 안내. 상세설계서 8-3의 해요체를 따른다. */
export const FORM_T = {
  speedboat: '쾌속정',
  survey: '탐사선',
  toSpeedboat: '쾌속정으로 바꾸기',
  toSurvey: '탐사선으로 바꾸기',
  key: 'T 쾌속정',
  guide: '깊은 바다에서는 쾌속정으로 바꿀 수 있어요. 쾌속정 단추를 눌러 보세요.',
  reasons: {
    shallow: '앞쪽이 얕아서 쾌속정으로 바꿀 수 없어요. 깊은 바다 쪽으로 돌려 보세요.',
    grounded: '배가 얹혀 있을 때는 바꿀 수 없어요.',
    walk: '배에 타면 바꿀 수 있어요.',
    cooldown: '조금 뒤에 다시 바꿀 수 있어요.',
    sandbar: '풀등 둘레는 탐사선으로 천천히 지나요.',
    anchored: '닻을 올린 뒤에 바꿀 수 있어요.',
    pushing: '배를 밀어낸 뒤에 바꿀 수 있어요.',
    structure: '앞에 방파제가 있어요. 바다 쪽으로 돌려 보세요.',
    boundary: '항해할 수 있는 바다 쪽으로 돌려 보세요.',
    locked: '지금 화면을 닫은 뒤에 바꿀 수 있어요.',
    invalid: '앞쪽 깊이를 확인할 수 없어요. 잠시 뒤에 다시 시도해 주세요.',
  },
  returned: {
    shallow: '얕은 곳이 가까워 탐사선으로 돌아왔어요.',
    sandbar: '풀등 둘레는 탐사선으로 천천히 지나요.',
    structure: '방파제가 가까워 탐사선으로 돌아왔어요.',
    boundary: '항해 구역 끝이 가까워 탐사선으로 돌아왔어요.',
    invalid: '앞쪽 깊이를 확인할 수 없어 탐사선으로 돌아왔어요.',
  },
} as const;

/** 레버 조종대의 이름과 상태 글. 속도 숫자만 바뀔 때는 상태 글을 바꾸지 않는다. */
export const HELM_T = {
  group: '레버',
  speed: '이동 속도',
  unit: 'kn',
  step: {
    3: { short: '전속', long: '전속' },
    2: { short: '순항', long: '순항' },
    1: { short: '저속', long: '전진 저속' },
    0: { short: '중립', long: '중립' },
    [-1]: { short: '후진', long: '후진 저속' },
  },
  now: (name: string, speed: string) => `레버: ${name} | 이동 속도: ${speed} kn`,
  slower: '조금 더 감속하세요',
} as const;

/** 관측 사진기(#finder)와 사진 가득 참(#photoFull) */
export const FINDER_T = {
  aria: '관측 사진 찍기',
  name: '관측 지점',
  msg: '늘 같은 자리, 같은 방향으로 찍습니다.',
  ghost: '지난 사진 겹치기',
  snap: '찍기',
  close: '닫기',
  fullNo: '넣지 않기',
  fullYes: '지우고 넣기',
} as const;

/** 시트(항해록·해도·섬 카드·정보)의 이름 */
export const SHEET_T = {
  journal: '항해록',
  map: '해도',
  mapCanvas: '바다 지도(게임 속 가상의 지도)',
  mapLegend: '색 설명',
  card: '섬 카드',
  about: '정보와 자료 출처',
  aboutTitle: '정보 · 자료 출처',
} as const;

/** 문서 제목과 설명(검색·공유에 보이는 글) */
export const PAGE_T = {
  title: '인천 섬항해록 · 시험판',
  description: '물때를 읽으며 인천의 섬을 여행하는 3D 게임의 시험판. 개인이 만든 비영리 게임입니다.',
} as const;

/* ===== 놀이 중 안내·알림·화면 글 ===== */

/** 사리·조금 이름(tide/model.ts가 날짜마다 판정해 물때 카드에 보인다) */
export const PHASE_T = { spring: '사리 무렵', mid: '중간 물때', neap: '조금 무렵' } as const;

/** 물때 카드(왼쪽 위) */
export const TIDE_T = {
  comp: (comp: number): string => (comp === 60 ? '1분 = 바다 1시간' : comp === 30 ? '1분 = 바다 30분' : comp === 120 ? '1분 = 바다 2시간' : `${comp}배`),
  crest: '모래톱 꼭대기',
  falling: '빠지는 중',
  rising: '드는 중',
  nextLow: (clock: string, level: string): string => `다음 썰물 ${clock} (${level})`,
  nextHigh: (clock: string, level: string): string => `다음 밀물 ${clock} (${level})`,
} as const;

/** 배 몰기(play/boat.ts) */
export const BOAT_T = {
  shallow: '너무 얕아요. 물이 들 때 다시 오거나 돌아가세요.',
  pushed: '깊은 쪽으로 밀어냈어요.',
  pushNone: '주변이 모두 얕아요. 물이 들 때까지 기다리세요.',
  /** 배가 방파제에 닿아 튕겼을 때(배 둘레 2.5 m 안에 방파제가 있을 때). 항구 설계서 8-2 */
  breakwater: '방파제예요. 끝을 돌아서 가요.',
} as const;

/** 걷기·경고·놓침(play/walk.ts). 놓침 화면(index.html)의 글과 같다. 놓침은 '실제라면 구조가 필요한 상황'을 밝히고 다시 시작만 있다(AGENT_RULES 14). */
export const WALK_T = {
  landed: '내려섰어요. 배는 그 자리에 닻을 내렸어요.',
  landedMoved: '내려섰어요. 배는 물이 더 빠져도 뜰 수 있는 깊은 쪽에 닻을 내렸어요.',
  boarded: '배에 올랐어요.',
  tooDeep: '더 깊은 물로는 걸어갈 수 없어요.',
  noRunWet: '물이 찬 곳에서는 달릴 수 없어요.',
  /** 방파제 윗길의 옆으로 내려가려 할 때. 항구 설계서 8-2 */
  bwEdge: '방파제 가장자리예요. 뭍 쪽 끝에서 오르내려요.',
  /** 테트라포드 자리로 들어가려 할 때 */
  bwArmor: '테트라포드 쪽으로는 가지 않아요. 여기서 보기만 해요.',
  skipBlocked: '걷는 동안에는 물이 차오르는 쪽으로 건너뛸 수 없어요. 배에 오른 뒤 건너뛰세요.',
  warnTitle: '물이 돌아옵니다',
  /** 경고 띠의 뒷글. 남은 시간을 숫자로 적는다(소리 없이도, 색 없이도 알 수 있게) */
  warnBody: (secs: number, seaTime: string): string => `이 자리에 물이 닿기까지 약 ${secs}초 (바다 시간 ${seaTime}). 배로 돌아가세요.`,
  seaTime: (hours: number, minutes: number): string => `${hours ? hours + '시간 ' : ''}${minutes}분`,
  missedTitle: '물때를 놓쳤어요',
  missedBody: '실제 바다였다면 구조가 필요한 상황입니다. 걷는 동안에는 물때 시계를 보고, 물이 돌아온다는 알림이 뜨면 바로 배로 돌아오세요.',
  missedButton: '배에서 다시 시작',
  tideTurned: '물이 들기 시작했어요.',
} as const;

/** 행동 단추(오른쪽 아래 큰 단추) */
export const ACT_T = { land: '내리기', board: '배에 오르기', push: '밀어내기' } as const;

/** 발견 도장의 이름과 알림(도장의 id와 소리는 play/session.ts) */
export const STAMP_T = {
  barFound: { title: '풀등 발견', msg: '풀등이 드러났어요! 항해록에 발견 도장이 찍혔어요.' },
  barTop: { title: '풀등 꼭대기에 섬', msg: '풀등 꼭대기에 섰어요.' },
  roadFound: { title: '목섬 바닷길 발견', msg: '목섬 바닷길이 열렸어요! 항해록에 발견 도장이 찍혔어요.' },
  visit: (name: string): string => `${name} 방문`,
} as const;

/** 관측 사진기와 물때 짝 사진(photo/flow.ts, photo/kind.ts) */
export const PHOTO_T = {
  freeFrame: '늘 같은 자리, 같은 방향으로 찍습니다.',
  ghost: '흐린 그림은 지난번 사진입니다. 달라진 것을 찾아보세요.',
  mid: (low: string, high: string): string => `지금은 중간 물때예요. 썰물(${low} 이하)이나 밀물(${high} 이상)에 찍어야 짝 사진이 됩니다.`,
  album: '사진을 앨범에 넣었어요.',
  albumMid: '중간 물때 사진은 앨범에 넣었어요.',
  low: '썰물 사진을 남겼어요.',
  high: '밀물 사진을 남겼어요.',
  pairStamp: '물때 짝 사진 완성',
  spot: (name: string): string => `관측 지점 · ${name}`,
  fullAsk: '사진이 60장 찼어요. 앨범의 오래된 사진부터 지우고 이 사진을 넣을까요?',
  fullExhibitNote: ' 전시 중인 사진이 정리되면 해당 액자는 연필화로 돌아갑니다.',
  notAdded: '사진을 넣지 않았어요.',
  noRoom: '앨범에 지울 사진이 없어서 넣지 못했어요. 짝 사진은 다시 찍으면 바뀝니다.',
  captureFail: '사진을 남기지 못했어요. 잠시 뒤 다시 찍어 보세요.',
} as const;

/** 항해록(ui/journal-ui.ts) */
export const JOURNAL_T = {
  stampsH: '발견',
  stampsEmpty: '아직 발견한 것이 없어요. 물이 빠질 때 풀등 쪽 바다를 지켜보세요.',
  stampMeta: (clock: string, level: string): string => `${clock} · 물 높이 ${level}`,
  pairH: (name: string): string => `물때 짝 사진 · ${name}`,
  low: '썰물',
  high: '밀물',
  slotEmpty: (label: string): string => `${label} 사진을<br>아직 찍지 않았어요`,
  photoAlt: (label: string): string => `${label} 사진`,
  quizH: '물음 카드',
  quizQ: '그렇다면 이 모래톱은 하루에 몇 번 드러날까요?',
  quizOpts: [
    ['한 번', false],
    ['대개 두 번', true],
    ['네 번', false],
  ] as const,
  quizYes: '맞아요. 썰물이 하루에 대개 두 번 오기 때문입니다. 다만 조금 무렵에는 물이 덜 빠져 드러나지 않을 수도 있어요.',
  quizNo: '정답은 ‘대개 두 번’입니다. 썰물이 하루에 대개 두 번 오기 때문이에요. 조금 무렵에는 드러나지 않을 수도 있어요.',
  /** 짝 사진 두 장의 차이: 물 높이 차이(m)와 바다 시간 차이 */
  pairDiff: (dh: string, hours: string): string => `두 사진의 물 높이 차이는 ${dh} m, 시각 차이는 바다 시간으로 ${hours}입니다. 물은 약 12시간 25분마다 다시 차오릅니다.`,
  hours: (h: number, m: number): string => `${h}시간 ${m}분`,
  albumH: '앨범',
  albumEmpty: '[사진]을 누르면 지금 보이는 장면이 여기에 들어갑니다.',
  storage: '기록은 이 기기 안에만 저장됩니다.',
  clear: '기록 지우기',
  clearing: '기기 기록을 지우는 중…',
  clearArmed: '정말 지울까요? 한 번 더 누르면 지워집니다',
  clearExhibitNote: ' · 전시와 남긴 인사도 지워져요',
  clearFailed: '기기 기록을 지우지 못했어요. 다시 시도해 주세요.',
  staleGeneration: '기록이 지워졌어요.',
  cleared: '항해록을 지웠어요.',
  recordMissing: '이 기기에서 해당 기록을 찾지 못했어요.',
  /** 기록을 저장할 수 없는 기기(사생활 보호 모드 등)에서 놀이를 시작할 때 */
  memoryNotice: '이 기기에서는 기록을 저장할 수 없어요. 지금 접속해 있는 동안만 기억합니다.',
} as const;

/** 섬 카드의 틀(ui/island-card.ts). 섬 이름·안전 요령·소개는 내용 자료(src/data/island-facts.ts, islands.json)에 있다. */
export const CARD_T = {
  introH: '소개',
  sightsH: '가볼 만한 곳',
  safetyH: '안전과 보호',
  realH: '실제와 다릅니다',
  noAsOf: '자료 기준일: 아직 받지 않음',
  asOf: (a: string): string => `자료 기준일: ${a}`,
  open: (name: string): string => `${name} 카드 열기`,
  avail: (name: string): string => `${name} 가까이 왔어요. 위쪽의 카드 단추로 섬 카드를 볼 수 있어요.`,
  /** 대합실 12 m 안으로 걸어왔을 때(항구 상세 설계서 8-2, 8-3). 대합실마다 한 번 */
  shelter: (name: string): string => `대합실 안내판이에요. 위쪽의 카드 단추로 ${name} 카드를 볼 수 있어요.`,
  sightTypes: { 12: '관광지', 14: '문화시설', 15: '축제·행사', 28: '레포츠' } as Record<number, string>,
  photoAlt: (name: string): string => `${name} 사진`,
  /** '섬 정보' 칸(인천 섬 목록과 섬포털 섬정보에서 옮긴 사실) */
  infoH: '섬 정보',
  people: { 유인: '유인도', 무인: '무인도서' } as Record<string, string>,
  mgmt: (m: string): string => `관리유형 ${m}`,
  linked: (v: string): string => `육지 연결 ${v}`,
  ferry: (v: string): string => `여객선 ${v}`,
  area: (km2: number): string => `면적 ${km2}㎢`,
  population: (n: number, asOf: string): string => `인구 ${n.toLocaleString('ko-KR')}명(${asOf} 기준)`,
  /** 카드 이름과 명부의 섬 이름이 다를 때(목섬 바닷길 카드 → 목섬) 앞에 붙인다 */
  of: (name: string): string => `${name}:`,
  registrySrc: (asOf: string): string => `섬 목록: 인천 섬포털 · 공공누리 제1유형 · ${asOf} 확인`,
  portalSrc: (checked: string): string => `섬정보: 인천 섬포털(인천관광공사) · 공공누리 제1유형 · ${checked} 확인`,
} as const;

/** 해도(ui/map-sheet.ts) */
export const MAP_T = {
  now: (level: string, rt: number): string => `지금 물 높이 ${level} m · ${rt < 0 ? '물이 빠지는 중' : rt > 0 ? '물이 차오르는 중' : '물이 멈춘 때'}`,
  hint: '물이 빠지면 연한 청록색(얕은 곳)이 넓어지고, 풀등과 목섬 바닷길의 모래가 드러납니다. 점선 고리는 모래톱 자리예요.',
  spotsTitle: '관측 지점',
  recordLow: '썰', recordHigh: '밀', screenOutside: '(화면 밖)', outsideTerrain: '자료 범위 밖(수심 자료 없음)',
  /** 전면 해도의 공통 고정 글(index.html) */
  chartUi: {
    here: '내 위치', legend: '범례', shape: '물 깊이와 지형', bar: '모래톱 자리',
    breakwater: '방파제', light: '등대', shelter: '대합실', proposed: '점선은 자리를 확인하기 전인 시설',
    complete: '항해록 기록 완료', placeList: '장소 목록', emptySpots: '이 바다에는 관측 지점이 없습니다.',
    places: '섬 · 모래톱', emptyPlaces: '표시할 섬 · 모래톱이 없습니다.',
    warning: '게임 속 가상의 해도 · 실제 항해에 사용할 수 없습니다.',
    local: '이 바다 열기', grades: '섬 접근 등급', islandList: '섬 목록',
    search: '해도 통합 검색', close: '해도 닫기', controls: '해도 조작', zoomIn: '해도 확대', zoomOut: '해도 축소',
    selection: '선택한 장소', closeSelection: '장소 정보 닫기', symbols: '기호 설명',
    allControls: '인천 전체 해도 조작', allZoomIn: '인천 전체 해도 확대', allZoomOut: '인천 전체 해도 축소',
    selectedIsland: '선택한 섬', closeIsland: '섬 정보 닫기',
    expandPlace: '장소 정보 더 보기', collapsePlace: '장소 정보 접기', expandIsland: '섬 정보 더 보기', collapseIsland: '섬 정보 접기',
  },
  /** 관측 · 장소 상세 및 항해록 연결 */
  detail: {
    complete: '✓ 짝 사진 완성', lowDone: '썰물 촬영', highDone: '밀물 촬영', unshot: '미촬영',
    found: '✓ 발견 기록 있음', unfound: '발견 기록 없음', visited: '✓ 방문 기록 있음', unvisited: '기록 없음',
    candidates: '가까운 장소', choose: '보고 싶은 장소를 선택하세요.', chooseMap: '지도에서 장소를 선택하거나 장소 목록을 이용하세요.',
    low: '썰물', high: '밀물', photoAlt: (name: string): string => `${name} 관측 사진`,
    absent: '사진 없음', recorded: '촬영 기록 있음',
    photoMeta: (clock: string, level: string): string => `게임 ${clock} · ${level} m`,
    delta: (level: string): string => `기록된 수위 차이 ${level} m`,
    visit: '현장에 다가가 관측 사진을 남겨 보세요.', journal: '항해록 보기', game: '게임으로 돌아가기',
    unnamed: '이 바다의 지도 장소입니다.', card: '섬 카드 보기',
    unknownTide: '현장의 관측 사진기로 촬영 가능 물때를 확인하세요.',
    lowTide: '현재 수위: 썰물 사진 기준 충족', highTide: '현재 수위: 밀물 사진 기준 충족', midTide: '현재 수위: 짝 사진 기준 사이',
    tide: (now: string, low: string, high: string): string => `${now} · 썰물 ${low} m 이하 / 밀물 ${high} m 이상`,
    barTide: (lv: string, crest: string, dry: boolean): string => `게임 수위 ${lv} m · 모래톱 꼭대기 ${crest} m ${dry ? '이하' : '보다 높음'}`,
  },
  note: '게임 속에 그린 가상의 지도예요. 실제 해도가 아니라서 실제 항해나 갯벌 걷기에 쓸 수 없고, 축척은 게임 m입니다.',
  legend: { land: '늘 마른 땅', sand: '지금 드러난 모래', shoal: '배가 걸리는 얕은 곳', mid: '얕은 물', deep: '깊은 물' },
  /** 해도 그림 위에 쓰는 글 */
  outside: '(범위 밖)',
  north: '북',
  scale: (m: number): string => `게임 ${m} m`,
} as const;

/** 해도의 '인천 전체' 보기(ui/incheon-chart.ts). 섬 이름·등급 이름은 내용 자료(island-registry.json, island-facts.ts)에서 온다. */
export const INC_T = {
  tabs: '해도 보기',
  tabSea: '이 바다',
  tabAll: '인천 전체',
  canvas: '인천 전체 지도(게임 속 가상의 지도)',
  zoomIn: '확대',
  zoomOut: '축소',
  fitAll: '전체 보기',
  fitHere: '지금 바다로',
  hint: '점을 누르면 섬 이름과 접근 등급이 보여요. 두 손가락으로 벌리거나 모아 크기를 바꾸고, 끌어서 옮길 수 있어요.',
  /** 내 표시를 알리는 한 문장. 지도와 좌표가 이어진 권역에서만 안내 글(hint)과 범례 아래 글에 덧붙인다 */
  hintMe: '지금 내 자리는 주황 고리를 두른 그림이에요. 배를 타면 배, 걸으면 사람 모양이에요.',
  note: '게임 속에 그린 가상의 지도예요. 섬의 자리는 공식 대표점을 게임 크기로 줄여 옮긴 것이라 실제와 다르고, 실제 항해에 쓸 수 없어요. 대표점이 없는 섬은 목록에만 있어요. 다만 점선 고리가 있는 몇 곳은 지형 자료로 대략 정한 자리예요.',
  summary: (total: number, decided: number): string => `섬 ${total}곳 중 ${decided}곳은 등급을 정했고, 나머지는 확인 전이에요.`,
  legendArea: '지금 바다(놀이 구역)',
  legendDraft: '확인 전인 섬(등급은 초안)',
  legendBig: '큰 점은 사람이 사는 섬',
  visitRecorded: '방문 기록 있음',
  visitMissing: '방문 기록 없음',
  unaligned: '현재 권역은 인천 전체 지도와 좌표가 연결되지 않았습니다.',
  playerMissing: '현재 위치 자료가 없습니다.',
  visitLegend: '청록 보조 고리: 방문 기록 있음',
  openIslandCard: '섬 카드 보기',
  noIslandCard: '연결된 섬 카드 없음',
  nearList: '가까이에 있는 섬',
  keyboardHelp: '방향키로 지도 이동, + 및 - 키로 확대 및 축소, 0으로 전체 보기. 섬 목록에서 장소를 선택할 수 있습니다.',

  legendProposed: '점선 고리: 공식 대표점이 아니라 지형 자료로 대략 정한 자리',
  status: { reviewed: '사람이 확인함', human: '사람이 정함', game: '게임에서 정함', draft: '확인 전(초안)' } as Record<string, string>,
  noPoint: '지도에 점이 없어서 목록에만 있어요.',
  proposed: '이 섬의 점은 공식 대표점이 아니라 지형 자료로 대략 정한 자리예요. 사람이 확인하기 전이에요.',
  proposedTag: '자리는 제안',
  near: (n: number): string => `가까이에 섬이 ${n}곳 더 있어요. 확대하면 나뉘어 보여요.`,
  unnamed: (id: string): string => `이름 없는 섬(${id})`,
  listH: (n: number): string => `섬 목록 ${n}곳`,
  listNote: '이름순이에요. 누르면 지도에서 그 섬으로 가요.',
  onlyList: '목록에만',
  where: (sigungu: string, eupmyeon: string | null): string => (eupmyeon ? `${sigungu} ${eupmyeon}` : sigungu),
} as const;

/** 처음 10분 안내 말풍선(play/guide.ts): 흐름 순서대로 한 번씩 */
export const GUIDE_T = {
  drive: { msg: '큰풀안 앞바다예요. 물이 높고, 지금 빠지는 중이에요. 배를 몰아 보세요. (컴퓨터 W A S D, 폰은 왼쪽 조이스틱)', sec: 6 },
  tideline: { msg: '물때 시계의 점선은 풀등 꼭대기 높이예요. 물이 점선 아래로 내려가면 풀등이 드러납니다. 남쪽 풀등 쪽으로 가 보세요.', sec: 7 },
  glow: { msg: '얕아진 물 아래로 모래 빛이 비쳐요. 풀등이 곧 드러납니다.', sec: 5 },
  emerged: { msg: '풀등 가까이 배를 천천히 대 보세요. 내릴 수 있는 자리에서는 [내리기]가 켜집니다.', sec: 6 },
  canLand: { msg: '[내리기]를 눌러 풀등에 내려서 보세요. 물이 다시 차오르기 전에 배로 돌아와야 해요.', sec: 6 },
  observe: { msg: '큰풀안 앞 관측 부표(노란 표시)에 다가가면 [관측 사진]이 켜져요. 물이 빠진 지금의 풀등을 한 장 남겨 두세요.', sec: 7 },
  rising: { msg: '물이 차오르고 있어요. 같은 관측 부표에서 같은 방향으로 밀물 사진을 찍어 짝을 맞춰 보세요. 지난 사진을 흐리게 겹쳐 볼 수 있어요.', sec: 8 },
  next: { msg: '다음 목표: 수평선의 승봉도 쪽으로 가 보세요. 다음 썰물에 목섬 바닷길이 열립니다. 오른쪽 위의 작은 해도나 해도 단추에서 내 자리를 볼 수 있어요.', sec: 8 },
  speedboat: { msg: FORM_T.guide, sec: 6 },
} as const;

/** 정보 화면(ui/about.ts)의 제목들. 본문은 위의 TEXTS를 쓴다. */
export const ABOUT_T = {
  gameH: '이 게임은',
  diffH: '실제와 다릅니다',
  privacyH: '기록과 개인정보',
  sourcesH: '자료 출처',
  asOf: (a: string): string => `자료 기준일: ${a}`,
  asOfNone: '표시 없음',
} as const;

/** 화면 한가운데 알림으로 뜨는 오류와 성능 표시 */
export const SYS_T = {
  loadFail: '바다를 불러오지 못했습니다. 새로고침해 보세요.',
  /** 성능 보기: 지금·평균·가장 낮은 fps(0.5초 창), 잰 시간(분:초), 그리기 횟수, 삼각형 수. 실제 폰 측정표(docs/측정표.md)를 채울 때 읽는다. */
  perf: (f: { now: number; avg: number; low: number; seconds: number }, calls: number, trianglesK: number): string =>
    `fps ${f.now} · 평균 ${f.avg} · 최저 ${f.low} · ${Math.floor(f.seconds / 60)}:${String(f.seconds % 60).padStart(2, '0')} · 그리기 ${calls} · 삼각형 ${trianglesK}천`,
} as const;

/** 그림 롤북의 화면 문구. 24장의 학습 자료는 src/data/rollbook-content.ts에 둔다. */
export const ROLLBOOK_T = {
  title: '롤북',
  subtitle: '그림으로 배우는 서해 항해와 물때 여행',
  open: '롤북 열기',
  close: '롤북 닫기',
  toc: '롤북 목차',
  search: '내용 검색',
  placeholder: '풀등, 사진, 물때…',
  clear: '검색 지우기',
  note: '삽화는 게임 속 원리와 조작을 설명하기 위해 생성한 예시입니다. 실제 지형·항로·물때 안내로 사용할 수 없습니다.',
  prev: '이전 장',
  next: '다음 장',
  imageFailed: '롤북 삽화 불러오기 실패',
  chapter: (current: number, count: number) => `${current} / ${count}장`,
  results: '검색 결과',
  noResults: '검색 결과가 없습니다. 다른 단어로 찾아보세요.',
  resultCount: (count: number) => `검색 결과 ${count}건`,
} as const;

/** 통합 검색의 조작과 결과 안내 */
export const SEARCH_T = {
  open: '통합 검색 열기',
  label: '검색',
  start: '통합 검색',
  title: '통합 검색',
  placeholder: '섬, 선착장, 물때, 관측 사진 찾기',
  searchLabel: '통합 검색어',
  close: '통합 검색 닫기',
  desc: '섬과 해도, 롤북, 내 항해 기록을 한곳에서 찾아보세요.',
  privacy: '내 항해 기록은 이 기기에서만 검색합니다.',
  all: '전체',
  rollbook: '롤북',
  island: '섬 명부',
  neighbor: '이웃 섬',
  card: '섬 카드',
  journal: '내 항해록',
  observation: '관측 지점',
  pier: '선착장',
  empty: '검색어를 입력해 주세요.',
  none: '검색 결과가 없습니다. 다른 단어로 찾아보세요.',
  count: (n: number) => `검색 결과 ${n}건`,
  more: '더 보기',
  beforeStart: '출항 후 열 수 있습니다.',
  loadWait: '게임 자료를 불러오는 중입니다.',
  listOnly: '해도 목록에서 보기',
  neighborListOnly: '목록에서 보기',
  neighborOpen: '관찰 카드 열기',
  map: '인천 전체 해도에서 보기',
  book: '롤북에서 보기',
  journalOpen: '항해록에서 보기',
  cardOpen: '섬 카드에서 보기',
  localMap: '이 바다 해도에서 보기',
  filter: '검색 범위',
} as const;

/** 선착장 접근 HUD·해도·계류 안내의 공통 문구 */
export const PIER_T = {
  label: '선착장',
  symbol: '⚓ 선착장',
  hud: '선착장 접근 안내',
  left: '왼쪽',
  right: '오른쪽',
  unknown: '확인 중',
  sailing: '출항할 수 있어요',
  locked: '다른 조작이 끝나길 기다려 주세요',
  returnSame: '내 배가 있는 같은 쪽 사다리로 돌아가세요',
  returnWait: '물이 빠졌어요 · 다음 승선 시간 확인',
  readyLadder: '사다리로 하선 가능',
  ready: '하선 가능',
  approach: (side: string) => `${side}으로 접근하세요`,
  slow: '감속 필요 · 속력을 0.8 m/s 이하로 줄이세요',
  align: '뱃머리를 바다 쪽으로 돌리고 천천히 후진하세요',
  shallow: '수심 부족 · 물이 더 들어와야 해요',
  height: '배와 사다리의 높이가 맞지 않아요',
  blocked: '배가 닿을 수 있어요 · 바깥쪽으로 이동하세요',
  noPath: '하선 위치 없음 · 육지로 이어지는 길이 없어요',
  wait: '다음 승하선 시간을 확인하세요',
  distance: (m: number) => `내 배까지 ${Math.round(m)} m`,
  depth: (d: string) => `접안 지점 최소 수심 ${d}`,
  waitButton: '다음 승선 때까지 기다리기',
  recoverButton: '안전한 출발지로 돌아가기',
  info: '섬 안내 보기',
  land: '선착장에 내리기',
  board: '배에 오르기',
  changed: '물때나 위치가 바뀌었어요. 안내를 다시 확인하세요.',
  noSafePath: '배까지 안전하게 건너갈 길이 없어요. 물때와 배 위치를 확인하세요.',
  landed: '선착장에 내렸어요. 잔교를 따라 섬으로 걸어가세요.',
  boarded: '배에 올랐어요. 천천히 바다 쪽으로 출항하세요.',
  recovered: '안전한 항해 위치로 돌아왔어요. 항해록은 그대로예요.',
  cannotRecover: '지금 복귀할 수 있는 안전한 위치가 없어요.',
  windowText: (start: string, end: string, minutes: number) => `${start}–${end} · 약 ${Math.max(1, Math.ceil(minutes))}분 후`,
  missing: '현재 바다에서 찾을 수 없어요',
  remoteUnknown: '수심 조건 확인 전',
  remoteBlocked: '경로 차단 · 접안 보류',
  remoteNoPath: '육지 연결 확인 전 · 이용 보류',
  remoteShallow: '수심 부족 · 물이 더 필요해요',
  remoteHeight: '배와 사다리의 높이 조건 확인 필요',
  remoteReady: '수심 조건 충족 · 현장에서 방향 확인',
  ownBoat: (distance: number, side: string, status: string) => `계류 중 · 내 배까지 ${Math.round(distance)} m · ${side} 사다리 · ${status}`,
  ownBoatReady: '같은 사다리에서 승선 조건 확인',
  ownBoatWait: '물때를 확인하고 기다리세요',
  remoteSummary: (depth: string, status: string) => `접안 지점 최소 수심 ${depth} · ${status}`,
  practice: '가상 연습 바다',
  remoteHow: '육지에서 바다를 바라본 방향입니다. 배의 머리를 바다로 돌려 천천히 후진하며 접근하세요. 실제 이용 여부는 현장의 수심과 방향, 조작 상태에 따라 달라집니다.',
  note: '게임 속 물때와 수심입니다. 실제 항해에 사용할 수 없습니다.',
  diagrams: {
    disembark: { alt: '바다를 향한 배가 천천히 후진하여 잔교 오른쪽 사다리 옆에 정렬하고 여행자가 상판으로 이동하는 평면도', caption: '뱃머리는 바다 쪽으로 향하고 사다리 앞에 정렬하세요.' },
    return: { alt: '육지에서 경사로와 잔교 중심을 걸어 계류한 배와 같은 쪽 사다리로 돌아가는 점선 경로', caption: '경사로를 걷고 같은 사다리로 돌아가서 승선하세요.' },
    map: { alt: '해도에서 닻 기호를 선택한 뒤 선착장 양쪽의 수심 상태를 읽고 섬 카드를 여는 화면 구성도', caption: '해도에서 닻을 선택해 양쪽 수심과 섬 카드를 확인하세요.' },
  },
  diagramText: {reverse:'후진',sea:'바다',ladder:'사다리',land:'뭍',deck:'잔교',ramp:'경사로',boat:'내 배',left:'왼쪽 · 수심 상태',right:'오른쪽 · 수심 상태',card:'섬 카드 보기'},
} as const;
/** 물때 사진에서 이어지는 이웃 김포의 섬 읽기 */
export const JOURNAL_NEIGHBOR_T = {
  open: '같은 자리에 다른 이야기가 있는 섬',
  prompt: '한강에도 독도가 있어요. 이름표 두 장을 포개 볼까요?',
} as const;

export const NEIGHBOR_UNAVAILABLE_T = '지금은 이 기록을 볼 수 없어요.';

/* 김포의 네 이웃 섬 관찰 카드(공용 UI). 섬별 원고와 자료 시점은 자료 파일에 둔다. */
export const NEIGHBOR_CARD_T = {
  close: '관찰 카드 닫기',
  showRecord: '기록 겹쳐 보기',
  showBase: '처음 그림 보기',
  sources: '자료 보기',
  published: '자료 시점',
  reviewed: '검토 시점',
  sourceNote: '자료의 범위',
  evidence: { plan: '계획 자료', survey: '조사 자료', name: '지명 자료', statement: '발표 자료' },
  notice: '게임에서는 해도로만 관찰해요. 실제 방문 가능 여부는 해당 기관의 안내를 확인해 주세요.',
  artError: '그림을 불러오지 못했어요. 글로 관찰해 볼까요?',
  bridgePlan: '다리 계획도',
  bridgeMudflat: '갯벌',
  bridgeChannel: '배가 지나는 물길',
  birdBill: '주걱 모양',
  birdName: '저어새',
  nameRiver: '한강',
  nameOld: '형제섬',
  nameNew: '독도(獨島)',
  futureLabel: '상상한 쉼터',
} as const;

export const NEIGHBOR_MAP_T = {
  local: ' · 인천',
  gimpo: ' · 경기 김포',
  jump: (n: number) => '김포 ' + n + '곳 보기',
  heading: (n: number) => '이웃 김포의 섬 ' + n + '곳',
  cluster: (n: number) => '김포 ' + n + '곳',
  places: (p: number, n: number) => '해도에 ' + p + '곳 · 목록에서 ' + n + '곳',
  list: '목록에서 보기',
  pending: '위치를 확인하고 있어요. 이야기를 먼저 읽을 수 있어요.',
  legend: '마름모는 이웃 김포의 섬이에요. 묶음의 숫자는 해도에 표시한 섬 수예요.',
  choose: '어느 섬을 볼까요?',
  selected: '선택',
  group: '묶음',
};

/** 대이작도 음악과 두 액자 조작 화면 */
export const IJAK_PANEL_T = {
  do: '도',
  doPattern: '한 줄',
  re: '레',
  rePattern: '물결 둘',
  mi: '미',
  miPattern: '점 셋',
  sol: '솔',
  solPattern: '솔잎 넷',
  la: '라',
  laPattern: '빗금 다섯',
  emptyNote: '빈칸',
  pause: '길게 쉬고',
  actions: '대이작도에서 할 수 있는 일',
  reply: '연옥의 답례',
  close: '닫기',
  musicTitle: '오형제바위 실로폰',
  musicIntro: '다섯 음판을 마음대로 두드려 보세요. 한 음만 남겨도 좋아요.',
  noteSequence: '지금까지 친 음',
  fivePads: '다섯 음판. 숫자 1에서 5까지로도 두드릴 수 있어요.',
  preview: '들어보기',
  restart: '다시 치기',
  save: '내 인사로 남기기',
  erase: '내 인사 지우기',
  walk: '그냥 걷기',
  listening: '듣기 중…',
  saveFail: '저장하지 못했어요. 다시 시도할 수 있어요.',
  askReplace: '새 가락으로 바꿀까요?',
  askErase: '남긴 인사를 지울까요?',
  replace: '기존 인사 바꾸기',
  eraseConfirm: '인사 지우기',
  changeFail: '기록을 변경하지 못했어요. 다시 시도할 수 있어요.',
  keep: '그대로 두기',
  exhibitTitle: '노란 차양 아래 두 액자',
  exhibitTabs: '전시 자료',
  clearDisplay: '전시 내리기',
  clearPreview: '두 연필화로 돌아갑니다. 이대로 걸기를 누르면 반영돼요.',
  apply: '이대로 걸기',
  exhibitFail: '전시를 변경하지 못했어요. 다시 시도할 수 있어요.',
  photoAlt: '내가 고른 사진',
  freeSuffix: ' · 자유 사진',
  highSuffix: ' · 밀물',
  lowSuffix: ' · 썰물',
  high: '밀물',
  low: '썰물',
  sketchSuffix: ' 연필화',
  sketch: '그림',
  photo: '내 사진',
  pair: '두 물때',
  highFirst: '밀물 먼저',
  lowFirst: '썰물 먼저',
  highSketch: '밀물 그림',
  lowSketch: '썰물 그림',
  applyPreview: '이대로 걸기를 누르면 반영돼요.',
  emptyAlbum: '아직 사진이 없어요. 연필화만 걸어도 좋아요.',
  slotReplace: '같은 물때에 다시 찍으면 액자도 새 사진으로 바뀌어요.',
  buoyPrefix: '큰풀안 앞 부표 · ',
  pairReady: '큰풀안 앞 부표에서 찍은 두 장을 나란히 걸어요. 같은 물때에 다시 찍으면 새 사진으로 바뀌어요.',
  pairEmpty: '큰풀안 앞 부표의 밀물 사진과 썰물 사진이 모두 있으면 나란히 걸 수 있어요. 지금은 다른 그림이나 사진을 골라도 좋아요.',
  pairSelect: '두 장 나란히 걸기',
  pairReplace: '같은 물때에 다시 찍으면 새 사진으로 바뀌어요.',
  listeningPrefix: '듣기 중 · ',
  yeonok: '연옥',
  yeonokPrefix: '연옥 · ',
} as const;

/** 대이작도 산책과 인사를 위한 공통 문구. */
export const IJAK_CORE_T = {
  land: '노란 차양 아래서 잠깐 쉬어 가요.',
  music: '두드려 보기',
  exhibit: '액자 살펴보기',
  stand: '일어나기',
  sit: '바다 바라보기',
  talk: '연옥과 이야기하기',
  replay: '내 인사 다시 듣기',
  buoy: '찍은 곳 보기',
  map: '해도 보기',
  answerOne: '연옥 · 이 소리, 기억나요?',
  answerMany: '연옥 · 그때 마지막 두 음, 이렇게 쳤지요?',
  talkLine: '연옥 · 오늘은 어느 쪽 바다를 걸까요?',
  longGap: '긴 쉼은 조금 짧게 들려요.',
  preview: '내 인사 미리 듣기',
  replayLine: '연옥 · 내 인사 다시 듣기',
  saved: '다음에 대이작 선착장에 배를 대면 마당에서 들려드릴게요.',
  memoryOnly: '이번에 플레이하는 동안만 인사를 기억할 수 있어요.',
  hung: '마당에 그림을 걸었어요.',
  displayMemory: '이번 여행 동안만 그림을 기억할 수 있어요.',
  cleared: '남긴 인사를 지웠어요.',
  do: '도',
  re: '레',
  mi: '미',
  sol: '솔',
  la: '라',
  pause: '길게 쉬고, ',
  plazaName: '대합실 앞 마당',
  villageName: '큰마을 입구',
  musicName: '오형제바위 음악 전망대',
  forestName: '해송 숲',
  bridgeName: '부아산 구름다리 바라보기',
  lookoutName: '부아산 전망대',
  smallBeachName: '작은풀안 조망 쉼터',
  largeBeachName: '큰풀안 조망 쉼터',
  yeonok: '연옥',
  doyun: '도윤',
  haneul: '하늘',
  chorong: '초롱이',
  soli: '솔이',
  highSketch: '밀물 · 물이 덮인 바다',
  lowSketch: '썰물 · 드러난 풀등',
  layoutError: '[IIV] 대이작도 산책 배치 생략',
  buoyError: '지금은 관측점을 표시할 수 없어요.',
  sceneError: '[IIV] 대이작도 생활 장면 생략',
} as const;


/** 소이작도 리마스터의 UI/안내 문구. 원래 입력 값과 동작은 각 호출부에 남긴다. */

/** journal/journal.ts: 소이작도 안내 */
export const SOIJAK_JOURNAL_T = {
  updateSoijak_task: '엽서를 저장하지 못했어요. 원래 항해록은 그대로예요. 다시 시도해 주세요.',
  addPhoto_task: '다른 곳에서 기록이 바뀌었어요. 이번 사진은 아직 저장하지 않았어요. 다시 확인해 주세요.',
  addPhoto_task_2: '사진을 저장하지 못했어요. 이전 사진은 그대로예요. 다시 시도해 주세요.',
  clearAll_task: '항해록을 다시 읽지 못했어요. 연결을 확인한 뒤 다시 열어 주세요.',
} as const;

/** main.ts: 소이작도 안내 */
export const SOIJAK_MAIN_T = {
  wireUi: "관측 지점을 찾을 수 없습니다. 해도 목록에서 확인하세요.",
  init: '소이작도 안전한 보행 경로를 준비하지 못했어요.',
  init_2: '소이작도 편집·마을 UI를 준비하지 못했어요.',
} as const;

/** photo/flow.ts: 소이작도 안내 */
export const SOIJAK_PHOTO_T = {
  store: '기록 형식이 달라 이전 사진을 안전하게 바꿀 수 없어요.',
  store_2: '엽서 ',
  store_3: '장',
  store_4: '대이작도 전시',
  store_5: '그림대',
  store_6: '선실 표지',
  store_info: '의 그림도 바뀌어요.',
  store_7: '이 관측 칸을 다시 찍을까요?',
  store_8: '정리하고 저장',
  store_9: '다시 찍기',
  store_10: '취소',
} as const;

/** render/soijak-scene.ts: 소이작도 안내 */
export const SOIJAK_SCENE_T = {
  frameMapCanvas: '소이작도',
} as const;

/** soijak/controller.ts: 소이작도 안내 */
export const SOIJAK_CONTROLLER_T = {
  mutate: '기록이 바뀌었거나 저장하지 못했어요. 다시 확인해 주세요.',
  save: '엽서를 보관했어요.',
  save_2: '이번 화면에서만 엽서를 보관했어요.',
  save_3: '다른 창에서 엽서가 바뀌었어요. 다시 확인해 주세요.',
  act: '소이작도에 왔어요. 주황 표식을 따라 마당과 화실을 둘러보세요.',
  tick: '마당에 새 편지가 도착했어요.',
  collectActions: '화실 · 엽서 만들기',
  collectActions_2: '화실 · 보관함',
  collectActions_3: '보관함',
  collectActions_4: '그림대 보기 · 꽂기',
  collectActions_5: '빨간 우체통',
  collectActions_6: '일어서기',
  collectActions_7: '잠시 앉기',
  collectActions_8: '망원경 내려놓기',
  collectActions_9: '망원경 보기',
  collectActions_10: '겹종이 비교',
  collectActions_11: '민서와 대화',
  greet_text: '오늘은 종이 끝이 자꾸 들리네요.',
  choices_label: '화실 위치 보기',
  choices_label_2: '인사만 하기',
  greet: '천천히 둘러보고 가요. 바다가 달라 보일 거예요.',
  greet_2: '그날 접어 둔 바다, 뒤쪽도 봤어요?',
  greet_label: '뒷면 보기',
  greet_label_2: '나중에',
  greet_3: '종이를 넘기면 모래가 어디까지 왔는지 보여요.',
  greet_label_3: '겹종이 보기',
  greet_label_4: '그냥 걷기',
  greet_4: '배에서 본 쪽이랑 여기서 본 쪽, 어느 쪽을 앞에 둘까요?',
  greet_label_5: '두 장 펼치기',
  greet_5: '선 하나만 그어도 바다가 돼요. 종이 골라 볼래요?',
  greet_label_6: '밑그림 고르기',
  greet_label_7: '산책하기',
} as const;

/** soijak/drawing.ts: 소이작도 안내 */
export const SOIJAK_DRAW_T = {
  lIMIT_MESSAGE: '그릴 자리가 찼어요. 한 줄을 지우거나 이대로 접어 보세요.',
} as const;

/** soijak/layout.ts: 소이작도 안내 */
export const SOIJAK_LAYOUT_T = {
  candidates_harbor_name: '항구 입구',
  candidates_plaza_name: '전시마당',
  candidates_flowers_name: '꽃길',
  candidates_studio_name: '화실 앞',
  candidates_rest_name: '쉼터',
  candidates_turn_name: '귀항 굽이',
  candidates_lookout_name: '풀등전망대',
} as const;

/** soijak/letters.ts: 소이작도 안내 */
export const SOIJAK_LETTER_T = {
  lETTER_TEXT_two_tides_title: '물 위의 연필선',
  lETTER_TEXT_two_tides_body: '겹종이를 들추니 모래가 한 줄 남았어요.\n물이 돌아오면 그 자리를 함께 바라봐요.',
  lETTER_TEXT_two_tides_action: '해당 엽서 펼치기',
  lETTER_TEXT_two_views_title: '둘 중 어느 쪽',
  lETTER_TEXT_two_views_body: '엽서를 접을 때마다 바다를 보는 자리가 바뀌네요.\n오늘은 어느 쪽 바다가 더 가까울까요?',
  lETTER_TEXT_two_views_action: '표지 바꿔 보기',
  lETTER_TEXT_pine_title: '바람이 남긴 자리',
  lETTER_TEXT_pine_body: '솔잎 옆에 작은 배 한 척 그려 두었어요.\n다음 바람이 불면 어느 쪽으로 갈까요?',
  lETTER_TEXT_pine_action: '뒷면 보기',
  lETTER_TEXT_boat_title: '종이배 한 척',
  lETTER_TEXT_boat_body: '보내 준 종이배가 화실까지 왔어요.\n선착장에 마중 나갈까요?',
  letterLink_label: '편지만 읽기',
  letterLink_label_2: '지금 엽서 보기',
} as const;

/** soijak/postcard.ts: 소이작도 안내 */
export const SOIJAK_FACE_T = {
  paintFace: '민서의 그림',
  paintFace_2: '그림으로 대신 표시 중',
  paintFace_3: '답장',
} as const;

/** ui/island-card.ts: 소이작도 안내 */
export const SOIJAK_CARD_T = {
  soijakActivityHtml_access: '전망대 연결길은 현장 안내에서 열려 있는지를 확인하세요.',
  soijakActivityHtml_access_2: '전망대 연결길은 현재 닫혀 있습니다.',
  soijakActivityHtml: `<section class="soijak-activity"><h3>섬에서 할 일</h3>`,
  soijakActivityHtml_2: `<p class="small">게임 속 창작 활동 · 실제 시설과 다릅니다.</p>`,
  soijakActivityHtml_3: (v0: unknown) => `<p>소이작 선착장에 안전하게 하선하여 흰 종이 표식과 민트 지붕 화실을 찾아보세요. 민서의 그림대와 주황 귀항 표식을 살펴보고 같은 사다리로 돌아와요. ${v0}</p>`,
  soijakActivityHtml_4: '<p>사진 없이도 엽서를 만들 수 있어요. 작품을 저장한 뒤 그림대 또는 선실에 둘 수 있습니다.</p>',
  soijakActivityHtml_5: '아직 확인할 수 없어요.',
  soijakActivityHtml_6: '내 작품이 있어요.',
  soijakActivityHtml_7: '아직 내 작품이 없어요.',
  soijakActivityHtml_8: (v0: unknown) => `<p>그림대 전시: ${v0}</p>`,
  soijakActivityHtml_9: '<p>빨간 우체통의 깃발로 새 편지를 확인할 수 있어요.</p>',
  soijakActivityHtml_10: '<button type="button" class="btn" data-soijak-guide>롤북 소이작도 안내</button>',
} as const;

/** ui/map-sheet.ts: 소이작도 안내 */
export const SOIJAK_MAP_T = {
  spotCard_access: '<p>배로 찾아가는 기존 관측 부표입니다. 새로운 선착장은 없습니다.</p>',
  spotCard_access_2: '<p>같은 전망대에서 두 물때를 사진으로 남겨요. 보행 연결길은 현장 안내에서 열림을 확인하세요.</p>',
} as const;

/** ui/soijak-panel.ts: 소이작도 안내 */
export const SOIJAK_PANEL_T = {
  sTAGES: '종이 고르기',
  sTAGES_2: '그림 고르기',
  sTAGES_3: '덧그리기',
  sTAGES_4: '모서리 꾸미기',
  sTAGES_5: '접어 보기',
  sTAGES_6: '간직하기',
  pAPER_NAMES_ivory: '미색 도화지',
  pAPER_NAMES_blue: '푸른 편지지',
  pAPER_NAMES_recycled: '재생지',
  bOOKMARK_NAMES_boat: '종이배',
  bOOKMARK_NAMES_pine: '솔잎',
  cOLOR_NAMES_ink: '먹색',
  cOLOR_NAMES_sea: '짙은 바다',
  cOLOR_NAMES_pine: '해송',
  cOLOR_NAMES_brick: '벽돌',
  cOLOR_NAMES_ochre: '황토',
  cOLOR_NAMES_violet: '보라',
  sTICKER_NAMES_gull: '갈매기',
  sTICKER_NAMES_hydrangea: '수국',
  sTICKER_NAMES_pencil: '연필',
  sTICKER_NAMES_shell: '조개무늬',
  bORDER_NAMES_none: '무테',
  bORDER_NAMES_pencil: '연필선',
  bORDER_NAMES_wave: '파도 테두리',
  tITLE_editor: '민서의 작업대',
  tITLE_resume: '오늘의 엽서',
  tITLE_gallery: '화실 보관함',
  tITLE_view: '내 엽서',
  tITLE_placement: '엽서 전시',
  tITLE_letters: '빨간 우체통',
  tITLE_letter: '민서의 편지',
  tITLE_compare: '겹종이와 두 시선',
  tITLE_greeting: '민서의 인사',
  tITLE_saved: '엽서를 간직했어요',
  photoLabel_place: '풀등전망대',
  photoLabel_place_2: '큰풀안 부표',
  photoLabel_place_3: '앨범 사진',
  photoLabel: '썰물',
  photoLabel_2: '밀물',
  photoLabel_3: '일반 사진',
  closeButton: '닫기',
  setup: '소이작도에서 할 일',
  escape: '저장을 확인하고 있어요. 잠시 기다려 주세요.',
  openEditor: '이 탭에만 남긴 초안이 있어요. 새로고침하면 사라져요.',
  openEditor_2: '이어서 만들기',
  openEditor_3: '새 엽서 만들기',
  openEditor_4: '기존 초안을 버리고 새 엽서를 시작할까요?',
  openEditor_5: '보관함 보기',
  editCard: '지금 남겨 둔 초안을 버리고 다른 작품을 열까요?',
  confirm: '확인',
  confirm_2: '취소',
  confirmExit: '아직 저장하지 않은 엽서가 있어요.',
  confirmExit_2: '초안 남기고 나가기',
  confirmExit_3: '변경 버리기',
  checkDraft: '기록이 지워져 초안을 닫았어요.',
  checkDraft_2: '다른 창에서 엽서가 바뀌었어요. 지금 그린 그림을 새 엽서에 남길까요?',
  checkDraft_3: '새 내용 보기',
  checkDraft_4: '별도 엽서로 보관',
  checkDraft_5: '면의 사진이 바뀌었어요. 새 그림을 확인해 주세요.',
  checkDraft_6: '이 그림으로 계속',
  checkDraft_7: '다시 고르기',
  refresh_read: '읽었어요',
  refresh_read_2: '읽음',
  stageControls: '이전',
  stageControls_2: '다음',
  faceControls: '면',
  preview: '그림을 펼치는 중…',
  preview_2: '면 엽서',
  previewPair: 'A면',
  previewPair_2: 'B면',
  renderEditor: '지금은 엽서를 열람할 수만 있어요.',
  renderEditor_2: '보관함',
  renderEditor_3: '엽서 ',
  renderEditor_4: ' · 수정 ',
  renderEditor_5: '엽서 만들기 단계',
  paperStage: '표지와 책갈피',
  paperStage_2: '종이',
  paperStage_3: '책갈피',
  photoStage_art: '수평선',
  photoStage_art_2: '모래톱',
  photoStage: '민서의 밑그림',
  photoStage_2: '추천 두 면',
  photoStage_3: '두 물때',
  photoStage_4: '두 시선',
  photoStage_5: '사진 비교',
  photoStage_6: '전망대 촬영 위치 보기',
  photoStage_7: '큰풀안 촬영 위치 보기',
  photoStage_8: '찍은 곳과 물때가 모두 달라요.',
  photoStage_9: '내 사진',
  photoStage_10: '찍은 사진이 없어도 민서의 그림으로 엽서를 접을 수 있어요.',
  photoStage_11: '부표 ',
  photoStage_12: ' · 전망대 ',
  photoStage_13: '두 시선의 물때 선택',
  drawStage: '색',
  drawStage_2: '굵기',
  drawStage_3: '지우개',
  drawStage_4: '이 면의 선 지우기',
  drawStage_5: '이 면에 그린 선만 모두 지울까요?',
  drawStage_6: '선 지우기',
  historyButtons: '되돌리기',
  historyButtons_2: '다시 하기',
  editCanvas: '면 ',
  editCanvas_2: '그림 그리는 종이',
  editCanvas_3: '스티커 배치하는 종이',
  decorStage: '테두리',
  decorStage_2: '스티커 ',
  decorStage_3: '옮길 스티커 선택',
  decorStage_4: '이동',
  decorStage_5: '← 왼쪽',
  decorStage_6: '↑ 위',
  decorStage_7: '↓ 아래',
  decorStage_8: '→ 오른쪽',
  decorStage_9: '크기',
  decorStage_10: '배',
  decorStage_11: '회전',
  decorStage_12: '이 스티커 지우기',
  decorStage_label: '뒷면 글귀 (공용 · 두 줄)',
  decorStage_count: ' / 32자',
  decorStage_13: '글귀',
  foldStage: '표지',
  foldStage_2: '접기',
  foldStage_3: '펼치기',
  saveStage: '최종 표지 · ',
  saveStage_2: '남은 보관함 ',
  saveStage_3: '칸 / 12칸',
  saveStage_4: '보관함이 찼어요. 작품 하나를 정리하거나 기존 작품을 이어서 꾸며 주세요.',
  saveStage_5: '보관함에서 자리 만들기',
  saveStage_6: '엽서 저장',
  saveStage_7: '저장소를 사용할 수 없어 이번 접속 동안만 간직할 수 있어요.',
  saveDraft: '엽서를 간직하고 있어요…',
  saveDraft_2: '저장을 마치지 못했어요. 초안은 그대로 있어요.',
  renderSaved: '저장한 엽서',
  renderSaved_2: '이번 접속 동안 엽서를 간직했어요.',
  renderSaved_3: '엽서를 저장했어요. 전시를 하지 않아도 보관함에 남아요.',
  renderSaved_4: '그림대에 꽂기',
  renderSaved_5: '선실에 두기',
  renderSaved_6: '그냥 간직하기',
  openGallery: ' / 12장',
  openGallery_2: '새로 만들기',
  openGallery_3: '처음 만들기',
  openGallery_4: '민서의 예시 두 면',
  openGallery_5: '엽서 열기',
  openGallery_6: '이어서 꾸미기',
  openGallery_7: '삭제',
  openGallery_8: '겹종이와 두 시선 보기',
  confirmDelete_locations: '마당 그림대',
  confirmDelete_locations_2: '선실',
  confirmDelete: '이 엽서를 삭제할까요? ',
  confirmDelete_2: '의 전시는 내려가요. ',
  confirmDelete_3: '이 엽서의 답장 대상이 해제돼요. ',
  confirmDelete_4: '사진 원본과 이미 받은 편지는 남아요.',
  confirmDelete_5: '엽서 삭제',
  openCard: 'A면 보기',
  openCard_2: 'B면 보기',
  openCard_3: '두 면 펼치기',
  openCard_4: '표지 ',
  openCard_5: '면 · ',
  openCard_6: ' 책갈피',
  openCard_7: '새 작품으로 저장',
  openCard_8: '편지로 돌아가기',
  openCard_9: '보관함으로 돌아가기',
  renderPlacement: '그림대 엽서',
  renderPlacement_2: '선실 엽서',
  renderPlacement_3: '종이와 연필 밑그림',
  renderPlacement_4: '접힌 항해 지도 그림',
  renderPlacement_5: '아직 간직한 엽서가 없어요.',
  renderPlacement_6: '돌아가기',
  renderPlacement_label: '전시할 엽서',
  renderPlacement_o: '번 · ',
  renderPlacement_7: '전시 미리보기',
  renderPlacement_8: '보일 면',
  renderPlacement_9: '집게 위치',
  renderPlacement_10: '왼쪽',
  renderPlacement_11: '오른쪽',
  renderPlacement_12: '여기에 꽂기',
  renderPlacement_13: '그림대에 엽서를 꽂았어요.',
  renderPlacement_14: '선실에 엽서를 두었어요.',
  renderPlacement_15: '그림대에서 내리기',
  renderPlacement_16: '선실에서 내리기',
  renderPlacement_17: '전시만 내렸어요. 원본은 보관함에 남아요.',
  commitAction: '저장하지 못했어요. 최신 기록을 확인해 다시 시도해 주세요.',
  openLetters: '우체통에 편지 한 통이 기다리고 있어요. 읽은 편지를 정리하면 도착해요.',
  openLetters_2: '지금은 도착한 편지가 없어요.',
  openLetters_3: '새 편지',
  openLetters_label: '정리',
  openLetters_4: ' 정리',
  openLetters_remove: '읽은 편지 정리',
  openLetters_remove_2: '선택한 읽은 편지 ',
  openLetters_remove_3: '통을 정리할까요?',
  renderLetter: '민서',
  renderLetter_2: '네 음이 작은 배 그림을 완성해요',
  renderLetter_3: '해당 엽서의 뒷면',
  renderLetter_4: '지금 엽서',
  renderLetter_5: '지금 엽서 보기',
  renderLetter_6: '원본 엽서는 없지만 편지는 남아 있어요. 편지만 읽기',
  renderLetter_7: '다시 듣기',
  renderLetter_8: '읽음으로 저장했어요.',
  renderLetter_9: '편지 목록',
  renderCompare: '읽지 못한 사진은 민서의 그림으로 대신 표시 중이에요.',
  renderCompare_2: ' 부표 · ',
  renderCompare_3: ' 전망대',
  renderCompare_4: '두 자리가 달라서 사진을 나란히 펼쳤어요.',
  renderCompare_5: '촬영 구도가 확인되지 않아 사진을 나란히 펼쳤어요.',
  renderCompare_6: '겹종이 연습 · 민서의 예시 그림 두 장',
  renderCompare_7: '사진 한 장과 민서의 예시 그림',
  renderCompare_8: '같은 전망대의 두 물때 · 민서의 스케치',
  renderCompare_caption: '민서의 예시 그림',
  renderCompare_9: '겹종이 · 방향키와 Home, End로 덮거나 젖히기',
  renderCompare_turn: '종이 젖히기',
  renderCompare_turn_2: '종이 덮기',
  renderCompare_10: '민서의 스케치 숨기기',
  renderCompare_11: '민서의 스케치 보이기',
  renderCompare_12: '순서 바꾸기',
} as const;
