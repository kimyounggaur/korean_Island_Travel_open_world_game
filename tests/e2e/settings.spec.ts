import { expect, test, type Page } from '@playwright/test';

// 11단계: 소리(첫 누름 뒤에만), 설정(소리·흔들림 줄이기·글자 크게·성능 보기·시간 압축)의 저장,
// 시작 화면과 시트의 글이 세 가지 화면 크기에서 낱말 중간에 줄바꿈되지 않는지, 글자 크게 켰을 때 넘치지 않는지.
type Iiv = {
  ready: boolean;
  audio: { ready: boolean; enabled: boolean; masterGain: number; tone: (f: number[]) => void; shutter: () => void };
  settings: { value: { comp: number; sound: boolean; calm: boolean; perf: boolean; bigText: boolean; miniMap: boolean; lever: boolean; camFollow: boolean; runToggle: boolean } };
  clock: { t: number; comp: number };
  calmState: () => { uCalm: number; actors: boolean };
  boatRot: () => number[];
  toaster: { show: (m: string, sec?: number) => void };
};
type AudioLog = { contexts: number; oscs: number[]; sources: number; waveTargets: number[]; masterValue: number | null; resumed: number; suspended: number };

/** 세 가지 화면 크기. 각 크기는 그에 맞는 프로젝트(컴퓨터, 폰 세로, 폰 가로)에서만 돈다. 폰 프로젝트에서 컴퓨터 크기를 그리면 느리기만 하다 */
const SIZES = [
  { name: 'desktop', width: 1280, height: 800, project: 'desktop' },
  { name: 'phone', width: 390, height: 844, project: 'phone' },
  { name: 'landscape', width: 844, height: 390, project: 'phone-landscape' },
] as const;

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

/** 진짜 소리 장치 대신 기록만 하는 가짜 AudioContext를 끼운다(첫 누름 전에는 만들어지지 않는지 확인하려고) */
async function fakeAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const log = { contexts: 0, oscs: [] as number[], sources: 0, waveTargets: [] as number[], masterValue: null as number | null, resumed: 0, suspended: 0 };
    (window as unknown as { __audioLog: unknown }).__audioLog = log;
    class FakeCtx {
      currentTime = 1;
      sampleRate = 8000;
      state = 'running';
      destination = {};
      private gains = 0;
      constructor() {
        log.contexts++;
      }
      createGain() {
        const idx = this.gains++;
        let v = 0;
        return {
          connect: () => undefined,
          gain: {
            get value() {
              return v;
            },
            set value(x: number) {
              v = x;
              if (idx === 0) log.masterValue = x;
            },
            setValueAtTime: () => undefined,
            linearRampToValueAtTime: () => undefined,
            exponentialRampToValueAtTime: () => undefined,
            setTargetAtTime: (x: number) => {
              if (idx === 0) {
                v = x;
                log.masterValue = x;
              }
              if (idx === 1) log.waveTargets.push(x);
            },
          },
        };
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: {
            set value(f: number) {
              log.oscs.push(f);
            },
            get value() {
              return 0;
            },
          },
          connect: () => undefined,
          start: () => undefined,
          stop: () => undefined,
        };
      }
      createBuffer(_c: number, len: number) {
        return { getChannelData: () => new Float32Array(len) };
      }
      createBufferSource() {
        log.sources++;
        return { buffer: null, loop: false, connect: () => undefined, start: () => undefined };
      }
      createBiquadFilter() {
        return { type: '', frequency: { value: 0 }, connect: () => undefined };
      }
      resume() {
        log.resumed++;
        return Promise.resolve();
      }
      suspend() {
        log.suspended++;
        return Promise.resolve();
      }
    }
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeCtx;
  });
}

const alog = (page: Page) => page.evaluate(() => (window as unknown as { __audioLog: AudioLog }).__audioLog);

async function load(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
}

async function start(page: Page): Promise<void> {
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}

async function openSheet(page: Page, btn: string, sheet: string): Promise<void> {
  await page.locator(btn).click();
  await expect(page.locator(sheet)).toHaveClass(/open/);
  await expect(page.locator(sheet)).toHaveAttribute('aria-hidden', 'false');
}

