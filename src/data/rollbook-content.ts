/**
 * 인천 섬항해록 그림 롤북. 게임의 조작과 물때 학습을 위한 정적 콘텐츠다.
 * 출처: 이 저장소의 HUD_T/TIDE_T/WALK_T/JOURNAL_T, PlayInput, PlaySession,
 * PhotoFlow, MapTabs, 권역 설명 및 접근 등급. 삽화는 원리 설명용 창작 그림이다.
 * 실측 지도·관광지 실제 사진·현실의 조위 예측으로 쓰지 않는다.
 */
import { enableGimpoObservation } from './neighbors';
import { enableGimpoTraining } from '../gimpo/entry';
import { SOIJAK_FEATURES, type SoijakFeatures } from './soijak-content';
import type { SailingFeatures } from '../play/sailing-features';
import type { UnderseaFeatures } from '../play/undersea';
import { SEAWAY_T } from '../ui/texts';
import { resolveSeungbongFeatures } from '../seungbong/features';
const sbFeatures = () => resolveSeungbongFeatures(import.meta.env, typeof location === 'undefined' ? '' : location.search, import.meta.env.DEV, 'ijak');

export interface RollbookCard {
  readonly id: string;
  readonly title: string;
  readonly caption: string;
  readonly body: string;
  readonly image: `${string}.webp`;
  readonly alt: string;
}

export interface RollbookSection {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly cards: readonly RollbookCard[];
}

// 실제 조작 버튼과 같은 빌드 조건을 사용해 끈 기능을 안내하지 않는다.
const speedboatHelp = import.meta.env.DEV || import.meta.env.VITE_SPEEDBOAT !== '0'
  ? ' 배에 탄 채 깊은 바다를 향하면 T 또는 [쾌속정]으로 바꿀 수 있습니다. 얕은 곳이나 방파제에 가까워지면 탐사선으로 돌아옵니다. 내리기 전에는 탐사선으로 완전히 돌아와야 합니다.'
  : '';

/** 원래 네 활동을 그린 창작 삽화는 하위 스위치에 관계없이 유지하되, 안내는 켜진 조작만 약속한다. */
export function soijakRollbookSection(features: SoijakFeatures): RollbookSection {
  return {
    id: 'soijak-remaster',
    title: '소이작도 · 흰 종이에 남긴 바다',
    summary: '민서의 화실에서 바다를 두 번 바라보고 느긋하게 돌아오세요. 게임 안의 창작 공간이며 실제 시설이나 통행을 안내하는 자료가 아닙니다.',
    cards: [
      {
        id: 'soijak-yard',
        title: '흰 종이를 따라가요',
        caption: '민트 지붕 화실과 주황 귀항 표식',
        body: '소이작 선착장에서 안전하게 하선한 뒤 흰 종이 표식을 따라 민서의 민트 지붕 화실과 그림대를 찾아요. 살펴본 길이 안전할 때 같은 사다리로 배에 돌아가세요. '
          + (features.editor ? '첫 엽서는 사진 없이도 만들 수 있습니다. A·B면에 마음에 드는 밑그림과 획을 남겨 접고 표지와 책갈피를 고른 뒤 저장하세요. ' : '새 엽서 만들기는 현재 열려 있지 않습니다. ')
          + (features.promenade ? '전망대 길은 현장 안내로 열림을 확인하고, 닫혀 있으면 항구 마당에서 쉬세요.' : '전망대 연결길은 현재 열리지 않아 항구 마당을 살펴보고 돌아오세요.')
          + ' 그림 속 화실과 인물은 창작 설정입니다.',
        image: 'soijak-yard.webp',
        alt: '배에서 보이는 민트 지붕 화실과 흰 종이 표식, 주황 귀항 표식이 같은 사다리와 내 배를 가리키는 그림',
      },
      {
        id: 'soijak-tides',
        title: '같은 자리의 두 물때',
        caption: '같은 전망에서 밀물과 썰물 사이의 모래톱 선을 찾아요',
        body: '소이작도 풀등전망대에서 같은 관측 지점의 밀물·썰물 사진을 각각 남겨요. '
          + (features.editor ? '엽서에서 같은 자리의 두 사진만 겹쳐 보며 얇은 종이를 열고 닫아 바닷물과 모래톱 선의 차이를 찾으세요. 민서의 연필선은 사진이 없는 칸의 스케치이며 실제 사진이나 지금의 물때가 아닙니다. ' : '그림의 얇은 종이와 민서의 연필선은 관측 원리를 소개하는 스케치입니다. 새 엽서 편집은 현재 열리지 않습니다. ')
          + '현실에서 모래톱으로 들어가도 되는지는 실제 물때표와 출입 안내를 따로 확인해야 합니다.',
        image: 'soijak-tides.webp',
        alt: '같은 전망대 물결 사진 위에서 한 손이 얇은 종이를 넘기자 낮은 물때의 모래톱 선이 드러나는 그림',
      },
      {
        id: 'soijak-views',
        title: '배와 전망대의 두 시선',
        caption: '큰풀안 앞 부표와 풀등전망대는 서로 다른 자리예요',
        body: '큰풀안 앞 관측 부표는 배로 찾아가요. 소이작도 풀등전망대 사진은 높은 곳에서 본 바다예요. 서로 다른 지점의 한 장씩은 같은 자리의 두 물때가 될 수 없어요. '
          + (features.editor ? '이 두 시선은 엽서 두 면에 나란히 펼쳐 비교할 수 있습니다. 사진이 없는 칸은 그림으로 둘 수 있어요. ' : '두 그림을 나란히 놓고 관측 위치가 다른 점을 살펴보세요. ')
          + '새 선착장은 없어요. 게임의 관측 위치와 그림은 실제 바다 통행을 보장하지 않습니다.',
        image: 'soijak-views.webp',
        alt: '왼쪽 큰풀안 앞 부표에서 배로 보는 낮은 시선과 오른쪽 풀등전망대의 높은 시선, 아래 두 위치 표시를 비교한 그림',
      },
      {
        id: 'soijak-mail',
        title: features.mail ? '돌아오면 편지가 와요' : '그림대와 선실에 남긴 기록',
        caption: features.mail ? '우체통 깃발과 그림대 집게, 배 안의 액자' : '창작 삽화의 그림대 집게, 배 안의 액자',
        body: (features.editor && features.mail
          ? '엽서를 저장하고 소이작항에서 정상 출항하여 항구 밖으로 항해한 뒤 재하선해 마당을 방문하면 같은 작품 버전에 한 번 답례 편지가 옵니다. 올라간 우체통 깃발을 확인하고 편지 본문을 읽은 뒤 읽음으로 남겨요. '
          : features.mail ? '새 엽서를 만드는 기능은 현재 열려 있지 않습니다. 받은 편지는 보관함에서 읽을 수 있습니다. '
          : '새 답례 편지를 받는 기능은 현재 열려 있지 않습니다. 우체통 깃발은 그림 속 창작 안내예요. ')
          + (features.mail && features.music ? '음악은 소리 설정에 따라 들을 수 있고 편지는 무음으로도 읽을 수 있습니다. ' : '')
          + (features.editor ? '저장한 작품을 그림대에 꽂거나 선실에 둘 수 있습니다. ' : '')
          + '전시 해제는 원본 삭제가 아니며, 작품을 지워도 이미 받은 편지는 남습니다. 항해록 전체 삭제는 소이작도 작품과 편지도 지웁니다. 개인 기록은 내 기기 안에 남습니다.',
        image: 'soijak-mail.webp',
        alt: '올라간 빨간 우체통 깃발, 집게로 걸린 내 엽서, 배 안의 작은 액자와 편지 확인을 구별한 그림',
      },
    ],
  };
}

