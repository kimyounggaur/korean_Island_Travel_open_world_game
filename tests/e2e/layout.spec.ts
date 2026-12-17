import { expect, test, type Page } from '@playwright/test';

// 12단계: 컴퓨터·폰 세로·폰 가로 화면에서 놀이 화면의 가장자리 요소(물때 카드, 알림, 경고 띠,
// 위쪽 단추, 조이스틱, 아래쪽 단추, 성능 보기)가 서로 겹치지 않고 화면 안에 있는지 본다(제작 계획 6장 '겹침·잘림 없음').
type Iiv = { ready: boolean; toaster: { show: (m: string, sec?: number) => void } };
type Box = { sel: string; x: number; y: number; w: number; h: number };

/** 놀이 화면에서 겹치면 안 되는 것들. 지금 보이지 않는 것(섬 카드 단추, 컴퓨터에서의 조이스틱 등)은 건너뛴다 */
const PARTS = ['#tide', '#toast', '#warn', '#bCard', '#bMap', '#bJournal', '#bRollbook', '#bSearch', '#bSettings', '#miniMap', '#stick', '#viewb', '#shot', '#act', '#perf'];

async function boxes(page: Page): Promise<Box[]> {
  return page.evaluate((sels) => {
    const out: { sel: string; x: number; y: number; w: number; h: number }[] = [];
    for (const sel of sels) {
      const e = document.querySelector(sel);
      if (!e) continue;
      const cs = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      if (cs.display === 'none' || cs.visibility === 'hidden' || r.width < 1 || r.height < 1) continue;
      out.push({ sel, x: r.x, y: r.y, w: r.width, h: r.height });
    }
    return out;
  }, PARTS);
}

const overlap = (a: Box, b: Box, tol = 1): boolean => a.x < b.x + b.w - tol && b.x < a.x + a.w - tol && a.y < b.y + b.h - tol && b.y < a.y + a.h - tol;

async function setBig(page: Page, big: boolean): Promise<void> {
  await page.evaluate((v) => localStorage.setItem('iiv-settings-v1', JSON.stringify({ comp: 60, sound: true, calm: false, perf: false, bigText: v })), big);
  await page.reload();
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
}

for (const big of [false, true]) {
  test(`놀이 화면의 요소가 서로 겹치지 않고 화면 안에 있다${big ? '(글자 크게)' : ''}`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
    await setBig(page, big);
    await page.locator('#go').click();
    await expect(page.locator('#start')).toBeHidden();

    // 알림, 경고 띠, 성능 보기를 가장 긴 글로 켜 놓고 잰다
    await page.evaluate(() => {
      (window.__iiv as unknown as Iiv).toaster.show('큰풀안 앞 관측 부표(노란 표시)에 다가가면 [관측 사진]이 켜져요. 물이 빠진 지금의 풀등을 한 장 남겨 두세요.', 30);
      const w = document.querySelector('#warn')!;
      w.innerHTML = '<big>물이 돌아옵니다</big>이 자리에 물이 닿기까지 약 42초 (바다 시간 5분). 배로 돌아가세요.';
      w.classList.add('on');
      const p = document.querySelector('#perf')!;
      p.textContent = 'fps 58 · 평균 57 · 최저 41 · 12:03 · 그리기 112 · 삼각형 139천';
      p.classList.add('on');
    });
    await page.waitForTimeout(500);

    const vp = page.viewportSize()!;
    const bs = await boxes(page);
    // 물때 카드·위쪽 단추·아래쪽 단추는 늘 있어야 한다
    for (const must of ['#tide', '#bMap', '#bJournal', '#bRollbook', '#bSearch', '#bSettings', '#shot', '#act']) expect(bs.map((b) => b.sel), `${must}가 보임`).toContain(must);
    // 화면 높이 480 px 이하(가로 폰)에서는 작은 해도가 숨는다(styles.css)
    if (vp.height <= 480) expect(bs.map((b) => b.sel), '짧은 화면에서는 작은 해도가 숨는다').not.toContain('#miniMap');
    else expect(bs.map((b) => b.sel), '작은 해도가 보임').toContain('#miniMap');

    for (const b of bs) {
      expect(b.x, `${b.sel} 왼쪽`).toBeGreaterThanOrEqual(-0.5);
      expect(b.y, `${b.sel} 위`).toBeGreaterThanOrEqual(-0.5);
      expect(b.x + b.w, `${b.sel} 오른쪽`).toBeLessThanOrEqual(vp.width + 0.5);
      expect(b.y + b.h, `${b.sel} 아래`).toBeLessThanOrEqual(vp.height + 0.5);
    }
    const clashes: string[] = [];
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if (overlap(bs[i], bs[j])) clashes.push(`${bs[i].sel} × ${bs[j].sel}`);
    expect(clashes, `겹친 것(${vp.width}×${vp.height})`).toEqual([]);

    await page.screenshot({ path: `test-results/screens/layout${big ? '-big' : ''}-${info.project.name}.png`, scale: 'css' });
  });
}
