/**
 * 배포 파일(dist/) 점검의 계산 부분. 파일 목록과 환경 값을 받아 지켜야 할 규칙을 어겼는지 찾는다.
 *   AGENT_RULES 7  인증키는 배포 파일에 없다
 *   AGENT_RULES 10 실제 위도·경도와 실제 날짜가 없다
 *   AGENT_RULES 11 결제·광고·추적·로그인·개인정보 수집이 없다(추적 코드와 광고 서버 주소가 없다)
 *   AGENT_RULES 23 시험 통로(window.__iiv)가 없다
 *   AGENT_RULES 24 처음 받는 양 8 MB 안팎
 * 파일을 읽는 일(scripts/audit-dist.ts)과 나누어 두어 가짜 파일로 시험할 수 있다.
 */

export interface AuditFile {
  /** dist/ 기준 경로(예: assets/index-abc.js) */
  path: string;
  /** 글 파일이면 내용. 그림·지형 같은 이진 파일은 null */
  text: string | null;
  /** 파일 크기(바이트) */
  bytes: number;
  /** 압축했을 때 크기(바이트) */
  gzipBytes: number;
}

export type Level = 'ok' | 'warn' | 'fail';

export interface Finding {
  rule: string;
  level: Level;
  message: string;
}

/** 이 값의 이름만 알린다. 값은 어디에도 적지 않는다. */
export interface SecretEntry {
  name: string;
  value: string;
}

/** 비밀·실제 위치 값으로 보고 배포 파일 속에서 찾아볼 환경 변수 이름(.env.example 참고) */
export const SECRET_ENV_NAMES = ['DATA_GO_KR_KEY', 'TIDEBED_URL', 'TIDE_LAT', 'TIDE_LON', 'TIDE_START'] as const;

/** 값이 너무 짧으면 우연히 겹치기 쉬워서 찾지 않는다 */
export const MIN_SECRET_LENGTH = 5;

/** 처음 받는 양의 목표(바이트). AGENT_RULES 24: 8 MB 안팎 */
export const SIZE_LIMIT_BYTES = 8 * 1024 * 1024;

/** 게임이 접속해도 되는 서버. 글꼴 서버와 SVG 이름 공간 주소(그리기 라이브러리 안의 문자열일 뿐 접속하지 않음) */
export const ALLOWED_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'www.w3.org'];

/** 있으면 안 되는 서버: 광고·방문 추적·오류 수집 */
export const TRACKER_HOSTS = [
  'google-analytics.com',
  'googletagmanager.com',
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'facebook.net',
  'facebook.com/tr',
  'hotjar.com',
  'clarity.ms',
  'mixpanel.com',
  'amplitude.com',
  'segment.com',
  'sentry.io',
  'adservice.',
  'adsystem.',
  'kakao.com/js',
  'wcs.naver.net',
  'analytics.',
];

const isText = (f: AuditFile): f is AuditFile & { text: string } => f.text !== null;
const isCode = (p: string): boolean => /\.(js|mjs|html|css)$/i.test(p);
const isData = (p: string): boolean => /\.(json|txt|csv|xml|webmanifest|svg)$/i.test(p);

export function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(2)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

function list(paths: string[], max = 4): string {
  const shown = paths.slice(0, max).join(', ');
  return paths.length > max ? `${shown} 외 ${paths.length - max}개` : shown;
}

/** 시험 통로 */
export function checkTestHook(files: AuditFile[]): Finding {
  const bad = files.filter(isText).filter((f) => f.text.includes('__iiv')).map((f) => f.path);
  return bad.length
    ? { rule: '23', level: 'fail', message: `시험 통로(__iiv)가 배포 파일에 남아 있습니다: ${list(bad)}` }
    : { rule: '23', level: 'ok', message: '시험 통로(window.__iiv)가 배포 파일에 없다' };
}

/** 인증키·요청 주소·실제 좌표 값이 배포 파일에 들어갔는지. 값은 알리지 않고 이름과 파일만 알린다. */
export function checkSecrets(files: AuditFile[], secrets: SecretEntry[]): Finding {
  const usable = secrets.filter((s) => s.value.length >= MIN_SECRET_LENGTH);
  if (usable.length === 0) {
    return { rule: '7', level: 'ok', message: '.env.local에 찾아볼 값이 없어 건너뜀(값을 넣은 뒤에는 다시 점검해야 함)' };
  }
  const hits: string[] = [];
  for (const s of usable) {
    const candidates = new Set<string>([s.value, encodeURIComponent(s.value)]);
    try {
      candidates.add(decodeURIComponent(s.value));
    } catch {
      /* 잘못된 퍼센트 인코딩은 건너뛴다 */
    }
    const where = files
      .filter(isText)
      .filter((f) => [...candidates].some((c) => c.length >= MIN_SECRET_LENGTH && f.text.includes(c)))
      .map((f) => f.path);
    if (where.length) hits.push(`${s.name}(${list(where, 2)})`);
  }
  return hits.length
    ? { rule: '7', level: 'fail', message: `.env.local의 값이 배포 파일에 들어 있습니다: ${hits.join(', ')}` }
    : { rule: '7', level: 'ok', message: `.env.local의 값 ${usable.length}개가 배포 파일에 없다(${usable.map((s) => s.name).join(', ')})` };
}

