import { expect, test, type Page } from '@playwright/test';

// 12단계: 컴퓨터·폰 세로·폰 가로 화면에서 놀이 화면의 가장자리 요소(물때 카드, 알림, 경고 띠,
// 위쪽 단추, 조이스틱, 아래쪽 단추, 성능 보기)가 서로 겹치지 않고 화면 안에 있는지 본다(제작 계획 6장 '겹침·잘림 없음').
type Iiv = { ready: boolean; toaster: { show: (m: string, sec?: number) => void } };
type Box = { sel: string; x: number; y: number; w: number; h: number };

/** 놀이 화면에서 겹치면 안 되는 것들. 지금 보이지 않는 것(섬 카드 단추, 컴퓨터에서의 조이스틱 등)은 건너뛴다 */
const PARTS = ['#tide', '#toast', '#warn', '#bCard', '#bMap', '#bJournal', '#bRollbook', '#bSearch', '#bSettings', '#miniMap', '#stick', '#helm', '#viewb', '#shot', '#form', '#act', '#perf'];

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

async function setOptions(page: Page, big: boolean, lever: boolean): Promise<void> {
  await page.evaluate(({ bigText, lever }) => localStorage.setItem('iiv-settings-v1', JSON.stringify({ comp: 60, sound: true, calm: false, perf: false, bigText, lever })), { bigText: big, lever });
  await page.reload();
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
}

for (const big of [false, true]) for (const lever of [false, true]) {
  test(`놀이 화면의 요소가 서로 겹치지 않고 화면 안에 있다${big ? ' (글자 크게)' : ''}${lever ? ' (레버)' : ''}`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
    await setOptions(page, big, lever);
    await page.locator('#go').click();
    await expect(page.locator('#start')).toBeHidden();
    if (lever) await expect(page.locator('#helm')).toBeVisible();
    else await expect(page.locator('#helm')).toBeHidden();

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
    for (const must of ['#tide', '#bMap', '#bJournal', '#bRollbook', '#bSearch', '#bSettings', '#shot', '#form', '#act']) expect(bs.map((b) => b.sel), `${must}가 보임`).toContain(must);
    if (lever) expect(bs.map((b) => b.sel), '레버 조종대가 보임').toContain('#helm');
    else expect(bs.map((b) => b.sel), '기본 조종에서 숨김').not.toContain('#helm');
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

    if (lever) {
      const helm = await page.evaluate(() => {
        const spd = document.getElementById('spd')!;
        const num = document.getElementById('spdNum')!;
        const prior = num.textContent;
        const fits = ['0.0', '9.9', '10', '16'].map((value) => {
          num.textContent = value;
          return spd.scrollWidth <= spd.clientWidth;
        });
        num.textContent = prior;
        const buttons = [...document.querySelectorAll('#lever button')].map((b) => {
          const r = b.getBoundingClientRect();
          return { width: r.width, height: r.height, step: b.getAttribute('data-v') };
        });
        const stick = document.getElementById('stick')!;
        const knob = document.getElementById('knob')!;
        const sr = stick.getBoundingClientRect();
        const kr = knob.getBoundingClientRect();
        return { fits, buttons, centered: sr.width === 0 || sr.height === 0 || (Math.abs(kr.x + kr.width / 2 - sr.x - sr.width / 2) < 1 && Math.abs(kr.y + kr.height / 2 - sr.y - sr.height / 2) < 1) };
      });
      expect(helm.fits, '속도·단위 한 줄').toEqual([true, true, true, true]);
      expect(helm.buttons).toHaveLength(5);
      for (const b of helm.buttons) {
        expect(b.width).toBeGreaterThanOrEqual(24);
        expect(b.height).toBe(b.step === '0' ? (vp.height <= 700 ? 34 : 40) : (vp.height <= 700 ? 24 : 28));
      }
      expect(helm.centered, '스틱 손잡이가 중앙에 있다').toBe(true);
    }

    await page.screenshot({ path: `test-results/screens/layout${big ? '-big' : ''}${lever ? '-lever' : ''}-${info.project.name}.png`, scale: 'css' });
    if (info.project.name === 'phone-landscape' && !big) {
      // 480px의 양쪽에서 실제 두 버튼의 위치를 확인한다.
      for (const height of [479, 480]) {
        await page.setViewportSize({ width: vp.width, height });
        const [form, act] = await Promise.all([page.locator('#form').boundingBox(), page.locator('#act').boundingBox()]);
        expect(form).not.toBeNull();
        expect(act).not.toBeNull();
        if (height < 480) {
          expect(form!.x + form!.width).toBeLessThan(act!.x);
          expect(Math.abs(form!.y + form!.height - act!.y - act!.height)).toBeLessThanOrEqual(1);
        } else {
          expect(form!.y + form!.height).toBeLessThan(act!.y);
        }
      }
      await page.setViewportSize(vp);
    }
    if (info.project.name === 'phone-landscape' && lever) {
      // 좁은 가로 화면에서도 조이스틱·레버·알림·성능 표시가 함께 보인다.
      for (const size of [{ width: 600, height: 360 }, { width: 667, height: 375 }, { width: 740, height: 360 }]) {
        await page.setViewportSize(size);
        await page.waitForTimeout(300);
        const resized = await boxes(page);
        for (const b of resized) {
          expect(b.x, `${b.sel} 왼쪽 (${size.width}×${size.height})`).toBeGreaterThanOrEqual(-0.5);
          expect(b.y, `${b.sel} 위 (${size.width}×${size.height})`).toBeGreaterThanOrEqual(-0.5);
          expect(b.x + b.w, `${b.sel} 오른쪽 (${size.width}×${size.height})`).toBeLessThanOrEqual(size.width + 0.5);
          expect(b.y + b.h, `${b.sel} 아래 (${size.width}×${size.height})`).toBeLessThanOrEqual(size.height + 0.5);
        }
        const clashes: string[] = [];
        for (let i = 0; i < resized.length; i++) for (let j = i + 1; j < resized.length; j++) if (overlap(resized[i], resized[j])) clashes.push(`${resized[i].sel} × ${resized[j].sel}`);
        expect(clashes, `겹친 것(${size.width}×${size.height})`).toEqual([]);
      }
      await page.setViewportSize(vp);
    }
  });
}
