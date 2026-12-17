/**
 * 새 권역의 원점 정하기(개발 계획 07의 R-3): 이미 있는 권역의 원점에서 몇 m 옮긴 자리를 data/geo/raw/regions.json에 적습니다.
 *
 * 쓰는 법: npm run geo:region -- --name deokjeok --east -11800 --south -6500
 *          npm run geo:region -- --help        옵션 보기
 * 실제 위도·경도와 원점은 화면과 결과에 적지 않습니다(AGENT_RULES 10). 일은 scripts/lib/region-cli.ts가 합니다.
 */
import { runCli } from './lib/region-cli';

process.exit(
  runCli(process.argv.slice(2), {
    cwd: process.cwd(),
    log: (l) => console.log(l),
    err: (l) => console.error(l),
  }),
);