/** 한국 근처의 위도·경도 모양: 위도 33~39 + 경도 124~132, 소수 3자리 이상이 가까이 붙어 있는 것 */
const COORD_PAIR =
  /\b3[3-9]\.\d{3,}\b[^0-9.]{1,24}\b(?:12[4-9]|13[0-2])\.\d{3,}\b|\b(?:12[4-9]|13[0-2])\.\d{3,}\b[^0-9.]{1,24}\b3[3-9]\.\d{3,}\b/;
/** 자료 파일(json 등)에서는 하나만 있어도 의심한다(소수 4자리 이상) */
const COORD_SINGLE = /\b3[3-9]\.\d{4,}\b|\b(?:12[4-9]|13[0-2])\.\d{4,}\b/;
/** JS 번들에 인라인된 자료 객체 안의 좌표 키·값 쌍 */
const COORD_KEYED = /["']?(?:lat|lon|lng|lot|mapx|mapy|latitude|longitude|위도|경도)["']?\s*:\s*["']?(?:3[3-9]|12[4-9]|13[0-2])\.\d{3,}/i;

export function checkCoordinates(files: AuditFile[]): Finding {
  const bad: string[] = [];
  for (const f of files.filter(isText)) {
    if (COORD_PAIR.test(f.text) || COORD_KEYED.test(f.text)) bad.push(f.path);
    else if (isData(f.path) && COORD_SINGLE.test(f.text)) bad.push(f.path);
  }
  return bad.length
    ? { rule: '10', level: 'fail', message: `실제 위도·경도로 보이는 숫자가 있습니다: ${list(bad)}` }
    : { rule: '10', level: 'ok', message: '실제 위도·경도로 보이는 숫자가 배포 파일에 없다' };
}