export function rollbookSections(gimpo: boolean, features: SoijakFeatures, deokjeokTest = isDeokjeokTestEnabled(typeof location === 'undefined' ? '' : location.search), seungbong = sbFeatures().harbor, sbWalk = import.meta.env.VITE_SEUNGBONG_WALKWAY !== '0'): readonly RollbookSection[] {
  const sbListen = seungbong && import.meta.env.VITE_SEUNGBONG_LISTENING !== '0';
  const sbExhibit = seungbong && import.meta.env.VITE_SEUNGBONG_EXHIBIT !== '0';
  const sbReply = seungbong && import.meta.env.VITE_SEUNGBONG_REPLY !== '0';
  const sbConcert = seungbong && import.meta.env.VITE_SEUNGBONG_CONCERT !== '0';
  return [
  {
    id: 'start',
    title: '첫 항해와 조작',
    summary: '출항한 뒤 배를 몰고, 시점을 바꾸며 서해의 풍경을 살펴봅시다.',
    cards: [
      {
        id: 'launch',
        title: '큰풀안 앞바다로 출항',
        caption: '물때를 살피며 모래톱을 찾아가는 작은 배',
        body: '시작 화면에서 [출항하기]를 누르면 대이작도 권역의 큰풀안 앞바다에서 항해를 시작합니다. 물때 시계와 해도를 보며 남쪽 풀등을 찾아가세요. 물이 빠지면 수면 아래 숨은 모래빛이 드러납니다.',
        image: 'launch.webp',
        alt: '아이보리 선체와 청록색 조타실을 가진 작은 배가 섬 앞바다를 항해하는 삽화',
      },
      {
        id: 'controls',
        title: '배 몰기와 걷기',
        caption: '컴퓨터 키보드와 휴대폰 조이스틱으로 이동',
        body: '컴퓨터는 W·A·S·D 또는 방향키, 휴대폰은 왼쪽 아래 조이스틱을 사용합니다. 배에선 앞뒤 가속과 좌우 조향, 육지에선 바라보는 방향을 기준으로 걷습니다. 얕은 곳에서는 미리 속도를 줄이세요. 설정에서 레버 조종을 켜면 속도를 한 칸씩 정해 두고 달릴 수 있습니다. 걸을 때 컴퓨터는 Shift, 휴대폰은 달리기 단추를 누르고 있으면 달립니다. 물이 찬 곳에서는 달릴 수 없습니다.' + speedboatHelp,
        image: 'controls.webp',
        alt: '키보드 조작과 손가락으로 움직이는 둥근 조이스틱을 보여 주는 삽화',
      },
      {
        id: 'viewpoint',
        title: '시점으로 길 찾기',
        caption: '가까운 시점으로 항해하고 높은 시점으로 주변 살피기',
        body: 'V 또는 [높이 보기]로 넓은 바다와 모래톱의 위치를 한눈에 확인하세요. 다시 누르면 가까운 시점으로 돌아옵니다. 롤북을 읽는 동안에는 게임 시간이 멈춥니다. 화면을 끌면 카메라를 돌려 주변을 살필 수 있습니다. 걸을 때는 카메라가 몸 뒤로 천천히 따라 돌고, 끌어서 돌려 둔 화면은 다시 움직이면 뒤로 돌아옵니다.',
        image: 'viewpoint.webp',
        alt: '배 뒤에서 바라본 바다와 하늘에서 내려다본 바다를 비교한 삽화',
      },
    ],
  },
  {
    id: 'tide',
    title: '물때 읽기',
    summary: '같은 장소라도 밀물과 썰물, 사리와 조금에 따라 모습이 달라집니다.',
    cards: [
      {
        id: 'tide-cycle',
        title: '밀물과 썰물',
        caption: '물이 빠지면 모래톱이 드러나고 다시 차면 사라져요',
        body: '밀물은 물이 들어오고, 썰물은 물이 빠지는 변화입니다. 게임 속 물 높이가 낮아질 때 풀등과 바닷길 일부가 물 위로 드러납니다. 같은 풍경을 두 물때에 비교해 보세요.',
        image: 'tide-cycle.webp',
        alt: '같은 모래톱이 낮은 물에서는 넓게 드러나고 높은 물에서는 잠긴 두 풍경',
      },
      {
        id: 'tide-clock',
        title: '물때 시계의 점선',
        caption: '모래톱 꼭대기 높이와 움직이는 물 높이를 비교해요',
        body: '왼쪽 위 물때 시계에 지금 물 높이, 오르내리는 방향, 다음 썰물·밀물 예상 게임 시각이 표시됩니다. 곡선이 모래톱 꼭대기 점선 아래로 내려가면 모래가 드러납니다. [썰물로]와 [밀물로]는 게임 속 시간을 건너뜁니다.',
        image: 'tide-clock.webp',
        alt: '물 높이 곡선이 모래 언덕의 꼭대기 높이 기준선을 위아래로 지나는 개념 삽화',
      },
      {
        id: 'spring-neap',
        title: '사리와 조금 비교',
        caption: '크게 드나드는 물과 작게 드나드는 물',
        body: '사리는 물이 크게 드나드는 때, 조금은 작게 드나드는 때입니다. 설정에서 [사리 무렵으로], [조금 무렵으로]를 골라 같은 모래톱을 비교하세요. 조금에는 물이 덜 빠져 풀등이 드러나지 않을 수도 있습니다.',
        image: 'spring-neap.webp',
        alt: '높은 물과 낮은 물의 차이가 큰 때와 작은 때를 비교한 개념 삽화',
      },
    ],
  },
  {
    id: 'travel',
    title: '배와 도보 탐험',
    summary: '물의 깊이를 읽고 천천히 접근한 뒤, 배로 돌아올 길을 기억합시다.',
    cards: [
      {
        id: 'shallow-water',
        title: '얕은 물에서 배 조종하기',
        caption: '배는 충분한 수심이 있는 곳으로 다녀요',
        body: '게임의 배는 물속에 잠기는 깊이(흘수)가 0.7 게임 m입니다. 너무 얕으면 앞으로 갈 수 없고 배가 얹힐 수 있습니다. [밀어내기]가 켜지면 E 또는 버튼을 사용하세요. 주변이 모두 얕다면 물이 들 때까지 기다립니다.',
        image: 'shallow-water.webp',
        alt: '청록색 바다에서 얕은 모래톱을 앞에 두고 속도를 줄이는 배',
      },
      {
        id: 'disembark',
        title: '내리기',
        caption: '배는 깊은 쪽에 두고 가까운 마른 모래로 내려요',
        body: '마른 땅 가까이 배를 천천히 몰아 [내리기]가 켜질 때 E 또는 해당 버튼을 누릅니다. 배는 닻을 내리고, 상황에 따라 더 깊은 쪽으로 옮겨 정박합니다. 모래 위 발자국과 얕은 물에서의 파문을 살펴보세요. 선착장에서는 배의 머리를 바다로 향하게 한 뒤 천천히 후진해 사다리 옆에 정렬합니다. 수심·높이·육지 통로가 맞아 [선착장에 내리기]가 켜지면 원래 자리에 배를 계류하고 상판으로 내려요.',
        image: 'disembark.webp',
        alt: '정박한 배 가까운 모래톱에 내려선 모자와 주황색 조끼를 입은 여행자',
      },
      {
        id: 'return-boat',
        title: '배에 다시 오르기',
        caption: '깊은 물로 뛰어들지 말고 배 가까운 물가로 돌아와요',
        body: '걸을 때는 깊은 물로 나아갈 수 없으며 얕은 물에서는 걸음이 느려집니다. 배 가까운 물가로 돌아가 [배에 오르기]가 켜지면 E 또는 버튼을 누르세요. 선착장에서 내렸다면 내 배 표식을 따라 같은 사다리로 돌아갑니다. 수심이나 높이가 부족하면 안전한 발판에서 다음 승선 때까지 기다린 뒤 직접 배에 오르세요. 귀환 조건이 맞지 않아 갇혔을 때는 안전한 출발지 복구를 선택할 수 있습니다. 걷는 동안 위험한 물때로 시간을 건너뛰는 기능은 제한됩니다.',
        image: 'return-boat.webp',
        alt: '모래톱에 난 발자국을 따라 정박한 작은 배 가까운 물가로 돌아오는 여행자',
      },
    ],
  },
  {
    id: 'chart',
    title: '해도와 섬 카드',
    summary: '게임 속 항해 구역과 인천 전체 섬 목록을 구별하고 접근 등급을 읽어요.',
    cards: [
      {
        id: 'local-map',
        title: '지금 바다의 해도',
        caption: '모래톱, 얕은 물, 깊은 물을 색으로 구분하는 지도',
        body: 'M 또는 상단 [해도]에서 [이 바다] 탭을 열어 보세요. 늘 마른 땅, 드러난 모래, 얕은 곳과 깊은 곳을 색 설명으로 구분합니다. 점선 고리의 모래톱 자리와 관측 지점, 현재 배 또는 사람 위치를 확인합니다. 선착장 닻 표식이나 장소 목록, 통합 검색을 선택하면 양쪽 접안 지점의 수심과 상태, 섬 카드를 볼 수 있습니다. 해도의 수심 조건은 원거리 안내입니다. 실제 하선 버튼은 현장에서 배의 방향·속력·수심·통로를 다시 확인합니다. 오른쪽 위의 작은 해도를 눌러도 열려요(설정에서 끌 수 있어요).',
        image: 'local-map.webp',
        alt: '섬 윤곽과 모래톱, 청록 계열 수심 색을 사용하는 가상 지도 개념 삽화',
      },
      {
        id: 'incheon-map',
        title: '인천 전체 살펴보기',
        caption: '섬을 목록과 대표 위치에서 찾아볼 수 있어요',
        body: '[인천 전체] 탭에서는 섬의 점을 눌러 이름과 접근 등급을 볼 수 있습니다. 확대·축소하거나 지도와 이름순 목록을 살펴보세요. 대표점 없는 섬은 목록에만 있고 점선 고리는 지형에 근거한 위치 제안입니다. 지도의 점이 권역 이동이나 실제 상륙 가능을 뜻하지는 않습니다.',
        image: 'incheon-map.webp',
        alt: '여러 섬과 위치 표시점이 놓인 인천 해역을 상징하는 가상의 군도 지도',
      },
      {
        id: 'access-grades',
        title: '접근 등급과 섬 카드',
        caption: '모든 섬에 배를 대거나 내릴 수 있는 것은 아니에요',
        body: '등급은 ① 걷는 섬, ② 내리는 곳만, ③ 물때에 걷는 곳, ④ 바다에서 보는 섬, ⑤ 멀리서만 보는 섬, ⑥ 그리지 않는 것으로 나뉩니다. 확인 전 등급은 초안입니다. 카드가 열리는 지역에서는 상단 섬 카드 또는 C로 소개와 안전·보호 문구를 확인하세요.',
        image: 'access-grades.webp',
        alt: '부두가 있는 섬, 바다에서 바라보는 섬, 멀리 보이는 섬을 보여 주는 개념 삽화',
      },
    ],
  },
  {
    id: 'islands',
    title: '대이작도 권역 탐험',
    summary: '기본 항해 권역의 풀등, 섬 전망 지점, 물때에 나타나는 바닷길을 관찰하세요.',
    cards: [
      {
        id: 'puldeung',
        title: '대이작도 앞 풀등',
        caption: '물 밖으로 나타나는 넓고 낮은 모래톱',
        body: '물을 따라 모습을 바꾸는 풀등은 이 게임의 첫 탐험 목표입니다. 썰물에 해도에서 모래톱을 찾고 가까이 다가가 발견 도장을 받아 보세요. 내릴 수 있을 때만 걷고, 게임 속 해양보호구역인 풀등 일대에서는 생물이나 모래를 가져가는 대신 관찰하고 사진을 남깁니다.',
        image: 'puldeung.webp',
        alt: '서해의 얕은 바다 가운데 썰물에 드러난 밝은 모래섬 풀등의 상상 삽화',
      },
      {
        id: 'island-observatory',
        title: '섬 전망 지점 찾기',
        caption: '바위와 해송을 기준 삼아 같은 바다의 변화를 보기',
        body: '해도에 표시된 큰풀안 앞바다, 소이작도 풀등전망대, 승봉도 부두치 해변의 관측 지점을 찾아보세요. 가까워지면 관측 사진이나 섬 카드가 열릴 수 있습니다. 다른 권역의 지형도 일부 시험 중이지만 카드·관측점과 권역 전환이 모두 연결된 것은 아닙니다.',
        image: 'island-observatory.webp',
        alt: '해송과 바위가 있는 섬 전망 지점에서 넓은 서해를 내려다보는 상상 삽화',
      },
      {
        id: 'mokseom-road',
        title: '목섬 바닷길 관찰',
        caption: '물이 빠지면 이어지고 밀물에는 다시 갈라지는 길',
        body: '해도에서 목섬 바닷길 자리를 찾아 물이 낮아지는 동안 가까이서 관찰해 보세요. 길이 드러날 때 발견 도장이 생깁니다. 실제 지형과 달리 게임용으로 만든 바닷길이므로 현실의 통행 여부를 판단하는 데 쓰면 안 됩니다.',
        image: 'mokseom-road.webp',
        alt: '썰물의 밝은 모래 길이 작은 섬과 가까운 해안을 이어 주는 상상 삽화',
      },
    ],
  },
  {
    id: 'photo',
    title: '사진과 물때 비교',
    summary: '사진으로 풍경을 기록하고 같은 관측점의 물 높이 변화를 비교하세요.',
    cards: [
      {
        id: 'free-photo',
        title: '일반 사진 남기기',
        caption: '항해와 탐험 중 마음에 드는 풍경을 기록',
        body: '관측 지점 밖에서는 F 또는 [사진]을 한 번 누르면 현재 보이는 장면이 앨범에 들어갑니다. 높은 시점과 가까운 시점을 바꿔 다양한 풍경을 기록해 보세요. 물때 경고가 뜨는 중에는 사진보다 배로 돌아가는 일이 먼저입니다.',
        image: 'free-photo.webp',
        alt: '카메라를 통해 푸른 바다와 섬 풍경을 촬영하는 모습을 그린 삽화',
      },
      {
        id: 'observation',
        title: '관측 지점에서 사진 찍기',
        caption: '같은 자리와 방향의 풍경을 남기는 관측 사진기',
        body: '해도의 관측점이나 게임의 관측 표식에 가까워지면 [사진]이 [관측 사진]으로 바뀝니다. F 또는 버튼으로 사진기를 열고 [찍기] 또는 F를 한 번 더 누릅니다. 물 높이에 따라 썰물·밀물 사진 칸에 저장되며 중간 물때 사진은 앨범에 들어갑니다.',
        image: 'observation.webp',
        alt: '관측 부표 가까이의 바다와 일정한 방향의 촬영 구도를 나타낸 삽화',
      },
      {
        id: 'ghost-pair',
        title: '물때 짝 사진 완성',
        caption: '같은 관측 지점의 썰물·밀물 사진을 나란히 비교',
        body: '같은 지점에서 낮은 물과 높은 물의 사진을 각각 남기면 짝 사진이 됩니다. 사진기에 [지난 사진 겹치기]가 표시되면 지난 그림을 흐리게 겹쳐 모래와 바위가 얼마나 달라졌는지 찾으세요. 항해록에서 두 장을 비교할 수 있습니다.',
        image: 'ghost-pair.webp',
        alt: '같은 위치에서 찍은 썰물과 밀물의 바다 풍경을 겹치고 비교하는 삽화',
      },
    ],
  },
  {
    id: 'journal',
    title: '항해록과 발견',
    summary: '도장, 짝 사진, 물음 카드, 앨범으로 내가 발견한 바다를 다시 살펴요.',
    cards: [
      {
        id: 'discovery-stamps',
        title: '발견 도장 모으기',
        caption: '항해하며 생긴 특별한 발견의 기록',
        body: '풀등 발견, 풀등 꼭대기에 섬, 목섬 바닷길 발견, 물때 짝 사진 완성 등의 도장이 자동으로 기록됩니다. J 또는 상단 [항해록]을 누르면 도장과 당시 게임 시각, 물 높이를 볼 수 있습니다. 롤북은 방법을 설명하고 항해록은 나의 기록을 보관합니다.',
        image: 'discovery-stamps.webp',
        alt: '모래톱과 바다의 그림 도장이 찍힌 펼쳐진 여행 기록장',
      },
      {
        id: 'tide-quiz',
        title: '물음 카드로 생각해 보기',
        caption: '두 사진의 물 높이와 시각 차이를 찾아요',
        body: '관측 사진 두 장이 짝을 이루면 항해록에 물 높이 차이와 바다 시간의 시각 차이가 표시되고 물음 카드가 나타납니다. 풀등이 얼마나 자주 드러날지 생각해 보세요. 조금에는 모래톱이 드러나지 않을 수 있다는 점도 떠올려 봅시다.',
        image: 'tide-quiz.webp',
        alt: '물 높이가 다른 바다 사진 두 장을 옆에 놓고 관찰 질문을 생각하는 그림',
      },
      {
        id: 'album',
        title: '앨범과 저장',
        caption: '내 기기 속에 남는 나만의 항해 사진',
        body: '앨범에는 일반 사진과 중간 물때 사진이 모입니다. 사진은 총 60장까지 저장하며 가득 차면 새 사진을 위해 오래된 앨범 사진을 지울지 묻습니다. 기록과 설정은 기기 안에 저장되고, 저장이 차단된 환경에서는 접속 중에만 기억할 수 있습니다.',
        image: 'album.webp',
        alt: '항해 중 남긴 섬, 모래톱과 바다 사진이 담긴 펼쳐진 앨범',
      },
    ],
  },
  {
    id: 'safety',
    title: '안전과 설정',
    summary: '물이 돌아오면 배로 돌아가고, 편안한 게임 환경을 설정하세요.',
    cards: [
      {
        id: 'rising-warning',
        title: '물이 돌아옵니다',
        caption: '게임의 물때 경고가 뜨면 더 깊이 가지 않아요',
        body: '걷는 동안 경고 띠에 현재 자리로 물이 닿기까지의 게임 내 남은 시간이 표시됩니다. 배 가까운 물가로 곧바로 돌아가세요. 현실에서는 게임의 시간과 수심을 믿지 말고 실제 물때표, 여객선 시간표, 현장 안내와 출입 제한을 확인해야 합니다.',
        image: 'rising-warning.webp',
        alt: '차오르는 물을 뒤로하고 모래톱에서 정박한 배 방향으로 돌아오는 여행자',
      },
      {
        id: 'missed-return',
        title: '물때를 놓쳤을 때',
        caption: '게임에서는 배에서 다시 출발할 수 있어요',
        body: '서 있는 자리까지 물이 깊게 차면 물때 놓침 안내가 뜹니다. [배에서 다시 시작]으로 놀이를 이어 갈 수 있고 점수 벌칙은 없습니다. 실제 바다였다면 구조가 필요한 상황입니다. 현실 갯벌에서는 혼자 가지 않고, 출입금지 구역에 들어가지 않습니다.',
        image: 'missed-return.webp',
        alt: '여행자가 안전하게 배로 돌아와 새 항해를 준비하는 상징적 삽화',
      },
      {
        id: 'settings',
        title: '편안한 여행 설정',
        caption: '시간의 흐름, 소리, 화면 흔들림을 내게 맞게',
        body: '상단 설정에서 게임 시간 압축을 30배·60배·120배로 조절하고 소리, 흔들림 줄이기, 글자 크기를 바꿀 수 있습니다. 성능 보기로 프레임 상태를 살피거나 [처음 물때부터 다시]로 시작 위치와 물때를 되돌릴 수 있습니다. 이 모든 수치는 현실 여행용이 아닌 게임 설정입니다.',
        image: 'settings.webp',
        alt: '항해용 소품과 시간, 소리, 화면 설정을 상징하는 그림',
      },
    ],
  },
  {
    id: 'ijak-remaster',
    title: '대이작도 · 다섯 음으로 건넨 인사',
    summary: '노란 차양 아래 쉬고, 해안 길에서 음을 남겨 다음 입항에 만나세요. 게임의 창작 산책 구역을 설명합니다.',
    cards: [
      {
        id: 'ijak-walk',
        title: '노란 차양과 오형제바위 음악 산책로',
        caption: '대이작항에서 마당, 해안 데크, 음악 전망대로 이어지는 길',
        body: '대이작 선착장에 안전하게 하선한 뒤 잔교를 건너 노란 차양 마당을 찾아보세요. 걸어서 돌아올 수 있는 길가 단서를 지나 오형제바위 음악 전망대에서 잠시 쉽니다. 해송 숲, 구름다리 모티프 전망, 작은풀안·큰풀안은 게임의 검증된 길을 이용하세요. 길이 아직 열리지 않았거나 물때 경고가 보이면 높은 귀항길로 돌아오세요. 그림은 실제 시설 배치와 다릅니다.',
        image: 'ijak-walk.webp',
        alt: '다섯 음판 앞에서 바다와 다섯 바위 윤곽을 바라보는 여행자의 창작 구상도',
      },
      {
        id: 'ijak-music',
        title: '실로폰과 내 인사',
        caption: '도·레·미·솔·라, 한 음부터 다섯 음까지',
        body: '두드려 보기에서 다섯 음판 중 마음에 드는 음을 1~5번 누르고 내 인사로 남기기를 선택하세요. 음 사이의 짧은 쉼도 기억합니다. 정상적으로 대이작항에서 출항하고 항구 밖으로 항해한 다음 돌아와 마당에 들어서면 연옥이 한 번 답례합니다. 무음에서도 숫자와 무늬로 같은 박자를 볼 수 있습니다. 연주 없이 걷거나 내 인사를 다시 들을 수 있습니다.',
        image: 'ijak-music.webp',
        alt: '도 레 미 솔 라의 다섯 음판과 예시 리듬의 간격을 보여 주는 그림',
      },
      {
        id: 'ijak-exhibit',
        title: '연옥의 액자와 두 물때 사진',
        caption: '노란 차양 아래 내 사진과 연필화를 걸어요',
        body: '액자 살펴보기에서 기본 그림이나 항해록 사진을 골라 걸 수 있습니다. 큰풀안 앞 관측 부표에서 찍은 밀물과 썰물 사진만 해당 장소의 두 물때로 비교합니다. 일반 사진은 한 장의 자유 전시에 쓸 수 있습니다. 같은 물때를 다시 찍으면 연결한 액자가 바뀌며, 지워진 사진은 기본 그림으로 돌아갑니다. 개인 기록은 기기 안에 남고 항해록 전체 삭제에 인사와 전시도 포함됩니다.',
        image: 'ijak-exhibit.webp',
        alt: '푸른 바다와 물이 빠져 나온 밝은 모래 띠를 두 액자에 나란히 그린 그림',
      },
    ],
  },
  ...(deokjeokTest ? [{
    id: 'deokjeok-travel',
    title: '덕적도 · 내 배를 알아보는 항구',
    summary: '실제 항구의 위치가 아닌 창작 시험 구역입니다. 안전한 선석과 마른 길에서 한 쌍의 깃발을 만들어요.',
    cards: [
      {id:'dj-travel', title:'다른 바다로 가기', caption:'인천 전체 해도에서 덕적도 선택',
       body:'M 해도에서 인천 전체를 열고 덕적도 이동을 확인하세요. 이동은 바다 시각 30분을 더합니다. 오류가 나거나 배가 조종 불가 상태라면 기존 바다에 머무르고 다시 시도하세요.',
       image:'dj-travel.webp', alt:'대이작도와 덕적도의 두 게임 바다 사이를 배가 이동하는 도식'},
      {id:'dj-berth', title:'돌아서 사다리에 대기', caption:'열린 면과 실제 물때를 확인',
       body:'선착장 가까이에서 제동하고 방향을 맞춘 뒤 기존 내리기 단추를 사용하세요. 시험 부두의 수위가 맞지 않을 때에는 이용 시간을 확인하고 충분히 깊은 대기 수역에서 기다립니다. 육지에서 다시 탈 때에는 처음 내렸던 사다리로 돌아오세요.',
       image:'dj-berth.webp', alt:'잔교 앞에서 회전하고 사다리로 접근하는 배의 시험 조종 도식'},
      {id:'dj-flags', title:'천 두 장 만들기', caption:'모양과 색 그리고 도장을 선택',
       body:'마른 작업대 가까이에서 깃발 만들기를 선택하세요. 같은 무늬를 두 장에 찍고 견본을 보관하거나 정박한 배와 공방 한 쌍에 적용합니다. 저장에 실패하면 견본을 다시 확인하고 이전 상태를 보존하세요.',
       image:'dj-flags.webp', alt:'나란히 찍은 청록색 솔가지 깃발 한 쌍의 창작 그림'},
    ],
  },{
    id:'deokjeok-life',
    title:'덕적도 · 공방에서 보낸 하루',
    summary:'창작 마을에서 꾸미고 다시 항해하며 지난 작품과 풍경을 만나요.',
    cards:[
      {id:'dj-cabin', title:'배와 선실 꾸미기', caption:'안전한 정박 상태에서 외관과 전시 편집',
       body:'도윤의 공방에서 배 외관을, 나루의 소품점에서 선실 여섯 자리를 바꿉니다. 선택 목록에서 호환되는 물건을 고르고 확정하세요. 취소하면 기존 장식이 남고, 정박을 해제하면 기존 조종으로 돌아옵니다.',
       image:'dj-cabin.webp', alt:'작은 선실의 벽과 선반, 책상에 그림과 기념품을 놓은 모형 도식'},
      {id:'dj-return', title:'다시 입항하기', caption:'출항하고 돌아오면 같은 깃발',
       body:'천 한 쌍을 맡기고 같은 사다리에서 정상 승선해 먼바다로 직접 조종합니다. 다시 접근할 때 공방 쪽을 바라보세요. 선회와 물때가 우선이고, 인사를 보지 못했다면 실제 하선 뒤 작업대에서 찾아볼 수 있습니다.',
       image:'dj-return.webp', alt:'항구 공방의 큰 깃발과 항해하는 배의 작은 깃발이 같은 무늬인 그림'},
      {id:'dj-observe', title:'관찰하고 돌아오기', caption:'열린 산책길에서 무늬를 기억',
       body:'솔숲 연습길과 자갈 관찰 자리는 검증을 통과한 경우에만 열립니다. 마른 자리에서 모양을 관찰하고 견본에 응용할 수 있습니다. 닫힌 길은 이용하지 말고 주황색 귀환 표시를 따라 배로 돌아가세요.',
       image:'dj-observe.webp', alt:'마른 숲길과 자갈 관찰 지점에서 구명환 방향표로 돌아오는 도식'},
    ],
  }] as const : []),
  ...(gimpo ? [{
    id: 'gimpo-observation',
    title: '이웃 김포의 섬 관찰',
    summary: '섬의 이야기와 그림을 겹쳐 보며 물길·새·이름·상상의 풍경을 발견해요.',
    cards: [
      {
        id: 'gimpo-find',
        title: '김포 네 섬 찾아보기',
        caption: '해도 목록과 통합 검색으로 이웃 섬의 이야기를 열어요',
        body: '출항한 뒤 [해도]의 [인천 전체] 탭에서 [섬 목록]을 열고 [김포 4곳 보기]를 선택하세요. 통합 검색에서 김포, 형제섬 또는 저어새를 찾아 관찰 카드를 열 수도 있습니다. 인천 섬 명부 197곳과 별도이며, 김포 대표 위치가 확인되기 전에는 지도에 점을 찍지 않고 목록과 검색에서 이야기를 읽습니다.',
        image: 'gimpo-find.webp',
        alt: '김포 네 섬의 이름을 고르는 목록과 다리 아래 물길의 관찰 그림',
      },
      {
        id: 'gimpo-observe',
        title: '기록을 겹쳐 발견하기',
        caption: '다리 아래 물길, 저어새, 두 이름, 상상한 쉼터',
        body: '부래도의 다리 계획 아래 물길, 유도의 과거 조사 기록에 나온 저어새, 형제섬으로도 불리는 김포 독도의 이름, 백마도의 상상한 쉼터를 살펴보세요. [기록 겹쳐 보기]로 단서와 답을 보고 [처음 그림 보기]로 돌아갈 수 있습니다. [자료 보기]에서는 자료의 범위와 시점을 확인합니다. 관찰하는 동안 게임 시간은 멈추고, 빠져나오면 이어집니다.' + (enableGimpoTraining ? ' 부래도·백마도 카드의 [가상 3D 항해 연습]에서는 게임용 모형 권역의 배를 조종하고 정박·하선·산책·재승선을 연습할 수 있어요. 실제 지형이나 항로가 아니며, 유도·김포 독도는 관찰 전용입니다.' : ''),
        image: 'gimpo-observe.webp',
        alt: '부래도 다리 계획, 유도 저어새, 백마도 상상 쉼터를 나란히 보여 주는 그림',
      },
      {
        id: 'gimpo-journal',
        title: '물때 사진에서 지명 기록으로',
        caption: '같은 지점에서 찍은 두 물때 사진으로 김포 독도 이야기를 만나요',
        body: '큰풀안 앞 관측 부표 또는 소이작도 풀등전망대에서 같은 지점의 썰물·밀물 사진을 각각 찍으면 항해록에 김포 독도 이야기 연결이 나타납니다. 독도와 형제섬은 김포에서 같은 섬을 부르는 이름입니다. 서로 다른 지점에서 한 장씩 찍은 것은 짝이 아닙니다. 이야기를 읽어도 사진, 도장, 방문 기록이 새로 생기거나 바뀌지 않습니다. 기록은 기기 안에서 관리하며 저장이 차단되면 접속 중에만 유지될 수 있습니다. 게임에서 읽는 것과 실제 방문 가능 여부는 다르므로 현장 안내를 따로 확인하세요.',
        image: 'gimpo-journal.webp',
        alt: '같은 지점의 썰물과 밀물 비교 그림, 한 섬에 닿는 형제섬과 독도 이름표',
      },
    ],
  } as const] : []),
  ...(features.remaster ? [soijakRollbookSection(features)] : []),

  ...(seungbong ? [{
    id: 'seungbong-remaster', title: '승봉도 · 파도가 쉬는 한 박',
    summary: '승봉도 항구의 마른 자리를 걸으며 바다와 해송을 만나 봅니다.' + (sbListen ? ' 소리를 담을 수 있어요.' : '') + (sbReply ? ' 다음 입항의 소리도 만날 수 있어요.' : ''),
    cards: [
      {id:'seungbong-listen',title:'남색 쉼터에서 방향 고르기',caption:sbListen?'카메라를 돌리면 물결과 솔잎의 비율이 달라져요.':'남색 천막 옆의 마른 자리에서 쉬어요.',
       body:'승봉리항에서 정상적으로 하선한 후 남색 천막 옆의 마른 자리에서 잠깐 멈추세요. '+(sbListen?'바다와 숲을 번갈아 보거나 세 단추와 슬라이더로 비율을 고를 수 있습니다. 소리를 끈 때에도 같은 무늬를 볼 수 있어요.':'새 소리를 담는 기능은 현재 열려 있지 않습니다.'),
       image:'seungbong-listen.webp',alt:'남색 천막 옆의 여행자가 바다 물결과 해송을 돌아보는 창작 삽화'},
      {id:'seungbong-card',title:'10초 소리 엽서 간직하기',caption:sbListen?'자연음은 고정한 배합을 다시 들을 수 있습니다.':'보관함의 기존 기록은 삭제되지 않아요.',
       body:(sbListen?'이대로 담기를 누르고 엽서로 간직하기를 선택하세요. 끝까지 미리듣지 않아도 됩니다.':'새 엽서 만들기는 현재 열려 있지 않습니다.')+' '+(sbExhibit?'꾸미기에서 실제 저장한 사진, 소이작도 그림 엽서 표지, 대이작도 인사를 선택해 연결할 수 있습니다. 원본이 바뀌거나 없어지면 기본 그림과 자연음으로 돌아갑니다. 안전한 정박 상태의 독립 3D 선실에서는 엽서의 양면을 펼치고 접으며 라디오로 보관한 소리를 들을 수 있어요.':'꾸미기와 연결된 자료 전시는 현재 열려 있지 않습니다.'),
       image:'seungbong-card.webp',alt:'기본 해변 그림과 물결 솔잎 무늬 열 칸이 놓인 소리 엽서'},
      {id:'seungbong-return',title:'배를 타고 나갔다 돌아오기',caption:sbReply&&sbConcert?'다음 입항에 무대 앞 빈 박에서 한 소절을 마쳐요.':'정상적인 승하선과 항해를 우선해요.',
       body:'정상적으로 승선하고 실제 항해한 뒤 다시 승봉도에 정상 하선하세요. '+(sbReply?'남색 쉼터 또는 무대 앞에서 예전 소리를 다시 만납니다. ':'새 답례는 현재 열려 있지 않습니다. ')+(sbConcert?(sbReply?'무대에서 잠시 멈추거나 함께 듣기를 누르면 한 줄의 자수를 남길 수 있어요. ':'')+'공연 계절을 고를 수 있어요.':'계절 공연은 현재 열려 있지 않습니다.'),
       image:'seungbong-return.webp',alt:'배로 돌아온 여행자와 마림바 무대, 마지막 한 칸이 빈 연주 무늬'},
      {id:'seungbong-safety',title:'물때를 보고 내 배 찾기',caption:'소리보다 승하선과 위험 경고를 먼저 살펴요.',
       body:'공방 전면과 흔들의자·그네의 안내 위치에서 활동할 수 있습니다. 착석 중 이동 키 또는 Esc로 일어나며, 흔들림 줄이기를 켜면 정지합니다. '+(sbWalk?'해송 숲 입구부터 부두치 해변 전망까지 게임용 729m 산책로가 열려 있습니다. 물때 시계 아래 남은 거리, 예상 시각과 귀환 거리를 확인하세요. 전망에서 사진을 찍고 같은 길로 돌아올 수 있습니다. ':'장거리 산책로는 현재 닫혀 있으니 항구 구역에서 쉬세요. ')+ '물때 경고와 복귀 안내가 보이면 활동을 멈추고 원래 사다리로 돌아가세요. 게임의 물때는 현실의 통행 여부를 판단하는 데 쓰면 안 됩니다.',
       image:'seungbong-safety.webp',alt:'물때 시계와 구명환 표지를 보며 선착장 배로 돌아가는 여행자'},
    ],
  } as const] : []),
  ] as const;
}
export const ROLLBOOK_SECTIONS = rollbookSections(enableGimpoObservation, SOIJAK_FEATURES);