/**
 * 낱말 중간 줄바꿈 찾기. 한 글자 덩어리(공백으로 나뉜 것) 안에서, 줄이 바뀐 자리의 앞뒤 글자가 모두 한글·영문·숫자이면 낱말이 두 동강 난 것이다.
 * 여는 괄호 앞에서 줄이 바뀌는 것(‘썰물’ 다음 줄에 ‘(−2.4 m …)’)은 낱말이 끊긴 것이 아니라서 세지 않는다.
 * 화면 안에서 쓰도록 init 스크립트로 window.__brokenWords에 넣어 둔다.
 */
async function installWordCheck(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as { __brokenWords: (root: Element) => string[] }).__brokenWords = (root: Element) => {
      const out: string[] = [];
      const wordChar = /[가-힣A-Za-z0-9]/;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n: Node | null;
      while ((n = walker.nextNode())) {
        const el = n.parentElement;
        if (!el || el.closest('script,style,svg')) continue;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden') continue;
        const box = el.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        const text = n.textContent ?? '';
        const re = /\S+/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(text))) {
          const tops: number[] = [];
          for (let i = 0; i < m[0].length; i++) {
            const r = document.createRange();
            r.setStart(n, m.index + i);
            r.setEnd(n, m.index + i + 1);
            const q = r.getClientRects()[0];
            tops.push(q ? Math.round(q.top / 4) : NaN);
          }
          for (let i = 1; i < tops.length; i++) {
            if (!Number.isNaN(tops[i]) && !Number.isNaN(tops[i - 1]) && tops[i] !== tops[i - 1] && wordChar.test(m[0][i - 1]) && wordChar.test(m[0][i])) {
              out.push(m[0]);
              break;
            }
          }
        }
      }
      return out;
    };
  });
}

const brokenWords = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __brokenWords: (r: Element) => string[] }).__brokenWords(document.body));

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}.png`, scale: 'css' });

test('소리: 첫 누름 전에는 소리 장치를 만들지 않고, 누른 뒤에 켜진다', async ({ page }) => {
  const errors = watchErrors(page);
  await fakeAudio(page);
  await load(page);
  expect((await alog(page)).contexts).toBe(0);
  await start(page);
  const a = await alog(page);
  expect(a.contexts).toBe(1);
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).audio.ready)).toBe(true);
  expect(a.masterValue).toBeCloseTo(0.55, 2);
  // 알림음과 찰칵 소리
  const before = (await alog(page)).oscs.length;
  await page.evaluate(() => (window.__iiv as unknown as Iiv).audio.tone([523, 659, 784]));
  expect((await alog(page)).oscs.length).toBe(before + 3);
  const src = (await alog(page)).sources;
  await page.evaluate(() => (window.__iiv as unknown as Iiv).audio.shutter());
  expect((await alog(page)).sources).toBe(src + 1);
  expect(errors).toEqual([]);
});

test('소리: 파도 소리가 4분의 1초마다 크기를 맞추고, 시작 화면에서는 작게 깔린다', async ({ page }) => {
  await fakeAudio(page);
  await load(page);
  await page.locator('#stAbout').click(); // 시작 화면에서 정보를 누르는 것도 첫 누름이다
  await expect.poll(async () => (await alog(page)).waveTargets.length,
    { timeout: process.env.PW_SWIFTSHADER === '1' ? 60_000 : 15_000 }).toBeGreaterThan(0);
  const quiet = (await alog(page)).waveTargets;
  expect(quiet.length).toBeGreaterThan(0);
  // 시작 전에는 0.4배: 가장 큰 값도 0.62 × 0.4 = 0.248을 넘지 않는다
  expect(Math.max(...quiet)).toBeLessThanOrEqual(0.25 + 1e-6);
  await page.locator('#about [data-close]').click();
  await start(page);
  await expect.poll(async () => {
    const values = (await alog(page)).waveTargets;
    return values[values.length - 1] ?? -1;
  }, { timeout: process.env.PW_SWIFTSHADER === '1' ? 60_000 : 15_000 }).toBeGreaterThanOrEqual(0.12 - 1e-6);
  const now = (await alog(page)).waveTargets;
  const last = now[now.length - 1];
  expect(last).toBeGreaterThanOrEqual(0.12 - 1e-6);
  expect(last).toBeLessThanOrEqual(0.62 + 1e-6);
});

test('소리 설정: 끄면 알림음이 나지 않고, 저장되어 새로 열어도 꺼져 있다', async ({ page }) => {
  await fakeAudio(page);
  await load(page);
  await start(page);
  await openSheet(page, '#bSettings', '#settings');
  await expect(page.locator('#tgSound')).toHaveAttribute('aria-checked', 'true');
  await page.locator('#tgSound').click();
  await expect(page.locator('#tgSound')).toHaveAttribute('aria-checked', 'false');
  expect((await alog(page)).masterValue).toBe(0);
  const before = (await alog(page)).oscs.length;
  await page.evaluate(() => (window.__iiv as unknown as Iiv).audio.tone([440]));
  expect((await alog(page)).oscs.length).toBe(before);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('iiv-settings-v1') ?? 'null'));
  expect(saved.sound).toBe(false);
  await page.reload();
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).settings.value.sound)).toBe(false);
  await start(page);
  expect((await alog(page)).masterValue).toBe(0); // 꺼진 채로 켜진다
  await openSheet(page, '#bSettings', '#settings');
  await expect(page.locator('#tgSound')).toHaveAttribute('aria-checked', 'false');
});

test('설정 화면: 소리·흔들림 줄이기·화면이 몸 따라 돌기·글자 크게·성능 보기가 있고 아이폰 무음 안내가 있다', async ({ page }) => {
  await load(page);
  await start(page);
  await openSheet(page, '#bSettings', '#settings');
  for (const id of ['tgSound', 'tgCalm', 'tgFollow', 'tgRun', 'tgBig', 'tgPerf']) await expect(page.locator(`#${id}`)).toBeVisible();
  await expect(page.locator('#settings')).toContainText('무음 스위치');
  await expect(page.locator('#settings')).toContainText('동작 줄이기');
  await expect(page.getByRole('switch', { name: '화면이 몸 따라 돌기' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#settings')).toContainText('걸을 때 화면이 몸 뒤로 천천히 따라 돌고, 끌어서 돌려 둔 화면은 다시 움직이면 뒤로 돌아와요. 흔들림 줄이기를 켜면 더 천천히 돌아요.');
  // 같은 시트에서 Tab 순서와 키보드 전환을 확인한다.
  await page.locator('#tgCalm').focus();
  await page.keyboard.press('Tab');
  const follow = page.locator('#tgFollow');
  await expect(follow).toBeFocused();
  await follow.press('Space');
  await expect(follow).toHaveAttribute('aria-checked', 'false');
  await follow.press('Enter');
  await expect(follow).toHaveAttribute('aria-checked', 'true');
  const run = page.getByRole('switch', { name: '달리기 켜고 끄기' });
  await expect(run).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#settings')).toContainText('Shift나 달리기 단추를 한 번 누르면 계속 달리고, 다시 누르면 걸어요. 누르고 있기 힘들 때 켜 주세요.');
  await page.keyboard.press('Tab');
  await expect(run).toBeFocused();
  await run.press('Space');
  await expect(run).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).settings.value.runToggle)).toBe(true);
  await run.press('Enter');
  await expect(run).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#saveNote')).toContainText('이 기기 안에만');
  await shot(page, 'settings-sheet');
});

