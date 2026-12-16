/**
 * 배포 파일(dist/) 점검. 공개 전에 설계 원칙을 빌드 결과에서 직접 찾아 확인한다.
 *   npm run audit:dist          (npm run check의 마지막에도 돈다. 먼저 npm run build가 있어야 함)
 *   npm run audit:dist -- dist  (다른 폴더를 볼 때)
 * 읽기만 한다. .env.local의 값은 '배포 파일에 들어 있는지'만 보고 화면에 찍지 않는다.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { loadEnvLocal } from './lib/env';
import { SECRET_ENV_NAMES, checkCoordinates, checkDates, formatBytes, hasFailure, runAudit, sizeReport, type AuditFile, type Finding } from './lib/audit';

const TEXT_EXT = /\.(js|mjs|html|css|json|svg|txt|xml|webmanifest|map|csv)$/i;

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isSymbolicLink()) continue;
    if (ent.isDirectory()) out.push(...walk(p));
    else if (ent.isFile()) out.push(p);
  }
  return out;
}

export function readDist(dir: string): AuditFile[] {
  return walk(dir)
    .sort()
    .map((p) => {
      const buf = readFileSync(p);
      return {
        path: relative(dir, p).split('\\').join('/'),
        text: TEXT_EXT.test(p) ? buf.toString('utf8') : null,
        bytes: buf.length,
        gzipBytes: gzipSync(buf).length,
      };
    });
}

function readDataFiles(dir = 'src/data'): AuditFile[] {
  if (!existsSync(dir)) return [];
  return walk(dir)
    .filter((p) => /\.json$/i.test(p))
    .sort()
    .map((p) => {
      const buf = readFileSync(p);
      return {
        path: p.split('\\').join('/'),
        text: buf.toString('utf8'),
        bytes: buf.length,
        gzipBytes: gzipSync(buf).length,
      };
    });
}

const MARK: Record<Finding['level'], string> = { ok: '✓', warn: '⚠', fail: '✗' };

function main(): void {
  const dir = process.argv[2] ?? 'dist';
  if (!existsSync(join(dir, 'index.html'))) {
    console.error(`${dir}/index.html이 없습니다. 먼저 npm run build를 돌려 주세요.`);
    process.exit(1);
  }
  loadEnvLocal();
  const secrets = SECRET_ENV_NAMES.map((name) => ({ name, value: process.env[name] ?? '' }));
  const files = readDist(dir);
  const dataFiles = readDataFiles();
  const dataFails = dataFiles.length
    ? [checkCoordinates(dataFiles), checkDates(dataFiles)].filter((f) => f.level === 'fail')
    : [];
  const findings = [...runAudit(files, secrets), ...dataFails];

  console.log(`배포 파일 점검(${dir}/)`);
  for (const f of findings) console.log(` ${MARK[f.level]} [규칙 ${f.rule}] ${f.message}`);

  const r = sizeReport(files);
  console.log('\n파일 크기(큰 순)');
  for (const f of r.files) console.log(`  ${formatBytes(f.bytes).padStart(10)}  (압축 약 ${formatBytes(f.gzipBytes).padStart(9)})  ${f.path}`);
  console.log(`  ${formatBytes(r.totalBytes).padStart(10)}  (압축 약 ${formatBytes(r.totalGzip).padStart(9)})  합계 ${r.files.length}개`);

  const fails = findings.filter((f) => f.level === 'fail').length;
  const warns = findings.filter((f) => f.level === 'warn').length;
  console.log(`\n결과: ${hasFailure(findings) ? `어긴 곳 ${fails}개` : '통과'}${warns ? `, 확인할 곳 ${warns}개` : ''}`);
  if (hasFailure(findings)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