/**
 * 문갑도는 선상에서 즐기는 게임 창작 정원이다.
 * 세 장의 선상 안내는 모든 롤북에 제공하고, 육상 안내는 검증 전 숨긴다.
 */
export const MUNGAP_ROLLBOOK_SECTION: RollbookSection = {
  id: 'mungap-garden',
  title: '문갑도의 꽃과 정원',
  summary: '배에서 작은 화분을 만들고 모종을 나눈 곳에 다시 찾아가 보세요. 문갑도의 정원과 인물은 게임을 위한 상상입니다.',
  cards: [
    {
      id: 'mungap-first-pot',
      title: '배에서 첫 화분 만들기',
      caption: '옹기·모종·물 주기, 작은 해당화 화분을 완성해요',
      body: '시작 화면에서 [문갑도 선상 체험]을 누른 뒤 [출항하기]를 선택하세요. 문갑도 앞 작업 수역에서 일반 탐사선을 중립에 놓고 잠시 멈추면 [배에서 화분 만들기]를 열 수 있습니다. 배가 움직이거나 물이 얕으면 열리지 않습니다. 둥근 화분 또는 사각 화분을 골라 유약과 무늬를 정한 뒤 분홍 해당화를 심고 물을 주세요. 첫 화분의 짧은 성장 연출은 건너뛸 수 있습니다. 저장에 성공한 작품은 배의 받침에 남습니다. 작업 중에는 항해와 바다의 물때 시간이 멈춥니다. 지금은 하선하지 않고 배에서 체험할 수 있어요.',
      image: 'mungap-first-pot.webp',
      alt: '배 위 작업대에서 작은 둥근 옹기에 분홍 해당화 모종을 넣고 물을 주는 창작 삽화',
    },
    {
      id: 'mungap-share-bud',
      title: '화분은 두고 모종 나누기',
      caption: '꽃길 갈림길과 바다 벤치 중 한 곳을 선택하거나 나중에 정해요',
      body: '배에 남는 내 화분을 먼저 확인하고 나눌 모종 한 포기를 골라 보세요. 보낼 곳은 꽃길 갈림길 또는 바다 벤치입니다. 장소와 보낼 모종을 확인하고 보내기를 확정해야 기록이 남습니다. 선택을 취소하거나 미리보기만 하면 선물 수량과 마을 모습은 달라지지 않습니다. 한 모종을 두 자리에 동시에 보낼 수 없고, 내 화분의 색을 나중에 바꾸어도 이웃에게 보낸 꽃은 그대로입니다.',
      image: 'mungap-share-bud.webp',
      alt: '한 포기는 배의 화분에 남고 작은 모종을 갈림길이나 바다 벤치 한 곳에 나누는 개념 그림',
    },
    {
      id: 'mungap-return',
      title: '돌아와서 달라진 곳 찾기',
      caption: '갈림길의 흰 꽃과 옹기, 바다 벤치의 빈 의자를 찾아보세요',
      body: '모종을 보낸 뒤 게임 안에서 배를 직접 몰아 작업 수역의 북쪽 바다로 충분히 나가 계속 이동한 다음 다시 돌아오면 선택한 자리에 이웃의 답례가 생깁니다. 갈림길은 분홍 꽃 옆 흰 꽃과 옹기, 바다 벤치는 빈 의자와 흰 꽃으로 달라집니다. 답례를 가까이 확인한 뒤 새 모종 한 포기를 다른 자리에도 나눌 수 있습니다. 단순 새로고침, 화면 이동 또는 기록 검색만으로는 항해·답례·발견 기록이 새로 생기지 않습니다.',
      image: 'mungap-return.webp',
      alt: '위쪽 갈림길의 흰 꽃과 옹기, 아래쪽 수평선이 보이는 벤치 곁의 새 의자를 비교한 창작 그림',
    },
    {
      id: 'mungap-back-to-boat',
      title: '정원에서 다시 배로',
      caption: '정원 길을 걸을 때도 물때와 실제로 돌아갈 수 있는 길을 먼저 확인해요',
      body: '검증된 창작 육상 경로가 열렸을 때만 정원을 산책합니다. 꽃씨 상점의 열두 꽃, 공방의 열 가지 옹기, 광장의 주민·계절·축제, 나만의 정원을 가까이에서 선택하세요. E는 가까운 대상, G는 정원 도구, B는 가방이며 선석의 승하선이 먼저입니다. 지도 기반 선착장의 공방 체험은 창작 화면이지 실제 마을까지 연결된 길이 아닙니다. 하선했던 배와 같은 선석 면으로 돌아와 사다리의 높이와 승선 안내를 확인하세요. 길이 막혔거나 물이 높고 낮아 승선할 수 없다면 안내에 따라 안전한 곳에서 기다립니다. 게임용 잔교와 물때는 실제 문갑도의 항해·접안·방문 가능 여부를 판단하는 자료가 아닙니다.',
      image: 'mungap-back-to-boat.webp',
      alt: '작은 정원에서 꽃길과 경사판을 거쳐 정박한 배의 올바른 사다리 쪽으로 돌아가는 개념 그림',
    },
  ],
};