test('흔들림 줄이기: 켜면 물결이 느려지고 배가 출렁이지 않는다. 저장된다', async ({ page }) => {
  await load(page);
  await start(page);
  const calm0 = await page.evaluate(() => (window.__iiv as unknown as Iiv).calmState());
  expect(calm0).toEqual({ uCalm: 0, actors: false });
  await page.waitForTimeout(500);
  const rot0 = await page.evaluate(() => (window.__iiv as unknown as Iiv).boatRot());
  expect(Math.abs(rot0[0]) + Math.abs(rot0[2])).toBeGreaterThan(0); // 기본에서는 조금 흔들린다
  await openSheet(page, '#bSettings', '#settings');
  await page.locator('#tgCalm').click();
  await expect(page.locator('#tgCalm')).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).calmState())).toEqual({ uCalm: 1, actors: true });
  await expect(page.locator('html')).toHaveAttribute('data-calm', '1');
  await expect.poll(async () => {
    const rot = await page.evaluate(() => (window.__iiv as unknown as Iiv).boatRot());
    return [rot[0], rot[2]];
  }, { timeout: process.env.PW_SWIFTSHADER === '1' ? 60_000 : 15_000 }).toEqual([0, 0]);
  const rot1 = await page.evaluate(() => (window.__iiv as unknown as Iiv).boatRot());
  expect(rot1[0]).toBe(0);
  expect(rot1[2]).toBe(0);
  await page.reload();
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).calmState())).toEqual({ uCalm: 1, actors: true });
});

