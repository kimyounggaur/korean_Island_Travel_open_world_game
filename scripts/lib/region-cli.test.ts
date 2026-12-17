import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { project, type LatLon } from './chart';
import { HELP, NAME_RE, offsetOrigin, runCli, shiftText } from './region-cli';
import { readOrigin } from './terrain-cli';

// 시험용 원점: 실제 권역과 상관없는 가상 위치
const O: LatLon = { lat: 12.345678, lon: 34.567891 };
const LEAK = ['12.3456', '34.5678', '12.345678', '34.567891'];

let root: string;
let logs: string[];
let errs: string[];
const io = () => ({ cwd: root, log: (l: string) => logs.push(l), err: (l: string) => errs.push(l) });
const regionsPath = () => join(root, 'data', 'geo', 'raw', 'regions.json');
const readRegions = () => JSON.parse(readFileSync(regionsPath(), 'utf8')) as Record<string, { lat?: number; lon?: number }>;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'iiv-region-'));
  mkdirSync(join(root, 'data', 'geo', 'raw'), { recursive: true });
  writeFileSync(regionsPath(), JSON.stringify({ _메모: '권역 원점 메모', ijak: { ...O, 맞춘_섬: ['가'], 맞춤_방식: '시험' } }, null, 1) + '\n');
  logs = [];
  errs = [];
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('offsetOrigin / shiftText', () => {
  it('동쪽·남쪽으로 옮긴 자리를 거꾸로 재면 그 거리가 0.5 m 안으로 나온다(13 km 옮김도)', () => {
    for (const [e, s] of [[-11800, -6500], [5000, 0], [0, -9000], [123.4, 567.8], [20000, 15000]]) {
      const o = offsetOrigin(O, e, s);
      const q = project(o, O);
      expect(Math.hypot(q.x - e, q.z - s), `${e},${s}`).toBeLessThan(0.5);
    }
  });

  it('옮김 없음이면 원점 그대로', () => {
    expect(offsetOrigin(O, 0, 0)).toEqual(O);
  });

  it('옮긴 거리를 사람이 읽는 말로 쓴다', () => {
    expect(shiftText(-11800, -6500)).toBe('서쪽 11,800 m, 북쪽 6,500 m');
    expect(shiftText(3000, 250)).toBe('동쪽 3,000 m, 남쪽 250 m');
    expect(shiftText(0, -40)).toBe('북쪽 40 m');
    expect(shiftText(0, 0)).toBe('옮김 없음');
  });

  it('권역 이름 규칙', () => {
    for (const ok of ['deokjeok', 'ijak', 'yeongheung-2']) expect(NAME_RE.test(ok), ok).toBe(true);
    for (const bad of ['', 'Deokjeok', '덕적도', '1abc', 'a b', '-x']) expect(NAME_RE.test(bad), bad).toBe(false);
  });
});

