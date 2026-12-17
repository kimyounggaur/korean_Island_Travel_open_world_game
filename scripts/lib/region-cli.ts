/**
 * npm run geo:region 의 알맹이(개발 계획 07의 R-3): 새 권역의 '원점'을 정한다.
 *
 * 하는 일: 이미 있는 권역(기본 ijak)의 원점에서 동쪽·남쪽으로 몇 m 옮긴 자리를 새 권역의 원점으로
 *          data/geo/raw/regions.json(git 제외)에 적는다. 새 권역의 지형 후보(npm run geo:terrain -- --region <이름>)는 이 원점을 따른다.
 * 쓰는 곳: data/geo/raw/regions.json 한 곳뿐. 다른 권역의 원점과 `_메모`는 그대로 둔다.
 * 지키는 것: 위도·경도와 원점 값은 화면에도, 로그에도, 이 도구가 쓰는 어느 파일에도 적지 않는다(AGENT_RULES 10).
 *            적는 것은 옮긴 거리(m)와 방향뿐이다. 시험할 수 있게 process를 건드리지 않고 입출력은 io로 받는다.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { project, unproject, type LatLon } from './chart';

export interface RegionIo {
  cwd: string;
  log: (line: string) => void;
  err: (line: string) => void;
}

export const REGIONS_FILE = 'data/geo/raw/regions.json';

export const HELP = `권역 원점 정하기(R-3)
  npm run geo:region -- --name <새 권역> --east <m> --south <m> [옵션]

하는 일: 이미 있는 권역의 원점에서 동쪽(+)·남쪽(+)으로 몇 m 옮긴 자리를 새 권역의 원점으로 ${REGIONS_FILE}에 적습니다.
  --name <이름>     새 권역 이름(영문 소문자·숫자·붙임표. 예: deokjeok)
  --from <이름>     기준이 되는 권역(기본 ijak)
  --east <m>        동쪽으로 옮길 거리(서쪽이면 음수). 실제 크기 m
  --south <m>       남쪽으로 옮길 거리(북쪽이면 음수). 실제 크기 m
  --note <글>       권역 원점 옆에 적어 둘 설명(선택). 위도·경도는 적지 마세요
  --force           이미 있는 이름의 원점을 바꿉니다(ijak은 해도·장소 파일이 따르므로 이 선택으로도 바꾸지 못합니다)
  --help            이 도움말
위도·경도와 원점 값은 화면과 기록에 적지 않습니다. 보이는 것은 옮긴 거리와 방향뿐입니다.`;

/** 새 권역 이름: 영문 소문자로 시작, 소문자·숫자·붙임표 */
export const NAME_RE = /^[a-z][a-z0-9-]{0,30}$/;
/** 대이작도 권역: 해도 점과 장소 파일이 이 원점을 따르므로 바꾸지 못한다 */
const PROTECTED = new Set(['ijak']);

interface Opts {
  name: string | null;
  from: string;
  east: number | null;
  south: number | null;
  note: string | null;
  force: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): Opts | string {
  const o: Opts = { name: null, from: 'ijak', east: null, south: null, note: null, force: false, help: false };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    const v = argv[k + 1];
    const take = (): string | undefined => {
      k++;
      return v;
    };
    if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--force') o.force = true;
    else if (a === '--name' || a === '--from' || a === '--note') {
      const t = take();
      if (t === undefined || t.startsWith('--')) return `${a} 뒤에는 값이 와야 합니다`;
      if (a === '--name') o.name = t;
      else if (a === '--from') o.from = t;
      else o.note = t;
    } else if (a === '--east' || a === '--south') {
      const t = take();
      const x = Number(t);
      if (t === undefined || t.trim() === '' || !Number.isFinite(x)) return `${a} 뒤에는 숫자(m)가 와야 합니다`;
      if (a === '--east') o.east = x;
      else o.south = x;
    } else return `알 수 없는 옵션입니다: ${a}  (npm run geo:region -- --help)`;
  }
  return o;
}

const round6 = (v: number): number => Math.round(v * 1e6) / 1e6;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 원점에서 동쪽 east m, 남쪽 south m 옮긴 자리(소수점 6자리, 실제 약 0.1 m) */
export function offsetOrigin(from: LatLon, east: number, south: number): LatLon {
  const ll = unproject({ x: east, z: south }, from);
  return { lat: round6(ll.lat), lon: round6(ll.lon) };
}

