import { existsSync, readFileSync } from 'node:fs';

/**
 * .env.local(저장소에 올리지 않는 파일)의 KEY=VALUE를 읽는다. 이미 있는 환경 변수가 먼저다.
 * 값은 화면과 기록에 찍지 않는다.
 */
export function loadEnvLocal(path = '.env.local'): void {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const v = m[2].replace(/^['"]|['"]$/g, '');
    if (v === '') continue; // .env.example에서 복사한 빈 자리는 없는 것으로 본다
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

export function need(name: string, hint: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`환경 변수 ${name}가 없습니다. .env.local에 넣어 주세요. (${hint})`);
    process.exit(1);
  }
  return v;
}

/** 인증키를 가린 주소(기록용) */
export function redact(url: string): string {
  return url.replace(/(serviceKey=)[^&]+/i, '$1***');
}
