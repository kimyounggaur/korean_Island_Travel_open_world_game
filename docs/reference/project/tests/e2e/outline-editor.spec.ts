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
});
