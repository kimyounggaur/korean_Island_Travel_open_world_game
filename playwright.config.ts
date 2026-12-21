import { defineConfig, devices } from '@playwright/test';

// 흐름 시험. 개발 서버(vite)를 띄우고 컴퓨터 화면, 폰 세로, 폰 가로 세 가지로 연다.
// PW_CHROME_PATH: 설치된 크롬을 쓰고 싶을 때 실행 파일 경로(보통은 비워 둔다).
// PW_SWIFTSHADER=1: 그래픽 장치가 없는 환경에서 소프트웨어로 3D를 그린다(보통은 비워 둔다).
// Use an isolated Vite process for regression runs. A source save must not
// reload the game halfway through a photo, a navigation, or an IDB write.
const port = Number(process.env.PW_PORT ?? 5199);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid PW_PORT');
const exe = process.env.PW_CHROME_PATH;
const soft = process.env.PW_SWIFTSHADER === '1';

export default defineConfig({
  testDir: 'tests/e2e',
  // 하드웨어 GPU가 없는 소프트웨어 렌더러는 첫 프레임과 캡처가 오래 걸린다.
  // 일반 실행의 기준은 유지하고, 명시적으로 켠 시험 환경에서만 제한 시간을 늘린다.
  timeout: soft ? 300_000 : 90_000,
  expect: { timeout: soft ? 60_000 : 15_000 },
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
    env: { IIV_TEST_SERVER: '1' },
    reuseExistingServer: process.env.PW_REUSE_SERVER === '1',
    timeout: 120_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    // 폰 가로: 브라우저 주소창을 뺀 863×360(세로 방향보다 훨씬 낮아서 겹침이 가장 먼저 드러나는 화면)
    { name: 'phone-landscape', use: { ...devices['Pixel 7 landscape'] } },
  ],
});