/** 통합 선상판 전용 길잡이. 실제 개방 상태에 맞춰 조작 문구를 바꾼다. */
export interface ArchipelagoRollbookOptions {
  readonly enabled: boolean;
  readonly meok?: boolean;
  readonly shore?: boolean;
  readonly pottery?: boolean;
  readonly cabin?: boolean;
  readonly music?: boolean;
  readonly landDeokjeok?: boolean;
  readonly landSoya?: boolean;
  readonly landMungap?: boolean;
  readonly bridgeNavigation?: boolean;
  readonly bridgeWalk?: boolean;
  readonly tidalWalk?: boolean;
  readonly mappedDowu?: boolean;
  readonly mappedSoya?: boolean;
  readonly mappedSoyaLinked?: boolean;
  readonly mappedMungap?: boolean;
  readonly mappedBridge?: boolean;
  readonly seonmi?: boolean;
}

/** 개인 항해 자료를 읽지 않는, 게임 원리·조작만 담은 일곱 장. 삽화는 기존 참고 그림을 재사용한다. */
export function archipelagoRollbookSections(flags: ArchipelagoRollbookOptions): readonly RollbookSection[] {
  if (!flags.enabled) return [];
  return [
    {
      id: 'arch-meok', title: '두 산 사이의 물빛',
      summary: '먹도(검은 섬)와 덕적도의 윤곽 사이로 드러나는 바다를 살피는 게임 속 수묵화 관찰입니다.',
      cards: [{
        id: 'arch-meok-view', title: '두 산 사이의 물빛',
        caption: '참고 삽화 · 바다 위에서 바라보는 섬의 실루엣',
        body: (flags.meok
          ? '해도에서 먹도 관측 시작과 관측 끝을 확인하고 두 표식 사이를 안전한 수심에서 직접 항해하세요. 두 산 사이의 물빛이 가까워져 맞닿거나 다시 갈라지는 순간을 관측창으로 살펴봐요. 먹빛 능선이 담기면 중립으로 멈추고 [담은 그림 보기]를 열어 검토한 뒤 [남기기]를 눌러요. 해도의 표식을 누르거나 그림만 열어 보는 일은 관측이 아닙니다. '
          : '먹빛 윤곽 담기 기능은 현재 열려 있지 않습니다. 섬의 풍경만 바라보세요. ')
          + '짙은 암석과 하얀 포말, 멀리 나는 물새는 게임 풍경이에요. 먹도에서는 배 위에서만 관찰합니다. 그림은 실제 섬의 높이·통행·관측 위치를 기록한 사진이 아닙니다.',
        image: 'island-observatory.webp',
        alt: '바위와 해송 사이로 멀리 바다를 보는 기존 전망 관찰 참고 그림',
      }],
    }, {
      id: 'arch-shore', title: '물이 그린 한 줄',
      summary: '소야도 서쪽 선상 물결 도감에서 같은 시점·같은 위치의 물때 차이를 이해합니다.',
      cards: [{
        id: 'arch-shore-view', title: '물이 그린 한 줄',
        caption: '참고 삽화 · 같은 전망에서 물이 닿은 두 선 비교',
        body: (flags.shore
          ? '해도에서 소야도 선상 물결 지점을 확인하고 일반 탐사선을 안전한 수심에서 중립에 놓아 멈춰요. [물결선 뜨기]가 열리면 고정 시점으로 물결 도감을 살펴보고 [이 선 남기기]로 저장하세요. [이전 그림과 비교]에서 같은 구도와 판본의 두 물때를 겹쳐 봐요. 비교할 내 기록이 없다면 이 장의 예시 그림을 보세요. 예시는 내 기록이나 소재가 되지 않습니다. '
          : '소야도의 선상 물결 관측 기능은 현재 열려 있지 않습니다. 그림 속 비교 예시의 원리만 살펴보세요. ')
          + (flags.mappedBridge ? '공개지도 기반 모형에서는 진리도우선착장에서 교량을 건너 소야로 일부까지 걸을 수 있어요. ' : '')
          + (flags.mappedSoyaLinked ? '소야 나룻개 방면에서 게임용 잔교와 고가 보도를 지나 교량까지 왕복할 수 있어요. 이 건조 연결로는 게임 지형에서 검증한 창작 경로입니다. ' : flags.mappedSoya ? '소야 나룻개 방면의 지도 기반 모형 잔교에도 게임 물때에 맞춰 직접 접안하고 사다리로 내려 게임용 고가 연결보도와 짧은 산책로를 왕복할 수 있어요. 연결보도는 실제 시설 측량이 아니며 여객선 운항·현실 접안 허가를 뜻하지 않습니다. ' : flags.mappedBridge ? '소야도 직접 접안은 아직 닫혀 있습니다. ' : '')
          + (flags.landSoya ? '소야도의 창작 체험 잔교에서 배를 묶고 사다리로 올라가면 검증된 게임 동선을 따라 그림도감·캠핑·별빛 관측 장소를 이용할 수 있어요. 같은 잔교로 돌아와 배에 올라타세요. ' : '')
          + '서쪽 선상 물결은 소야도 동쪽 바닷길의 통행 가능 여부를 알려 주지 않습니다. 게임 속 조위는 실제 물때표가 아닙니다.',
        image: 'soijak-tides.webp',
        alt: '소이작도에서 같은 전망의 두 물때를 비교하는 기존 원리 설명 참고 그림',
      }],
    }, {
      id: 'arch-pot', title: '배 위의 옹기',
      summary: '문갑도 앞바다에서 화분에 해당화 모종을 심어요. 정원과 작업대는 게임 창작 설정입니다.',
      cards: [{
        id: 'arch-pot-guide', title: '배 위의 옹기',
        caption: '참고 삽화 · 모종을 심고 물을 주는 배 위 작업대',
        body: '해도에서 문갑도 선상 작업대 위치를 확인한 뒤 안전하게 직접 접근하세요. 일반 탐사선을 중립에 놓고 잠시 멈추면 [배에서 화분 만들기]를 열 수 있습니다. 기본 화분에 유약과 무늬를 골라 해당화를 심고 물을 주세요. '
          + (flags.pottery
            ? '여행 기록을 갖고 있다면 원래 화분 무늬 위에 먹도 산을 넣거나 아래 띠를 소야도 물결로 꾸며요. 사용할 수 있는 기록만 선택됩니다. '
            : '여행 기록으로 화분에 새 무늬를 더하는 기능은 현재 열려 있지 않습니다. 기본 무늬를 사용하세요. ')
          + '모종을 하나 보내도 배에 남긴 화분은 보존됩니다. 검색과 미리보기는 모종을 보내거나 이웃의 답례를 만들지 않습니다. '
          + (flags.landMungap ? '문갑도 창작 잔교에 접안하여 게임 속 화분 작업대와 꽃길, 바다 벤치를 방문할 수 있어요. 배에 남긴 작업과 같은 기록을 사용합니다.' : flags.mappedMungap ? '공개지도 기반 문갑항 모형 잔교에서 짧은 건조 산책로를 왕복할 수 있어요. 창작 정원은 별도 모드입니다.' : '육상 정원은 열리기 전까지 바다에서만 바라보세요.'),
        image: 'mungap-first-pot.webp',
        alt: '배 위 작업대에서 옹기에 해당화 모종을 심고 물을 주는 기존 창작 참고 그림',
      }],
    }, {
      id: 'arch-harbor', title: '나를 알아보는 항구',
      summary: '덕적도 도윤의 한 쌍 깃발과 장식 천은 항해의 추억을 표현하는 게임 창작 설정입니다.',
      cards: [{
        id: 'arch-flag-guide', title: '나를 알아보는 항구',
        caption: '참고 삽화 · 한 무늬를 나누는 항구와 내 배의 천',
        body: (flags.cabin
          ? '덕적도 출발 수역의 안전한 자리에서 일반 탐사선을 중립으로 완전히 멈추고 [선실 보기]를 여세요. [장식 천]에서 바탕을 고르고 [짝으로 남기기]를 누르면 한 쌍의 바탕을 보관합니다. 내 기록이 있다면 기존 천에 산과 물결, 해당화 무늬를 더할 수 있어요. '
          : '선실에서 천을 만드는 기능은 현재 열려 있지 않습니다. 한 쌍 깃발의 그림과 풍경만 살펴보세요. ')
          + '주황 귀항 표식·항구와 배의 바탕 깃발·낮은 장식 천은 다른 역할을 합니다. 내 장식은 항해 안전 표식을 바꾸지 않아요. '
          + (flags.landDeokjeok ? '덕적도 창작 체험 잔교에 안전하게 배를 묶고 올라가면 도윤 공방과 주민의 체험을 할 수 있어요. 이동은 표시된 게임 동선 안에서만 가능하며 같은 사다리로 돌아옵니다.' : flags.mappedDowu ? '진리도우선착장의 지도 기반 모형 선석은 게임 조위와 접안 조건이 맞을 때 하선할 수 있습니다. 실제 시설 측량이나 항해 안내는 아닙니다.' : '실제 하선로가 검증되지 않은 항구에서는 육지로 내리지 않습니다.'),
        image: 'dj-return.webp',
        alt: '항구 공방과 항해하는 작은 배에 같은 무늬의 천이 보이는 기존 창작 참고 그림',
      }],
    }, {
      id: 'arch-drawers', title: '내 배의 네 서랍',
      summary: '한 문갑에 보관하는 네 섬의 전시와 기념품. 빈 서랍은 여행의 안내 자리입니다.',
      cards: [{
        id: 'arch-drawer-guide', title: '내 배의 네 서랍',
        caption: '참고 삽화 · 그림과 기념품을 전시하는 작은 선실',
        body: (flags.cabin
          ? '안전하게 배를 중립으로 멈추고 [선실 보기]를 누른 뒤 [네 서랍]을 펼쳐요. 덕적도의 천, 소야도의 물결, 먹도의 먹선, 문갑도의 꽃을 남겼을 때 해당 서랍에 내 기록을 고를 수 있어요. 선택한 전시를 해제해도 원본은 지워지지 않습니다. 원본 삭제는 확인이 필요하며 이미 보낸 선물은 그대로 남습니다. '
          : '네 서랍과 전시 편집은 현재 열려 있지 않습니다. 참고 그림만 살펴보세요. ')
          + '개인 작품과 답례는 실제 내 항해에 기록된 경우에만 나타납니다. 롤북은 조작 안내이고 개인 항해 기록이 아닙니다.',
        image: 'dj-cabin.webp',
        alt: '선실 벽과 선반, 책상에 작은 그림과 기념품을 놓은 기존 창작 참고 그림',
      }],
    }, {
      id: 'arch-music', title: '네 섬, 네 마디',
      summary: '귀항곡의 네 마디에 모인 기록을 소리와 무늬로 만나요. 게임 창작 음악입니다.',
      cards: [{
        id: 'arch-music-guide', title: '네 섬, 네 마디',
        caption: '참고 삽화 · 소리와 박자, 쉼을 표현하는 음판',
        body: (flags.cabin && flags.music
          ? '배를 안전하게 멈춘 뒤 [선실 보기]에서 [귀항곡] 탭과 [귀항곡 듣기]를 선택하세요. 서랍에 남긴 기록은 80 BPM · 12초의 네 마디에 반영되며 빈 자리에는 파도 소리가 이어집니다. 무음에서도 네 마디와 진행을 눈으로 따라갈 수 있어요. [정지]는 연주를 멈추며 배가 움직일 때 귀항곡은 우선하지 않습니다. '
          : '귀항곡 재생 기능은 현재 열려 있지 않습니다. 무음·박자와 쉼을 나타낸 참고 그림만 살펴보세요. ')
          + '연주 자체는 새 원본 기록이나 방문 보상이 아닙니다.',
        image: 'ijak-music.webp',
        alt: '다섯 음판과 간격을 보여 주는 대이작도 음악 활동의 기존 참고 그림',
      }],
    }, {
      id: 'arch-crossings', title: '다리와 바닷길',
      summary: '덕적소야교와 소야도 곁섬의 개방 상태를 따로 확인하는 게임 안내입니다.',
      cards: [{
        id: 'arch-crossing-guide', title: '다리와 바닷길',
        caption: '참고 삽화 · 물이 낮을 때 이어지는 모래톱의 원리',
        body: (flags.bridgeNavigation
          ? '덕적소야교를 참고한 창작 연결교 아래에서는 게임의 열린 수로 표시와 지원 선형을 확인하고 통과하세요. '
          : flags.mappedBridge ? '지도 기반 모형 교량의 실제 통과 높이 자료가 없어 선박은 넓은 바다로 우회해야 합니다. ' : '덕적소야교 아래 수로 통과는 현재 열려 있지 않습니다. 넓은 바다로 우회하고 다리는 풍경 보기만 하세요. ')
          + (flags.bridgeWalk
            ? '게임 창작 연결교의 보행로는 양쪽 개방 표시와 귀환 길을 따로 확인하세요. '
            : flags.mappedBridge ? ((flags.mappedSoyaLinked ? '진리도우와 소야 모형 잔교 사이를 교량과 게임용 건조 연결로로 왕복할 수 있습니다. ' : '진리도우에서 지도 기반 교량과 소야로 일부를 걸어 왕복할 수 있습니다. ') + '지도 데이터 © OpenStreetMap 기여자 (ODbL). ') : '교량 보행로는 현재 열려 있지 않습니다. ')
          + (flags.tidalWalk
            ? '소야도 곁섬을 모티프로 한 게임 물길은 열린 길과 돌아올 수 있는 시간을 확인할 때만 진입합니다. 실제 갓섬·간뎃섬·물푸레섬 통행을 안내하지 않습니다. '
            : '갓섬·간뎃섬·물푸레섬 바닷길은 현재 열려 있지 않습니다. 열린 선상 수역에서 풍경만 바라보세요. ')
          + '그림은 다른 섬의 바닷길 원리 설명입니다. 게임의 다리와 물때는 실제 장소의 시설, 출입 허용, 통행 안전을 보장하지 않습니다.',
        image: 'mokseom-road.webp',
        alt: '물이 낮아지면 이어지는 목섬 모래길을 그린 기존 원리 설명 참고 그림',
      }, {
        id: 'arch-east-tide', title: '소야도 동쪽의 세 곁섬',
        caption: '참고 삽화 · 실제 바닷길 사진이나 지도 아님',
        body: '인천시 섬 관광 자료에서 소개하는 소야도 동쪽 바닷길의 곁섬은 갓섬·간뎃섬·물푸레섬입니다. '
          + '구간별 지면 높이, 횡단 폭, 돌아오는 길의 침수 시간, 출입 조건을 확인할 원자료가 확보되지 않았습니다. '
          + '공개지도 기반 모드에서는 세 구간 모두 보행 미개방 상태이며, 낮은 게임 조위에서도 진입을 허용하지 않습니다. '
          + '별도의 창작 곁섬 물길과 서쪽 선상 물결 관측은 실제 동쪽 바닷길의 안전 판단에 사용할 수 없습니다.',
        image: 'mokseom-road.webp',
        alt: '다른 섬의 바닷길 원리 참고 그림',
      }],
    },
    ...(flags.seonmi?[{
      id:'seonmi-theater',title:'선미도 · 별과 그림자극',
      summary:'선상 관측·망원경·종이 인형·열두 박·별 그림·두리의 선물을 살펴보는 창작 체험입니다.',
      cards:[
        {id:'seonmi-stop',title:'배에서 선미도 바라보기',caption:'기존 선상 관측 참고 삽화',image:'dj-observe.webp' as const,alt:'바다에 떠서 섬의 풍경을 살펴보는 관측 예시',body:'해도의 선미도 선상 관측 자리에서 일반 탐사선을 안전한 수심에 중립으로 완전히 멈춰요. [선미도 · 배에서 보기]로 능선 위 등대를 관찰해요. 밤 견본은 현재 항해 시간이나 발견 기록을 바꾸지 않아요. 섬에는 내리지 않습니다.'},
        {id:'seonmi-shadow',title:'모카를 크게, 작게',caption:'기존 선실 참고 삽화',image:'dj-cabin.webp' as const,alt:'선실 활동의 참고 그림',body:'나루의 상자를 열고 종이 인형 모카와 등불 사이의 거리를 조정해 그림자극을 꾸며요. 그림자의 위치와 크기를 확인하면서 편집합니다.'},
        {id:'seonmi-bars',title:'세 마디로 연극 만들기',caption:'기존 음악 활동 참고 삽화',image:'ijak-music.webp' as const,alt:'소리와 박을 살펴보는 참고 그림',body:'네 박씩 세 마디, 모두 열두 박에 배와 모카, 별이 나타날 순간을 배치하고 재생해요. 작품을 보관하거나 새 작품을 만들 수 있어요. 오르골을 소재로 한 창작 공연 소리를 들으며, 무음에서도 진행을 따라갈 수 있습니다.'},
        {id:'seonmi-return',title:'두리가 다녀갔어요',caption:'기존 귀항 참고 삽화',image:'dj-return.webp' as const,alt:'항구로 돌아가는 작은 배의 참고 그림',body:'작품을 보관한 뒤 실제로 출항하고 선상 관측 자리에 돌아와요. 돌아온 상자에서 두리의 답례를 확인해요. 새로 고침이나 해도 선택은 항해가 아닙니다.'},
        {id:'seonmi-sky',title:'천장에 별을 달아요',caption:'기존 관측 참고 삽화',image:'island-observatory.webp' as const,alt:'풍경을 관측하는 참고 그림',body:'별 그림에서 점을 잇고 완성한 별 그림을 선실 천장에 배치해 보세요. 게임용 별자리 개념 설명이며 실제 항해 방향을 안내하지 않습니다.'},
      ],
    }]:[]),
  ];
}

