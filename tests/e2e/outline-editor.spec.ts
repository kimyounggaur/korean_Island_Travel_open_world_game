import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.describe('섬 윤곽 편집기', () => {
  test.skip(({ isMobile }) => isMobile, '편집기는 컴퓨터 화면용');

  test('예시를 불러오고 섬을 하나 그려 저장한다', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/tools/outline-editor.html');
    // 새 권역은 빈 바다로 시작한다
    await page.locator('#bNew').click();
    await expect(page.locator('#list button')).toHaveCount(0);
    await page.locator('#bSample').click();
    await expect(page.locator('#list button')).toHaveCount(3); // 섬 2 + 모래톱 1
    await expect(page.locator('#status')).toContainText('문제 없음');

    // 섬 그리기: 권역 안 오른쪽 아래 바다에 네 점(권역은 화면 가운데 정사각형)
    await page.locator('#bAddIsl').click();
    const box = (await page.locator('#cv').boundingBox())!;
    const pts = [
      [0.62, 0.62],
      [0.7, 0.62],
      [0.7, 0.7],
      [0.62, 0.7],
    ];
    for (const [fx, fy] of pts) await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    await page.locator('#bDone').click();
    await expect(page.locator('#list button')).toHaveCount(4);

    // 높이 미리보기를 켜도 오류가 없다
    await page.locator('#bPreview').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/screens/outline-editor.png' });

    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#bSave').click()]);
    const path = await dl.path();
    const saved = JSON.parse(readFileSync(path!, 'utf8'));
    expect(saved.format).toBe('iiv-outline');
    expect(saved.islands).toHaveLength(3);
    expect(saved.islands[2].outline).toHaveLength(4);
    expect(errors).toEqual([]);
  });

  test('마우스 자리(m)가 보이고, 장소 파일을 겹쳐 볼 수 있다', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/tools/outline-editor.html');
    const box = (await page.locator('#cv').boundingBox())!;
    // 화면 가운데는 권역 원점(0, 0) 근처
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#mpos')).toContainText('마우스 자리(m)');
    await expect(page.locator('#mpos')).toContainText(/x -?\d+/);
    await expect(page.locator('#mpos')).not.toContainText(/위도|경도/);

    // 연습 바다 윤곽(예시) 위에 연습 바다 장소 파일을 겹친다
    await page.locator('#bSample').click();
    await page.locator('#fPlaces').setInputFiles('assets/terrain/practice-sea.places.json');
    await expect(page.locator('#status')).toContainText('장소 파일을 겹쳐 봅니다');
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'test-results/screens/outline-editor-places.png' });

    // 고장 난 파일은 이유를 알려 준다
    await page.locator('#fPlaces').setInputFiles({ name: 'bad.places.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"iiv-places","version":1}') });
    await expect(page.locator('#status')).toContainText('고칠 것');
    expect(errors).toEqual([]);
  });

  test('방파제·등대·대합실이 든 장소 파일을 겹치면 상태 글에 개수가 나오고, 마우스 자리에 선착장 뿌리 기준 방위와 거리가 나온다', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const base = JSON.parse(readFileSync('assets/terrain/practice-sea.places.json', 'utf8')) as Record<string, unknown>;
    const withHarbor = {
      ...base,
      breakwaters: [
        { id: 'bw-1', name: '시험 방파제', pts: [[520, -1150], [520, -1050], [560, -960]], armor: 'right', light: { color: 'green', sec: 5 } },
        { id: 'bw-2', name: '시험 방파제 둘', pts: [[250, -1150], [250, -1060]], armor: 'none', p: true },
      ],
      shelters: [{ id: 'sh-1', name: '시험 대합실', x: 470, z: -1120, dirDeg: 90 }],
    };
    await page.goto('/tools/outline-editor.html');
    await page.locator('#bSample').click();
    await page.locator('#fPlaces').setInputFiles({ name: 'harbor.places.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(withHarbor)) });
    const status = page.locator('#status');
    await expect(status).toContainText('장소 파일을 겹쳐 봅니다');
    await expect(status).toContainText('방파제 2');
    await expect(status).toContainText('등대 1');
    await expect(status).toContainText('대합실 1');
    await expect(status).toContainText('확인 전(점선) 1');

    // 방파제 그림이 실제로 그려진다: 방파제 첫 점 둘레의 화면 색이 배경과 달라진다(회색 선)
    await page.waitForTimeout(200);
    const grey = await page.evaluate(() => {
      const cv = document.getElementById('cv') as HTMLCanvasElement;
      const ctx = cv.getContext('2d')!;
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 168) < 6 && Math.abs(d[i + 1] - 168) < 6 && Math.abs(d[i + 2] - 158) < 6) n++;
      return n;
    });
    expect(grey, '방파제 회색 선').toBeGreaterThan(20);
    const green = await page.evaluate(() => {
      const cv = document.getElementById('cv') as HTMLCanvasElement;
      const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 88) < 6 && Math.abs(d[i + 1] - 211) < 6 && Math.abs(d[i + 2] - 107) < 6) n++;
      return n;
    });
    expect(green, '등대 초록 점').toBeGreaterThan(10);

    // 마우스 자리 줄: 가장 가까운 선착장 뿌리에서의 방위와 거리. 화면에 나온 x, z로 직접 다시 계산해 맞춘다.
    const box = (await page.locator('#cv').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const line = (await page.locator('#mpos').textContent()) ?? '';
    const m = /x (-?\d+) .* z (-?\d+) .*연습 선착장 뿌리에서 방위 (\d+)도 · 거리 (\d+) m/.exec(line);
    expect(m, line).not.toBeNull();
    const [x, z, deg, dist] = m!.slice(1).map(Number);
    const dx = x - 400;
    const dz = z - -1150;
    expect(Math.abs(dist - Math.hypot(dx, dz))).toBeLessThanOrEqual(1.5);
    const expectDeg = (Math.atan2(dx, -dz) * 180) / Math.PI;
    const diff = Math.abs((((deg - expectDeg) % 360) + 540) % 360 - 180);
    expect(Math.min(diff, 360 - diff)).toBeLessThanOrEqual(1.5);
    await page.screenshot({ path: 'test-results/screens/outline-editor-harbor.png' });

    // 장소 파일을 치우면 뿌리 기준 글도 사라진다
    await page.locator('#bPlacesClear').click();
    await page.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2 + 3);
    await expect(page.locator('#mpos')).not.toContainText('선착장 뿌리');
    expect(errors).toEqual([]);
  });

  test('새 윤곽 위에 지형 밑그림, 옛 윤곽, 내리지 않는 구역을 겹쳐 볼 수 있다', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/tools/outline-editor.html');
    await page.locator('#fOpen').setInputFiles('assets/terrain/ijak.outline.json');
    await expect(page.locator('#status')).toContainText('문제 없음');
    await expect(page.locator('#list button')).toHaveCount(11); // 섬 9 + 모래톱 2

    // 지형 밑그림: 어떤 그림이든 폭이 윤곽 한 변(m)으로, 자리가 원점으로 맞춰진다(시험에는 1×1 그림을 쓴다)
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    await page.locator('#fTerrainImg').setInputFiles({ name: 'preview.png', mimeType: 'image/png', buffer: png });
    await expect(page.locator('#status')).toContainText('지형 밑그림을 깔았습니다');
    await expect(page.locator('#imgW')).toHaveValue('12000');
    await expect(page.locator('#imgA')).toHaveValue('0.6');

    // 옛 손그림 윤곽을 점선으로 겹친다. 저장 결과에는 들어가지 않는다.
    await page.locator('#bGhostOld').click();
    await expect(page.locator('#status')).toContainText('옛 손그림 윤곽');
    await expect(page.locator('#list button')).toHaveCount(11);

    // 장소 파일의 '내리지 않는 구역'도 보인다
    await page.locator('#fPlaces').setInputFiles('assets/terrain/ijak.places.json');
    await expect(page.locator('#status')).toContainText('내리지 않는 구역 5');
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'test-results/screens/outline-editor-ijak.png' });

    // 겹친 윤곽 끄기, 고장 난 파일은 이유를 알려 준다
    await page.locator('#bGhostClear').click();
    await page.locator('#fGhost').setInputFiles({ name: 'bad.outline.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"iiv-outline"}') });
    await expect(page.locator('#status')).toContainText('고칠 것');

    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#bSave').click()]);
    const saved = JSON.parse(readFileSync((await dl.path())!, 'utf8'));
    expect(saved.islands).toHaveLength(9);
    expect(saved.notes).toContain('코페르니쿠스 지형에서 따서 사람이 다듬음');
    expect(JSON.stringify(saved)).not.toMatch(/ghost|옛 손그림/);
    expect(errors).toEqual([]);
  });
});
