import { expect, test, type Page } from '@playwright/test';
import { PUBLISHED } from './gimpo-published';

// 9단계: 섬 가까이 가면 '섬 카드' 단추가 생기고, 카드에 등급·소개·안전 문구가 보이며, 정보 화면에 자료 출처가 있다.
// 관광공사 자료는 아직 받지 않았으므로(키가 있어야 받는다) 소개 자리는 '비어 있음' 안내다.
type Iiv = {
  ready: boolean;
  clock: { t: number; comp: number };
  setT: (t: number) => void;
  scale: number;
  nearCard: () => string | null;
  play: { boat: { x: number; z: number; v: number }; refresh: () => void };
};

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = m.location()?.url ?? '';
    if (/fonts\.(googleapis|gstatic)\.com/.test(loc) || /Failed to load resource/.test(m.text())) return;
    errors.push(m.text());
  });
  return errors;
}

async function openGame(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}

/** 시간을 멈추고 배를 실제 m 자리(장소 파일과 같은 단위)로 옮긴다 */
async function moveBoat(page: Page, realX: number, realZ: number): Promise<void> {
  await page.evaluate(
    ([x, z]) => {
      const q = window.__iiv as unknown as Iiv;
      q.clock.comp = 0;
      q.play.boat.x = x * q.scale;
      q.play.boat.z = z * q.scale;
      q.play.boat.v = 0;
    },
    [realX, realZ],
  );
}

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}.png` });

test('시작 자리에서 섬 카드 단추가 보이고, 열면 등급·안내·안전 문구가 있고, 닫을 수 있다', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openGame(page);
  const b = page.locator('#bCard');
  await expect(b).toBeVisible();
  await expect(b).toHaveClass(/new/);
  // 가까워진 카드를 한 번 알려 준다
  await expect(page.locator('#toast')).toContainText('가까이 왔어요');
  const id = await page.evaluate(() => (window.__iiv as unknown as Iiv).nearCard());
  expect(['daeijak', 'pul-deung']).toContain(id);

  await b.click();
  const sheet = page.locator('#islandCard');
  await expect(sheet).toHaveClass(/open/);
  await expect(page.locator('#cardT')).toHaveText(id === 'daeijak' ? '대이작도' : '풀등');
  const body = page.locator('#cardBody');
  await expect(body.locator('.chip')).toHaveText(id === 'daeijak' ? '① 걷는 섬' : '③ 물때에 걷는 곳');
  await expect(body).toContainText('관광정보를 아직 받지 않아');
  await expect(body).toContainText('게임의 섬 모양, 물때, 거리는 실제와 다릅니다');
  await expect(body).toContainText('풀등 일대는 해양보호구역입니다. 생물과 모래를 가져가지 마세요.');
  await expect(body.locator('img')).toHaveCount(0); // 자료가 없으면 사진도 없다
  // 섬 정보(인천 섬 목록과 섬포털 섬정보의 사실): 대이작도는 유인도·여객선·면적·인구, 풀등은 섬 목록에 없는 모래톱이라 칸이 없다
  if (id === 'daeijak') {
    await expect(body.locator('.info')).toContainText('유인도');
    await expect(body.locator('.info')).toContainText('여객선 운항');
    await expect(body.locator('.info')).toContainText('면적 2.59㎢');
    await expect(body).toContainText('섬 목록: 인천 섬포털 · 공공누리 제1유형 · 2026년 12월 확인');
    await expect(body).toContainText('섬정보: 인천 섬포털(인천관광공사) · 공공누리 제1유형');
  } else await expect(body.locator('.info')).toHaveCount(0);
  await expect(b).not.toHaveClass(/new/); // 열어 보면 새 표시가 사라진다
  await page.waitForTimeout(400);
  await shot(page, `card-open-${info.project.name}`);

  await page.locator('#islandCard [data-close]').click();
  await expect(sheet).not.toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test('가까운 섬마다 카드가 바뀌고, 멀리 가면 단추가 사라진다', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openGame(page);
  const b = page.locator('#bCard');
  const near = () => page.evaluate(() => (window.__iiv as unknown as Iiv).nearCard());

  // 승봉도 남쪽 바다(해안에서 160 m 안팎): 걷는 섬, 안전 문구 상자는 없다
  await moveBoat(page, 3200, 635);
  await expect.poll(near).toBe('seungbong');
  await b.click();
  await expect(page.locator('#cardT')).toHaveText('승봉도');
  await expect(page.locator('#cardBody .chip')).toHaveText('① 걷는 섬');
  await expect(page.locator('#cardBody .callout')).toHaveCount(0);
  // 승봉도의 섬포털 면적은 다른 자료와 맞지 않아 아직 싣지 않는다(설계 05의 2-3). 인구는 기준 연·월과 함께
  await expect(page.locator('#cardBody .info')).toContainText('유인도');
  await expect(page.locator('#cardBody .info')).toContainText('인구 233명(2022년 4월 기준)');
  await expect(page.locator('#cardBody .info')).not.toContainText('면적');
  await page.waitForTimeout(300);
  await shot(page, `card-info-${info.project.name}`);
  await page.keyboard.press('Escape');
  await expect(page.locator('#islandCard')).not.toHaveClass(/open/);

  // 풀등 한가운데: 보호구역·물때·해경 요령이 모두 있다
  await moveBoat(page, -1700, 1400);
  await expect.poll(near).toBe('pul-deung');
  await b.click();
  await expect(page.locator('#cardT')).toHaveText('풀등');
  await expect(page.locator('#cardBody .chip')).toHaveText('③ 물때에 걷는 곳');
  const body = page.locator('#cardBody');
  await expect(body).toContainText('풀등은 썰물 때만 드러납니다. 물때를 확인하고, 안개가 끼면 일행과 떨어지지 마세요.');
  await expect(body).toContainText('해양경찰의 갯벌 사고 예방 요령(요지)');
  await expect(body).toContainText('혼자 가지 않습니다.');
  await expect(body).toContainText('출입금지 구역에 들어가지 않습니다.');
  await page.keyboard.press('Escape');

  // 목섬 바닷길(가운데)
  await moveBoat(page, 4638, 1079);
  await expect.poll(near).toBe('mokseom-road');
  await b.click();
  await expect(page.locator('#cardT')).toHaveText('목섬 바닷길');
  await expect(page.locator('#cardBody')).toContainText('해양경찰의 갯벌 사고 예방 요령(요지)');
  await expect(page.locator('#cardBody')).not.toContainText('해양보호구역');
  await page.locator('#islandCard [data-close]').click();

  // 섬에서 멀리 떨어진 바다: 단추가 사라진다
  await moveBoat(page, 4500, 4500);
  await expect.poll(near).toBeNull();
  await expect(b).toBeHidden();
  expect(errors).toEqual([]);
});

test('C 키로 섬 카드를 열고 닫는다(컴퓨터)', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '키보드 시험은 컴퓨터 화면에서만');
  await openGame(page);
  await expect(page.locator('#bCard')).toBeVisible();
  await page.keyboard.press('c');
  await expect(page.locator('#islandCard')).toHaveClass(/open/);
  await page.keyboard.press('c');
  await expect(page.locator('#islandCard')).not.toHaveClass(/open/);
});

test('정보 화면: 비영리 고지, 실제와 다름, 자료 출처, 글꼴 라이선스', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openGame(page);
  await page.locator('#bSettings').click();
  await expect(page.locator('#settings')).toHaveClass(/open/);
  await page.locator('#bAbout').click();
  const about = page.locator('#about');
  await expect(about).toHaveClass(/open/);
  await expect(page.locator('#settings')).not.toHaveClass(/open/);
  const t = page.locator('#aboutBody');
  await expect(t).toContainText('개인이 만든 비영리 게임입니다. 등장하는 기관의 공식 콘텐츠가 아닙니다.');
  await expect(t).toContainText('게임의 섬, 물때, 거리는 실제와 다릅니다. 실제 방문은 물때표와 현장 안내를 따르세요.');
  await expect(t).toContainText('결제, 광고, 로그인이 없고 개인정보를 모으지 않습니다');
  // 코페르니쿠스 지형 출처·면책 두 줄이 더해졌다(A-2). 해도에 김포 점이 있으면 그 자리의 출처 한 줄이 더 있다
  await expect(t.locator('.src li')).toHaveCount(9 + (PUBLISHED.size ? 1 : 0));
  if (PUBLISHED.size) await expect(t).toContainText('국토지리정보원 「국가관심지점정보(POI)」(공공누리 제1유형)');
  await expect(t).toContainText('인천 섬포털 섬정보(인천관광공사, 공공누리 제1유형)');
  await expect(t).toContainText('인천 섬포털 「인천 섬 목록」(공공누리 제1유형)'); // 명부를 만든 뒤라 출처 줄이 하나 늘었다
  await expect(t).toContainText('한국학중앙연구원 한국민족문화대백과');
  // A-2: 섬 윤곽과 높이를 코페르니쿠스 지형 자료에서 땄다 — 고쳐 쓴 자료의 출처 문구(영어 원문)와 책임 면제 문장
  await expect(t).toContainText('섬의 윤곽과 높이는 유럽 코페르니쿠스 지형 자료');
  await expect(t).toContainText('produced using Copernicus WorldDEM-30');
  await expect(t).toContainText('Airbus Defence and Space GmbH 2014-2018');
  await expect(t).toContainText('Copernicus WorldDEM-30의 어떤 사용에 대해서도 책임을 지지 않습니다');
  await expect(t).toContainText('Do Hyeon, IBM Plex Sans KR');
  await expect(t).toContainText('SIL Open Font License');
  // 받지 않은 자료를 받은 것처럼 적지 않는다
  await expect(t).toContainText('지금의 물때는 연습용 모형입니다');
  await expect(t).not.toContainText('TideBED');
  await expect(t).not.toContainText('이용허락 범위 제한 없음');
  await page.waitForTimeout(400);
  await shot(page, `about-${info.project.name}`);
  await page.locator('#about [data-close]').click();
  await expect(about).not.toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test('사진 주소가 막혀도 카드가 깨지지 않는다(사진 칸만 사라진다)', async ({ page }) => {
  // 실제 네트워크/DNS의 응답 시간과 무관하게 사진 요청 실패를 재현한다.
  await page.route('https://example.invalid/**', (route) => route.abort());
  await openGame(page);
  const left = await page.evaluate(async () => {
    const path = '/src/ui/island-card.ts'; // 개발 서버가 그대로 내주는 모듈 주소(타입 검사는 따라가지 않는다)
    const m = await import(/* @vite-ignore */ path);
    const title = document.createElement('h2');
    const body = document.createElement('div');
    body.id = 'test-island-card-photo-error';
    // 실제로 열린 카드처럼 이미지가 보이는 영역에 있어야 lazy 이미지 요청이 시작된다.
    body.style.cssText = 'position:fixed;top:0;left:0;z-index:9999';
    document.body.append(title, body);
    const empty = { intro: [], sights: [], photo: null };
    const file = {
      format: 'iiv-islands',
      version: 1,
      asOf: '2026년 12월',
      islands: {
        daeijak: { intro: ['시험용 소개 문장입니다.'], sights: [{ name: '시험 곳', type: 12 }], photo: { url: 'https://example.invalid/a.jpg', kogl: 1, title: '시험 사진' } },
        soijak: empty,
        seungbong: empty,
        'pul-deung': empty,
        'mokseom-road': empty,
      },
    };
    const ui = new m.IslandCardUi(file, title, body);
    ui.render('daeijak');
    const before = body.querySelectorAll('figure').length;
    return { before, intro: body.textContent?.includes('시험용 소개 문장입니다.') ?? false };
  });
  expect(left.before).toBe(1);
  await expect(page.locator('#test-island-card-photo-error figure')).toHaveCount(0);
  expect(left.intro).toBe(true);
});