/** 옮긴 거리를 사람이 읽는 말로: '서쪽 11,800 m, 북쪽 6,500 m' */
export function shiftText(east: number, south: number): string {
  const f = (v: number): string => Math.round(Math.abs(v)).toLocaleString('en-US');
  const ew = east === 0 ? '' : `${east > 0 ? '동쪽' : '서쪽'} ${f(east)} m`;
  const ns = south === 0 ? '' : `${south > 0 ? '남쪽' : '북쪽'} ${f(south)} m`;
  return [ew, ns].filter(Boolean).join(', ') || '옮김 없음';
}

/** 종료 코드(0 성공, 1 실패)를 돌려준다. */
export function runCli(argv: string[], io: RegionIo): number {
  const fail = (...lines: string[]): number => {
    for (const l of lines) io.err(l);
    return 1;
  };
  const opts = parseArgs(argv);
  if (typeof opts === 'string') return fail(opts);
  if (opts.help) {
    io.log(HELP);
    return 0;
  }
  if (opts.name === null) return fail('--name <새 권역 이름>이 없습니다(예: --name deokjeok)');
  if (!NAME_RE.test(opts.name)) return fail('권역 이름은 영문 소문자로 시작하고 소문자·숫자·붙임표만 쓸 수 있습니다');
  if (PROTECTED.has(opts.name)) return fail(`'${opts.name}' 권역의 원점은 해도 점과 장소 파일이 따르므로 이 도구로 바꾸지 않습니다`);
  if (opts.east === null || opts.south === null) return fail('--east <m>와 --south <m>를 모두 알려 주세요(서쪽·북쪽은 음수)');
  if (Math.hypot(opts.east, opts.south) > 100000) return fail('옮기는 거리가 100 km를 넘습니다. 숫자를 확인하세요');
  if (opts.name === opts.from) return fail('새 권역 이름이 기준 권역과 같습니다');

  const path = join(io.cwd, REGIONS_FILE);
  if (!existsSync(path)) return fail(`${REGIONS_FILE}가 없습니다. 먼저 npm run geo:chart로 대이작도 권역 원점을 만드세요(이 파일은 git에 올라가지 않습니다)`);
  let file: Record<string, unknown>;
  try {
    const j: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (!j || typeof j !== 'object' || Array.isArray(j)) return fail(`${REGIONS_FILE}가 객체가 아닙니다`);
    file = j as Record<string, unknown>;
  } catch {
    return fail(`${REGIONS_FILE}를 읽을 수 없습니다(JSON이 망가졌습니다)`);
  }

  const base = file[opts.from] as { lat?: unknown; lon?: unknown } | undefined;
  if (!base || !isNum(base.lat) || !isNum(base.lon)) return fail(`${REGIONS_FILE}에 '${opts.from}' 권역의 원점이 없습니다(--from을 확인하세요)`);
  const from: LatLon = { lat: base.lat, lon: base.lon };

  const old = file[opts.name] as { lat?: unknown; lon?: unknown } | undefined;
  if (old !== undefined && !opts.force) {
    return fail(`'${opts.name}' 권역의 원점이 이미 있습니다. 바꾸려면 --force를 붙이세요(이 원점에서 만든 윤곽 후보와 윤곽 파일의 좌표가 모두 달라집니다)`);
  }

  const origin = offsetOrigin(from, opts.east, opts.south);
  // 거꾸로 재어 본다: 옮긴 거리가 맞게 적혔는지(반올림 때문에 몇 십 cm까지 어긋날 수 있다)
  const back = project(origin, from);
  const miss = Math.hypot(back.x - opts.east, back.z - opts.south);
  if (!(miss < 0.5)) return fail(`옮긴 자리를 거꾸로 재어 보니 ${miss.toFixed(1)} m 어긋납니다. 거리를 확인하세요`);

  file[opts.name] = {
    lat: origin.lat,
    lon: origin.lon,
    기준: { 권역: opts.from, 동쪽_m: opts.east, 남쪽_m: opts.south },
    맞춤_방식: `'${opts.from}' 원점에서 옮기기만 함(돌리기·늘리기 없음)`,
    ...(opts.note ? { 설명: opts.note } : {}),
  };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(file, null, 1) + '\n');

  const dist = Math.hypot(opts.east, opts.south);
  io.log(`권역 '${opts.name}'의 원점을 '${opts.from}' 원점에서 ${shiftText(opts.east, opts.south)} 옮긴 자리(직선 ${(dist / 1000).toFixed(1)} km)로 ${REGIONS_FILE}에 적었습니다.`);
  io.log(`  거꾸로 재어 본 어긋남: ${miss.toFixed(2)} m. 위도·경도 값은 이 도구가 화면에 찍지 않습니다.`);
  io.log(`  다음: npm run geo:terrain -- --region ${opts.name} --size <상자 m> --level 3`);
  return 0;
}