test('흔들림 줄이기: 기기의 동작 줄이기 설정을 따른다(단추는 잠긴다)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await load(page);
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).calmState())).toEqual({ uCalm: 1, actors: true });
  await start(page);
  await openSheet(page, '#bSettings', '#settings');
  await expect(page.locator('#tgCalm')).toBeDisabled();
  await expect(page.locator('#tgCalm')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#calmNote')).toContainText('기기의 ‘동작 줄이기’ 설정이 켜져 있어서');
  // 저장된 설정 값 자체는 바뀌지 않는다(기기 설정이 풀리면 원래대로)
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).settings.value.calm)).toBe(false);
  // 기기의 감속 설정과 카메라 따라 돌기 선택은 서로 독립된다.
  const follow = page.getByRole('switch', { name: '화면이 몸 따라 돌기' });
  await expect(follow).toBeEnabled();
  await follow.click();
  await expect(follow).toHaveAttribute('aria-checked', 'false');
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).settings.value.camFollow)).toBe(false);
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).calmState())).toEqual({ uCalm: 1, actors: true });
  // 기기 설정이 풀리면 곧바로 원래대로
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).calmState().uCalm)).toBe(0);
  await expect(follow).toHaveAttribute('aria-checked', 'false');
});

test('글자 크게: 본문이 15→18px로, 안내 글이 1.2배로 커지고 저장된다', async ({ page }) => {
  await load(page);
  await start(page);
  const size = (sel: string) => page.evaluate((s) => parseFloat(getComputedStyle(document.querySelector(s)!).fontSize), sel);
  await openSheet(page, '#bSettings', '#settings');
  expect(await size('body')).toBe(15);
  const p0 = await size('#compNote');
  await page.locator('#tgBig').click();
  await expect(page.locator('#tgBig')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-big', '1');
  expect(await size('body')).toBe(18);
  expect(await size('#compNote')).toBeCloseTo(p0 * 1.2, 1);
  expect(await size('#toast')).toBeCloseTo(16.8, 1);
  await page.reload();
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await expect(page.locator('html')).toHaveAttribute('data-big', '1');
  expect(await size('body')).toBe(18);
});

test('저장: 시간 압축·성능 보기도 새로 열어도 그대로이고, 망가진 저장 값은 기본값으로 돌아간다', async ({ page }) => {
  await load(page);
  await start(page);
  await openSheet(page, '#bSettings', '#settings');
  await page.locator('#segComp button[data-v="120"]').click();
  await page.locator('#tgPerf').click();
  await expect(page.locator('#perf')).toHaveClass(/on/);
  await page.reload();
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).clock.comp)).toBe(120);
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).settings.value.perf)).toBe(true);
  await page.evaluate(() => localStorage.setItem('iiv-settings-v1', '{깨진 글'));
  await page.reload();
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  const v = await page.evaluate(() => (window.__iiv as unknown as Iiv).settings.value);
  expect(v).toEqual({ comp: 60, sound: true, calm: false, perf: false, bigText: false, miniMap: true, lever: false, camFollow: true, runToggle: false, seamarkEnabled: false, mooringEnabled: false, fogEnabled: true });
});

test('저장소를 못 쓰는 기기: 놀이는 되고 설정 화면에 안내가 뜬다', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('SecurityError');
      },
    });
  });
  const errors = watchErrors(page);
  await load(page);
  await start(page);
  await openSheet(page, '#bSettings', '#settings');
  await expect(page.locator('#saveNote')).toContainText('저장할 수 없어요');
  await page.locator('#tgBig').click(); // 이번 접속에서는 바뀐다
  await expect(page.locator('html')).toHaveAttribute('data-big', '1');
  await page.locator('#tgFollow').click();
  await expect(page.locator('#tgFollow')).toHaveAttribute('aria-checked', 'false');
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).settings.value.camFollow)).toBe(false);
  await expect(page.locator('#saveNote')).toContainText('저장할 수 없어요');
  expect(errors).toEqual([]);
});

test('시작 화면: 고지가 있고, 정보 시트가 시작 화면 위로 열린다', async ({ page }) => {
  await load(page);
  await expect(page.locator('#start')).toContainText('개인이 만든 비영리 게임입니다. 등장하는 기관의 공식 콘텐츠가 아닙니다.');
  await expect(page.locator('#start')).toContainText('게임의 섬, 물때, 거리는 실제와 다릅니다. 실제 방문은 물때표와 현장 안내를 따르세요.');
  await expect(page.locator('#start')).not.toContainText('1단계 데모');
  await expect(page.locator('#stModel')).toBeVisible(); // 지금은 실제 예측 물때 파일이 없다
  await expect(page).toHaveTitle('인천 섬항해록 · 시험판');
  await page.locator('#stAbout').click();
  await expect(page.locator('#about')).toHaveClass(/open/);
  const onTop = await page.evaluate(() => {
    const r = document.querySelector('#about')!.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(60, r.height / 2));
    return !!hit?.closest('#about');
  });
  expect(onTop).toBe(true);
  await expect(page.locator('#aboutBody')).toContainText('후원이나 보증을 받은 것이 아닙니다');
  await page.locator('#about [data-close]').click();
  await expect(page.locator('#start')).toBeVisible();
});

