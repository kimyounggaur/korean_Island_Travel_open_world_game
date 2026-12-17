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
