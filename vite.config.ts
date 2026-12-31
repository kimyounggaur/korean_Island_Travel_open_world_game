import { defineConfig } from 'vitest/config';

// 개발 서버를 같은 와이파이의 폰에서도 열 수 있게 host를 연다(npm run dev가 Network 주소를 보여 준다).
// 배포용 빌드에는 index.html만 들어간다. tools/ 아래의 윤곽 편집기는 개발 서버에서만 쓴다.
export default defineConfig(({ mode }) => ({
  server: {
    host: true,
    ...(process.env.IIV_TEST_SERVER === '1' ? { hmr: false as const, watch: null } : {}),
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**'] },
  },
  optimizeDeps: { include: ['three', 'three/addons/controls/OrbitControls.js', 'three/addons/loaders/GLTFLoader.js'] },
  // three.js가 한 덩어리로 약 0.5 MB(압축 후 약 130 KB)라서 경고 기준을 조금 올린다.
  build: {
    chunkSizeWarningLimit: 800,
    // The normal web build keeps island chunks lazy and splits three. A portable HTML needs one JS module.
    ...(mode === 'offline'
      ? { outDir: 'dist-offline', rollupOptions: { output: { inlineDynamicImports: true } } }
      : {
          rollupOptions: {
            output: {
              manualChunks(id) {
                if (id.includes('/node_modules/three/') || id.includes('\\node_modules\\three\\')) return 'three';
              },
            },
          },
        }),
  },
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    environment: 'node',
    // 느린 무가속 검사 환경에서만 대기 한도를 늘리고 검증 내용은 유지한다.
    ...(process.env.IIV_SLOW_TESTS === '1' ? { testTimeout: 30_000 } : {}),
  },
}));
