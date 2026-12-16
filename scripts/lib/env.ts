import { existsSync, readFileSync } from 'node:fs';

/** .env 문자열에서 KEY=VALUE를 파싱한다(뒤 공백·주석·따옴표 정리). */
export function parseEnvText(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    const quoted = v.match(/^(['"])(.*?)\1(?:\s+#.*)?$/);
    if (quoted) {
      v = quoted[2];
    } else {
      v = v.replace(/\s+#.*$/, '').trim();
    }
    if (v === '') continue; // .env.example에서 복사한 빈 자리는 없는 것으로 본다
    out[m[1]] = v;
  }
  return out;
}

/**
 * .env.local(저장소에 올리지 않는 파일)의 KEY=VALUE를 읽는다. 이미 있는 환경 변수가 먼저다.
 * 값은 화면과 기록에 찍지 않는다.
 */
export function loadEnvLocal(path = '.env.local'): void {
  if (!existsSync(path)) return;
  const parsed = parseEnvText(readFileSync(path, 'utf8'));
  for (const [k, v] of Object.entries(parsed)) {
    if (process.env[k] === undefined) process.env[k] = v;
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

/** 인증키·실제 좌표·요청 날짜를 가린 문자열(기록·오류 출력용) */
export function redact(text: string, secrets: readonly string[] = []): string {
  let out = text.replace(/((?:^|[?&])(?:serviceKey|lat|lot|lon|reqDate)=)[^&\s"'<>]+/gi, '$1***');
  for (const raw of secrets) {
    if (!raw || raw.length < 4) continue;
    const forms = new Set<string>([raw, encodeURIComponent(raw)]);
    try {
      forms.add(decodeURIComponent(raw));
    } catch {
      /* 잘못된 퍼센트 인코딩은 무시 */
    }
    for (const f of forms) {
      if (f.length >= 4) out = out.replaceAll(f, '***');
    }
  }
  return out;
}

/** 시간 제한이 있고 오류 메시지에 비밀값·좌표가 남지 않는 fetch */
export async function safeFetch(url: string, opts: { timeoutMs?: number; secrets?: readonly string[] } = {}): Promise<Response> {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`요청 실패(${redact(url, opts.secrets)}): ${redact(msg, opts.secrets)}`);
  }
}
