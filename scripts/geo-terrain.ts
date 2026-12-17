/**
 * 지형 읽기 도구(개발 계획 07의 R-2, 설계 05의 A-2 1~4번): 지형 타일 → 섬 윤곽·봉우리·이름 후보 + 미리보기 그림.
 *
 * 쓰는 법: npm run geo:terrain                  data/geo/raw/ 아래 dem- 으로 시작하는 폴더의 타일을 읽어 data/geo/raw/terrain/ijak/ 에 씁니다
 *          npm run geo:terrain -- --help        옵션 보기
 * 실제 위도·경도와 원점은 화면과 결과 파일에 적지 않습니다(AGENT_RULES 10). 일은 scripts/lib/terrain-cli.ts가 합니다.
 */
import { runCli } from './lib/terrain-cli';

process.exit(
  runCli(process.argv.slice(2), {
    cwd: process.cwd(),
    log: (l) => console.log(l),
    err: (l) => console.error(l),
  }),
);