/** 연-월-일 모양(ISO-8601 타임스탬프·구분자 포함)과 '2026년 12월 3일' 모양. 연·월만 쓴 자료 기준일('2026년 12월')은 허용한다. */
const DATE_FULL = [
  /(?<!\d)(?:19|20)\d{2}-(?:0?[1-9]|1[0-2])-(?:0?[1-9]|[12]\d|3[01])(?!\d)/,
  /(?<!\d)(?:19|20)\d{2}[./](?:0?[1-9]|1[0-2])[./](?:0?[1-9]|[12]\d|3[01])(?!\d)/,
  /(?<!\d)(?:19|20)\d{2}\s*년\s*(?:0?[1-9]|1[0-2])\s*월\s*(?:0?[1-9]|[12]\d|3[01])\s*일/,
];
/** 8자리로 붙여 쓴 날짜(20270401 등): 자료 파일에서만 본다. 지형·소스 코드의 큰 숫자와 섞이지 않게 앞뒤가 숫자가 아닌 것만 */
const DATE_COMPACT = /(?<![\d.])(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?![\d.])/;
/** JS 번들에 인라인된 자료 객체 안의 8자리 날짜 키·값 쌍 */
const DATE_KEYED_COMPACT =
  /["']?(?:date|reqDate|start|startDate|builtAt|created|updated|asOf|기준일)["']?\s*:\s*["']?(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])["']?/i;

export function checkDates(files: AuditFile[]): Finding {
  const bad: string[] = [];
  for (const f of files.filter(isText)) {
    if (DATE_FULL.some((r) => r.test(f.text)) || DATE_KEYED_COMPACT.test(f.text)) bad.push(f.path);
    else if (isData(f.path) && DATE_COMPACT.test(f.text)) bad.push(f.path);
  }
  return bad.length
    ? { rule: '10', level: 'fail', message: `실제 날짜로 보이는 글이 있습니다(연·월만 허용): ${list(bad)}` }
    : { rule: '10', level: 'ok', message: '실제 날짜(연-월-일)가 배포 파일에 없다(자료 기준일은 연·월만)' };
}

/** 글 파일 속의 접속 주소를 모은다. 서버 이름(host)과, 경로가 붙은 것(host/path)을 둘 다 키로 둔다. 값은 나온 파일들 */
export function findHosts(files: AuditFile[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const f of files.filter(isText)) {
    if (!isCode(f.path) && !isData(f.path)) continue;
    // https://… 와, 따옴표 바로 뒤에 오는 //… (프로토콜을 생략한 주소). 코드 주석의 // 는 세지 않는다.
    for (const m of f.text.matchAll(/(?:https?:\/\/|(?<=["'`(])\/\/)([A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,})(\/[^\s"'`<>)]*)?/g)) {
      const host = m[1].toLowerCase();
      const full = (host + (m[2] ?? '')).toLowerCase();
      const arr = out.get(host) ?? [];
      if (!arr.includes(f.path)) arr.push(f.path);
      out.set(host, arr);
      // 주소 일부(예: facebook.com/tr)로 막는 추적 서버를 위해 경로까지 같이 본다
      if (m[2]) {
        const arr2 = out.get(full) ?? [];
        if (!arr2.includes(f.path)) arr2.push(f.path);
        out.set(full, arr2);
      }
    }
  }
  return out;
}

export function checkHosts(files: AuditFile[]): Finding[] {
  const hosts = findHosts(files);
  const names = [...hosts.keys()];
  const hostKeys = names.filter((h) => !h.includes('/'));
  const pathKeys = names.filter((h) => h.includes('/'));
  const trackers = names.filter((h) =>
    TRACKER_HOSTS.some((t) => (t.includes('/') ? pathKeys.includes(h) && h.includes(t) : hostKeys.includes(h) && h.includes(t))),
  );
  const out: Finding[] = [];
  if (trackers.length) {
    out.push({ rule: '11', level: 'fail', message: `광고·방문 추적 서버로 보이는 주소가 있습니다: ${trackers.join(', ')}` });
  } else {
    out.push({ rule: '11', level: 'ok', message: '광고·방문 추적·오류 수집 서버 주소가 없다' });
  }
  const unknown = hostKeys.filter((h) => !ALLOWED_HOSTS.includes(h) && !trackers.some((tr) => tr === h || tr.startsWith(`${h}/`)));
  if (unknown.length) {
    out.push({
      rule: '11',
      level: 'warn',
      message: `처음 보는 서버 주소가 있습니다. 게임이 접속하는 곳인지 확인하세요: ${unknown.join(', ')}(${list([...new Set(unknown.flatMap((h) => hosts.get(h) ?? []))], 3)})`,
    });
  }
  out.push({
    rule: '11',
    level: 'ok',
    message: `글 파일 속 서버 주소: ${hostKeys.sort().join(', ') || '없음'}`,
  });
  return out;
}

/** 방문 추적·저장 코드: 쿠키, 전송 신호, 흔한 분석 도구 호출 */
const TRACK_CODE = /document\.cookie|navigator\.sendBeacon|\bgtag\s*\(|\bfbq\s*\(|\b_gaq\b|\bga\s*\(\s*['"]send|\bdataLayer\b/;
/** 외부 API를 게임 안에서 부르는 흔적(인증키 모양) */
const API_CALL = /\bserviceKey\b|apis\.data\.go\.kr/i;

export function checkTrackingCode(files: AuditFile[]): Finding[] {
  const track = files.filter(isText).filter((f) => isCode(f.path) && TRACK_CODE.test(f.text)).map((f) => f.path);
  const api = files.filter(isText).filter((f) => API_CALL.test(f.text)).map((f) => f.path);
  return [
    track.length
      ? { rule: '11', level: 'fail', message: `쿠키·전송 신호·분석 도구 호출이 있습니다: ${list(track)}` }
      : { rule: '11', level: 'ok', message: '쿠키·전송 신호(sendBeacon)·분석 도구 호출이 없다' },
    api.length
      ? { rule: '7', level: 'fail', message: `게임 안에서 공공데이터 API를 부르는 코드나 인증키 모양이 있습니다: ${list(api)}` }
      : { rule: '7', level: 'ok', message: '게임이 공공데이터 API를 직접 부르지 않는다(자료는 미리 받아 파일로 넣음)' },
  ];
}

export interface SizeReport {
  totalBytes: number;
  totalGzip: number;
  files: { path: string; bytes: number; gzipBytes: number }[];
}

export function sizeReport(files: AuditFile[]): SizeReport {
  const sorted = [...files].sort((a, b) => b.bytes - a.bytes);
  return {
    totalBytes: files.reduce((s, f) => s + f.bytes, 0),
    totalGzip: files.reduce((s, f) => s + f.gzipBytes, 0),
    files: sorted.map((f) => ({ path: f.path, bytes: f.bytes, gzipBytes: f.gzipBytes })),
  };
}

export function checkSize(files: AuditFile[]): Finding {
  const r = sizeReport(files);
  const msg = `배포 파일 합계 ${formatBytes(r.totalBytes)}(압축하면 약 ${formatBytes(r.totalGzip)}), 목표 ${formatBytes(SIZE_LIMIT_BYTES)} 안팎`;
  return r.totalBytes <= SIZE_LIMIT_BYTES ? { rule: '24', level: 'ok', message: msg } : { rule: '24', level: 'warn', message: `${msg}: 넘었습니다. 보고하세요` };
}

/** 모든 점검 */
export function runAudit(files: AuditFile[], secrets: SecretEntry[]): Finding[] {
  return [
    checkTestHook(files),
    checkSecrets(files, secrets),
    checkCoordinates(files),
    checkDates(files),
    ...checkHosts(files),
    ...checkTrackingCode(files),
    checkSize(files),
  ];
}

/** 하나라도 fail이면 true */
export const hasFailure = (fs: Finding[]): boolean => fs.some((f) => f.level === 'fail');