export interface MungapRollbookOptions {
  readonly mungap?: boolean;
  readonly sailing?: SailingFeatures;
  readonly undersea?: UnderseaFeatures;
  readonly archipelago?: ArchipelagoRollbookOptions;
  readonly seaway?: boolean;
  readonly seawayInk?: boolean;
  readonly seawayFog?: boolean;
  /** 실제 육상 경로 검수 완료 후에만 true로 제공한다. */
  readonly land?: boolean;
}

/** 롤북과 통합 검색은 같은 조작만 안내한다. 원본 삽화와 다른 권역의 설명은 건드리지 않는다. */
function sailingGuidance(sections: readonly RollbookSection[], flags?: SailingFeatures): readonly RollbookSection[] {
  if (!flags || !(flags.seamarkAvailable || flags.mooringAvailable || flags.craftAvailable)) return sections;
  const extra = new Map<string, string>();
  if (flags.seamarkAvailable) {
    extra.set('local-map',
      '설정에서 [물표 보고 가기]를 켜고 배에 오르면 작은 해도 자리에 나침반이 나타나요. 위쪽은 북쪽이고 화살촉은 뱃머리 쪽을 가리켜요. ' +
      '해도에서는 내 배와 지나온 길이 가려져요. [내 자리 짚어 보기]를 누른 순간의 자리를 골라 [맞춰 보기]를 누르세요. 방향키로 해도를 옮기고 Enter로 가운데를 짚어도 돼요. ' +
      (flags.residentsAvailable
        ? '출항 전 대이작 주민에게 [길 묻기]로 물어본 길은 해도의 [들은 길]에서 다시 읽을 수 있어요.'
        : '해도의 [길 설명]에서 눈여겨볼 물표를 찾아보세요.'));
    extra.set('incheon-map',
      '물표를 보며 가다가 내 자리를 확인하려면 [이 바다 열기]로 돌아가 [내 자리 보기]를 누르세요. 누른 순간의 자리와 시각이 표시돼요. 배에서 내리면 내 배와 지나온 길이 다시 보여요.');
  }
  if (flags.mooringAvailable) {
    extra.set('return-boat',
      '설정에서 [손으로 배 매기]를 켜면 선착장에 내려 줄을 매는 동안 바다 시간이 멈춰요. 그림이나 단추로 고리를 걸고 줄을 감아요. 점을 이은 뒤 길이를 고르세요. [그냥 두기]로 배를 맡기고 바로 걸어도 돼요. ' +
      (flags.residentsAvailable ? '대이작에서 도윤을 만나면 설정을 켜기 전에도 [매듭 배우기]로 연습할 수 있어요. ' : '') +
      '게임 속 매듭 놀이예요. 실제로 배를 매는 법은 따로 배워야 해요.');
  }
  if (flags.craftAvailable) {
    extra.set('discovery-stamps',
      '[항해록]의 [내 배]에서 뱃사람 수첩을 펼쳐 보세요. 배를 댄 날과 물때를 살핀 일이 한 줄씩 남아요. 갈래를 누르면 직접 해 본 일과 익힌 솜씨를 읽을 수 있어요. 항해록을 지우면 수첩과 익힌 솜씨도 함께 지워져요.');
  }
  return sections.map(section => ({
    ...section,
    cards: section.cards.map(card => {
      const guide = extra.get(card.id);
      return guide ? { ...card, body: card.body + '\n\n' + guide } : card;
    }),
  }));
}