test('낱말 줄바꿈 점검이 실제로 끊긴 낱말은 찾아내고, 괄호 앞에서 줄이 바뀐 것은 세지 않는다', async ({ page }) => {
  await installWordCheck(page);
  await load(page);
  const r = await page.evaluate(() => {
    const check = (window as unknown as { __brokenWords: (r: Element) => string[] }).__brokenWords;
    const make = (css: string, text: string) => {
      const d = document.createElement('div');
      d.style.cssText = `position:fixed;left:0;top:0;font-size:16px;background:#000;color:#fff;${css}`;
      d.textContent = text;
      document.body.append(d);
      const out = check(d);
      d.remove();
      return out;
    };
    return {
      broken: make('width:70px;word-break:break-all', '바다한가운데길이생깁니다 안녕'),
      whole: make('width:70px;word-break:keep-all', '바다 한가운데 길이 안녕'),
      paren: make('width:260px;word-break:keep-all;overflow-wrap:break-word', '섬의 크기와 한국민족문화대백과(대이작도, 소이작도)'),
    };
  });
  expect(r.broken).toContain('바다한가운데길이생깁니다');
  expect(r.whole).toEqual([]);
  expect(r.paren).toEqual([]);
});

for (const v of SIZES) {
  test(`낱말 중간 줄바꿈 없음, 글자 크게에서도 넘치지 않음: ${v.name} ${v.width}×${v.height}`, async ({ page }, info) => {
    test.skip(info.project.name !== v.project, `${v.name} 크기는 ${v.project} 프로젝트에서만 본다`);
    // 그래픽 장치가 없는 작업 환경(소프트웨어 그리기)에서는 컴퓨터 판이 1.9분, 폰 판이 2.1~2.5분 걸려서 2분으로는 모자랐다.
    test.setTimeout(300_000);
    await installWordCheck(page);
    await page.setViewportSize({ width: v.width, height: v.height });
    await load(page);

    // 시작 화면: 출항 단추가 화면 안에 보이고, 글이 낱말 중간에서 끊기지 않는다
    const inView = async (sel: string) => {
      const b = await page.locator(sel).boundingBox();
      expect(b, sel).not.toBeNull();
      expect(b!.x, `${sel} 왼쪽`).toBeGreaterThanOrEqual(-0.5);
      expect(b!.y, `${sel} 위`).toBeGreaterThanOrEqual(-0.5);
      expect(b!.x + b!.width, `${sel} 오른쪽`).toBeLessThanOrEqual(v.width + 0.5);
      expect(b!.y + b!.height, `${sel} 아래`).toBeLessThanOrEqual(v.height + 0.5);
    };
    await inView('#go');
    expect(await brokenWords(page)).toEqual([]);
    await shot(page, `start-${v.name}`);

    // 글자 크게를 켜 놓고 같은 점검을 한 번 더(설정 값을 저장해 두고 새로 연다)
    for (const big of [false, true]) {
      if (big) {
        await page.evaluate(() => localStorage.setItem('iiv-settings-v1', JSON.stringify({ comp: 60, sound: true, calm: false, perf: false, bigText: true })));
        await page.reload();
        await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
        await expect(page.locator('html')).toHaveAttribute('data-big', '1');
        await inView('#go');
        expect(await brokenWords(page), '글자 크게: 시작 화면').toEqual([]);
        await shot(page, `start-big-${v.name}`);
      }
      await start(page);
      for (const [btn, sheet, name] of [
        ['#bSettings', '#settings', 'settings'],
        ['#bJournal', '#journal', 'journal'],
        ['#bMap', '#seaMap', 'map'],
      ] as const) {
        await openSheet(page, btn, sheet);
        expect(await brokenWords(page), `${big ? '글자 크게 ' : ''}${name}`).toEqual([]);
        if (sheet === '#settings') {
          for (const id of ['tgFollow', 'tgBig', 'tgMini', 'tgLever', 'tgPerf', 'restart', 'bAbout']) {
            const control = page.locator(`#${id}`);
            await control.scrollIntoViewIfNeeded();
            await expect(control, `${v.name} ${big ? '큰 글씨' : '일반 글씨'} ${id}`).toBeInViewport();
          }
          await expect(page.locator('#settings [data-close]')).toBeInViewport(); // 고정 머리글
          await page.locator('#settings').evaluate((el) => { el.scrollTop = 0; });
        }
        await shot(page, `${name}${big ? '-big' : ''}-${v.name}`);
        await page.locator(`${sheet} [data-close]`).click();
        await expect(page.locator(sheet)).not.toHaveClass(/open/);
      }
      // 정보 화면과 섬 카드(모든 카드의 본문을 차례로 채워 본다)
      await openSheet(page, '#bSettings', '#settings');
      await page.locator('#bAbout').click();
      await expect(page.locator('#about')).toHaveClass(/open/);
      expect(await brokenWords(page), `${big ? '글자 크게 ' : ''}정보`).toEqual([]);
      await page.locator('#about [data-close]').click();
      const cards = await page.evaluate(async () => {
        // 개발 서버가 내주는 모듈을 그대로 불러 쓴다(빌드 때는 쓰이지 않는 시험 전용)
        const mod = (p: string): Promise<any> => import(/* @vite-ignore */ p); // eslint-disable-line @typescript-eslint/no-explicit-any
        const { cardHtml } = await mod('/src/ui/island-card.ts');
        const { FACTS } = await mod('/src/data/island-facts.ts');
        const { loadIslands } = await mod('/src/data/islands.ts');
        const file = loadIslands();
        const out: string[] = [];
        document.querySelector('#islandCard')!.classList.add('open');
        const check = (window as unknown as { __brokenWords: (r: Element) => string[] }).__brokenWords;
        for (const id of Object.keys(FACTS)) {
          document.querySelector('#cardBody')!.innerHTML = cardHtml(id, file);
          for (const w of check(document.querySelector('#cardBody')!)) out.push(`${id}:${w}`);
        }
        document.querySelector('#islandCard')!.classList.remove('open');
        return out;
      });
      expect(cards, `${big ? '글자 크게 ' : ''}섬 카드`).toEqual([]);

      // 놀이 화면 가장자리 글: 알림, 경고 띠, 놓침 화면
      await page.evaluate(() => {
        (window.__iiv as unknown as Iiv).toaster.show('큰풀안 앞 관측 부표(노란 표시)에 다가가면 [관측 사진]이 켜져요. 물이 빠진 지금의 풀등을 한 장 남겨 두세요.', 30);
        const w = document.querySelector('#warn')!;
        w.innerHTML = '<big>물이 돌아옵니다</big>이 자리에 물이 닿기까지 약 42초 (바다 시간 5분). 배로 돌아가세요.';
        w.classList.add('on');
      });
      await page.waitForTimeout(400);
      expect(await brokenWords(page), `${big ? '글자 크게 ' : ''}알림·경고`).toEqual([]);
      await inView('#tide');
      await inView('#toast');
      await inView('#warn');
      // 물때 카드 안 글이 카드 밖으로 넘치지 않는다
      const overflow = await page.evaluate(() => {
        const card = document.querySelector('#tide')!;
        const cr = card.getBoundingClientRect();
        return Array.from(card.querySelectorAll('*'))
          .filter((e) => (e as HTMLElement).offsetParent !== null && !(e instanceof SVGElement) && e.children.length === 0)
          .map((e) => ({ id: e.id || e.className || e.tagName, r: e.getBoundingClientRect() }))
          .filter((x) => x.r.right > cr.right + 0.5 || x.r.left < cr.left - 0.5)
          .map((x) => x.id);
      });
      expect(overflow, `${big ? '글자 크게 ' : ''}물때 카드 넘침`).toEqual([]);
      await page.evaluate(() => {
        document.querySelector('#missed')!.classList.add('on');
      });
      expect(await brokenWords(page), `${big ? '글자 크게 ' : ''}놓침 화면`).toEqual([]);
      await inView('#miGo');
      await shot(page, `play-${big ? 'big-' : ''}${v.name}`);
      await page.evaluate(() => {
        document.querySelector('#missed')!.classList.remove('on');
        document.querySelector('#warn')!.classList.remove('on');
      });
    }
  });
}