describe('npm run geo:region (runCli)', () => {
  it('새 권역을 regions.json에 적고, 다른 권역과 메모는 그대로 둔다', () => {
    const code = runCli(['--name', 'deokjeok', '--east', '-11800', '--south', '-6500', '--note', '시험 권역'], io());
    expect(code).toBe(0);
    expect(errs).toEqual([]);
    const j = readRegions();
    expect(j.ijak).toEqual({ ...O, 맞춘_섬: ['가'], 맞춤_방식: '시험' });
    expect((j as Record<string, unknown>)._메모).toBe('권역 원점 메모');
    const d = j.deokjeok as { lat: number; lon: number; 기준: unknown; 설명?: string };
    expect(d.기준).toEqual({ 권역: 'ijak', 동쪽_m: -11800, 남쪽_m: -6500 });
    expect(d.설명).toBe('시험 권역');
    // 새 원점은 기준에서 서쪽 11.8 km, 북쪽 6.5 km 떨어져 있다
    const q = project({ lat: d.lat, lon: d.lon }, O);
    expect(Math.abs(q.x + 11800)).toBeLessThan(0.5);
    expect(Math.abs(q.z + 6500)).toBeLessThan(0.5);
  });

  it('geo:terrain이 읽는 방식(readOrigin)으로 새 원점을 읽을 수 있고, 새 원점에서 본 기준 원점은 반대쪽에 있다', () => {
    expect(runCli(['--name', 'deokjeok', '--east', '-11800', '--south', '-6500'], io())).toBe(0);
    const o = readOrigin(root, 'deokjeok');
    expect(typeof o).toBe('object');
    const back = project(O, o as LatLon);
    expect(Math.abs(back.x - 11800)).toBeLessThan(40); // 방위 등거리 투영이라 다른 원점에서 재면 수십 m까지 달라질 수 있다
    expect(Math.abs(back.z - 6500)).toBeLessThan(40);
    expect(typeof readOrigin(root, 'ijak')).toBe('object');
  });

  it('화면과 오류 글에 위도·경도 값이 나오지 않는다', () => {
    runCli(['--name', 'deokjeok', '--east', '-11800', '--south', '-6500'], io());
    runCli(['--name', 'deokjeok', '--east', '1', '--south', '1'], io()); // 이미 있음 → 오류
    runCli(['--name', 'ijak', '--east', '1', '--south', '1', '--force'], io());
    const all = [...logs, ...errs].join('\n');
    for (const s of LEAK) expect(all).not.toContain(s);
    expect(all).toContain('서쪽 11,800 m, 북쪽 6,500 m');
    expect(all).toContain('직선 13.5 km');
  });

  it('이미 있는 권역은 --force 없이는 바꾸지 않고, --force를 주면 바꾼다', () => {
    expect(runCli(['--name', 'deokjeok', '--east', '-11800', '--south', '-6500'], io())).toBe(0);
    const first = readRegions().deokjeok;
    logs.length = errs.length = 0;
    expect(runCli(['--name', 'deokjeok', '--east', '-3000', '--south', '0'], io())).toBe(1);
    expect(errs.join('\n')).toContain('--force');
    expect(readRegions().deokjeok).toEqual(first);
    expect(runCli(['--name', 'deokjeok', '--east', '-3000', '--south', '0', '--force'], io())).toBe(0);
    expect(readRegions().deokjeok).not.toEqual(first);
  });

  it('대이작도 권역(ijak)의 원점은 --force로도 바꾸지 못한다', () => {
    expect(runCli(['--name', 'deokjeok', '--east', '-11800', '--south', '-6500'], io())).toBe(0);
    errs.length = 0;
    expect(runCli(['--name', 'ijak', '--from', 'deokjeok', '--east', '5', '--south', '5', '--force'], io())).toBe(1);
    expect(runCli(['--name', 'ijak', '--east', '5', '--south', '5', '--force'], io())).toBe(1);
    expect(errs.join('\n')).toContain('해도 점과 장소 파일');
    expect(errs.join('\n')).not.toContain('같습니다');
    expect(readRegions().ijak).toEqual({ ...O, 맞춘_섬: ['가'], 맞춤_방식: '시험' });
  });

  it('잘못된 입력은 파일을 건드리지 않고 이유를 알린다', () => {
    const before = readFileSync(regionsPath(), 'utf8');
    const cases: [string[], string][] = [
      [['--east', '1', '--south', '1'], '--name'],
      [['--name', 'Deok', '--east', '1', '--south', '1'], '영문 소문자'],
      [['--name', 'deokjeok', '--south', '1'], '--east'],
      [['--name', 'deokjeok', '--east', 'abc', '--south', '1'], '숫자'],
      [['--name', 'deokjeok', '--east', '1', '--south', '1', '--from', 'nowhere'], "'nowhere' 권역의 원점이 없습니다"],
      [['--name', 'ijak2', '--from', 'ijak', '--east', '99999', '--south', '99999'], '100 km'],
      [['--name', 'x', '--from', 'x', '--east', '1', '--south', '1'], '같습니다'],
      [['--name', 'deokjeok', '--east', '1', '--south', '1', '--bogus'], '알 수 없는 옵션'],
    ];
    for (const [args, msg] of cases) {
      errs.length = 0;
      expect(runCli(args, io()), args.join(' ')).toBe(1);
      expect(errs.join('\n'), args.join(' ')).toContain(msg);
    }
    expect(readFileSync(regionsPath(), 'utf8')).toBe(before);
  });

  it('regions.json이 없거나 깨졌으면 알린다', () => {
    writeFileSync(regionsPath(), '{ 깨짐');
    expect(runCli(['--name', 'deokjeok', '--east', '1', '--south', '1'], io())).toBe(1);
    expect(errs.join('\n')).toContain('JSON이 망가졌습니다');
    rmSync(regionsPath());
    errs.length = 0;
    expect(runCli(['--name', 'deokjeok', '--east', '1', '--south', '1'], io())).toBe(1);
    expect(errs.join('\n')).toContain('geo:chart');
  });

  it('--help는 도움말을 보여 주고 아무것도 쓰지 않는다', () => {
    const before = readFileSync(regionsPath(), 'utf8');
    expect(runCli(['--help'], io())).toBe(0);
    expect(logs.join('\n')).toBe(HELP);
    expect(readFileSync(regionsPath(), 'utf8')).toBe(before);
  });
});
