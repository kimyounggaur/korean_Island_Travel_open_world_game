/**
 * 수평선의 먼 섬 도구(설계 05의 A-3): 지형 타일 → 권역 가운데에서 본 방위별 먼 섬 높이(게임 값) 파일.
 *
 * 쓰는 법: npm run geo:horizon                  data/geo/raw/ 아래 dem- 으로 시작하는 폴더의 타일을 읽어 public/terrain/ijak.horizon.json 에 씁니다
 *          npm run geo:horizon -- --dry-run     계산과 보고만 하고 파일은 쓰지 않습니다
 *          npm run geo:horizon -- --help        옵션 보기
 * 실제 위도·경도와 원점은 화면과 결과 파일에 적지 않습니다(AGENT_RULES 10). 일은 scripts/lib/horizon-cli.ts가 합니다.
 */
import { runCli } from './lib/horizon-cli';

process.exit(
  runCli(process.argv.slice(2), {
    cwd: process.cwd(),
    log: (l) => console.log(l),
    err: (l) => console.error(l),
  }),
);