/** The unverified island prototypes must not share a landing environment. */
export function isDeokjeokTestEnabled(
  search: string,
  enabled = import.meta.env.DEV || import.meta.env.VITE_DEOKJEOK_TEST === '1',
  mungapAvailable = true,
  soyaAvailable = import.meta.env.DEV && import.meta.env.VITE_SOYA_CORE !== '0',
): boolean {
  const params = new URLSearchParams(search);
  const soyaTrial = soyaAvailable && params.get('terrain') === 'deokjeok' && params.get('soya') === '1';
  return enabled && params.get('deokjeok') !== '0' && !isMungapOptIn(search, mungapAvailable) && !soyaTrial;
}

/** 운영에서도 지정된 체험 주소로 선상 작업을 연다. 육상 하선은 별도 안전 규칙을 따른다. */
export function isMungapOptIn(
  search: string,
  buildEnabled = true,
): boolean {
  const params = new URLSearchParams(search);
  return buildEnabled && params.get('terrain') === 'deokjeok' && params.get('mungap') === '1';
}

export function getRollbookSections(options: MungapRollbookOptions = {}): readonly RollbookSection[] {
  const integrated = options.archipelago?.enabled === true;
  const base = integrated ? rollbookSections(enableGimpoObservation, SOIJAK_FEATURES, false) : ROLLBOOK_SECTIONS;
  const selectedCards = options.mungap && options.land ? MUNGAP_ROLLBOOK_SECTION.cards : MUNGAP_ROLLBOOK_SECTION.cards.slice(0, 3);
  const cards = integrated ? selectedCards.map(card => card.id === 'mungap-first-pot' ? {
    ...card,
    body: card.body.replace('시작 화면에서 [문갑도 선상 체험]을 누른 뒤 [출항하기]를 선택하세요.', '덕적군도 해도에서 문갑도 선상 작업대를 확인하고 배로 직접 항해하세요.'),
  } : card) : selectedCards;
const guidance=sailingGuidance(base,options.sailing).map(section=>({
    ...section,cards:section.cards.map(card=>{
      if(card.id!=='local-map'||!options.undersea||(!options.undersea.depth&&!options.undersea.look))return card;
      const f=options.undersea;
      return {...card,body:card.body+'\n\n'+
        (f.depth?'[물 밑]에서 배를 멈추고 깊이를 재세요. 해도에 적어 둔 깊이는 물때에 따라 바뀌어요. ':'')+
        (f.look?'낮에 탐사선을 천천히 몰거나 멈추고 [물 밑 보기]를 열면 둥근 창으로 얕은 바닥을 볼 수 있어요. ':'')+
        (f.pair?'풀등에서 물 밑 그림을 남긴 뒤 물이 빠지면 같은 자리에 걸어가 두 모습을 짝지을 수 있어요. ':'')+
        '게임 속 바다 모형의 깊이예요. 실제 항해에는 쓸 수 없어요.'};
    })
  }));
  const voyages = options.seaway ? guidance.map(section => ({...section, cards: section.cards.map(card =>
    card.id === 'local-map' ? {...card, body: `${card.body}\n\n${SEAWAY_T.rollbook}${options.seawayInk?'\n\n'+SEAWAY_T.inkRollbook:''}${options.seawayFog?'\n\n'+SEAWAY_T.fogRollbook:''}`} : card)})) : guidance;
  return [...voyages, { ...MUNGAP_ROLLBOOK_SECTION, cards },
    ...(options.archipelago ? archipelagoRollbookSections(options.archipelago) : [])];
}
