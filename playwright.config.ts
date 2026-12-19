import { defineConfig, devices } from '@playwright/test';

// 흐름 시험. 개발 서버(vite)를 띄우고 컴퓨터 화면, 폰 세로, 폰 가로 세 가지로 연다.
// PW_CHROME_PATH: 설치된 크롬을 쓰고 싶을 때 실행 파일 경로(보통은 비워 둔다).
// PW_SWIFTSHADER=1: 그래픽 장치가 없는 환경에서 소프트웨어로 3D를 그린다(보통은 비워 둔다).
const port = 5199;
const exe = process.env.PW_CHROME_PATH;
const soft = process.env.PW_SWIFTSHADER === '1';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    launchOptions: {
      ...(exe ? { executablePath: exe } : {}),
      args: soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [],
    },
  },
  webServer: {
    command: `npx vite --port ${port} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    // CPU 소프트웨어 렌더러는 폰의 CSS 화면 크기는 유지하고 DPR만 1로 낮춰 시간 초과를 줄인다. 실제 기기 성능 측정은 아니다.
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'], ...(soft ? { deviceScaleFactor: 1 } : {}) } },
    // 폰 가로: 브라우저 주소창을 뺀 863×360(세로 방향보다 훨씬 낮아서 겹침이 가장 먼저 드러나는 화면)
    { name: 'phone-landscape', use: { ...devices['Pixel 7 landscape'], ...(soft ? { deviceScaleFactor: 1 } : {}) } },
  ],
});
