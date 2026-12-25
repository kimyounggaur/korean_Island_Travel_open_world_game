# 먹빛 뱃길 M-6 — 최신 main 재통합 검증 기록

- 작업일: 2026-12-25
- 저장소: [korean_Island_Travel_open_world_game](https://github.com/kimyounggaur/korean_Island_Travel_open_world_game)
- 재통합 기준: [fa2ee95eba416a1b3f91b1cb74256d7e3ed4074b](https://github.com/kimyounggaur/korean_Island_Travel_open_world_game/commit/fa2ee95eba416a1b3f91b1cb74256d7e3ed4074b)
- 이전 M-6의 기준: 2b30c630b8687f814c899f58a58c7d2de9f08f01
- 설계: [인천섬항해록 뱃길 상세설계](인천섬항해록_뱃길_상세설계.md), 6-3 및 MF-9.

## 재통합 범위

기존 최신 main의 풀등·옛 뱃사람 뱃길과 물 밑·선미도·덕적군도 구현을 유지하고, 오래된 M0–M6 전체 패치를 다시 덮어쓰지 않았다. M-6에 필요한 변경만 최신 구조에 맞춰 재작성했다.

1. 이작에서 먹빛 뱃길 선택 → 덕적군도 먹도 시작 화면으로 뱃길 선택만 한 번 전달. 새로고침 시 선택 진행을 다시 이어받지 않는다.
2. 먹선 신규 저장, 화분 확정(유효한 생성/수정), 선실 열기가 실제로 성공했을 때 각각 진행을 기록한다. 근접, 실패, 중복, 이전 기록이나 초기화 전 비동기 응답은 완료로 보지 않는다.
3. 실제 기존 해도 표식으로 안내하며 선실 단계에는 해도 버튼을 표시하지 않는다.
4. 선실/공방 등 활동 중 띠를 숨긴다. 활동 세 개가 끝나도 탐사선을 안전 깊이에서 정지시키고 0.8초 연속 조건을 만족하기 전에는 맺음이 열리지 않는다. 그 뒤 사용자가 직접 맺음을 열며, 별도 가상 사진을 만들지 않는다.
5. 물때 카드 및 관측창 자동 배치, 큰 글씨 및 가로·세로 모바일 대응. 기존 나침반 배치 보존.
6. 항해록의 다녀온 뱃길 기록에 ink 추가(기존 데이터와 호환). 롤북 안내 추가.
7. M-6 선택적 공개: 기본 `VITE_SEAWAY_INK=0`, `/?preview=seaway-ink`에서 미리 보기. 덕적군도 통합판(`VITE_DJ_ARCHIPELAGO=1`) 및 실제 활동 초기화 완료가 필요하다. 실제 Vercel 설정은 변경하지 않았다.

## 검증

최신 GitHub main의 실제 전체 복제본을 별도 Node 22 시험 환경에서 사용했다. 최종 코드 변경 31개 파일의 정렬된 SHA-256 명세 해시가 작업본과 시험 환경에서 동일하다.

- 코드 파일 명세 SHA-256: `2ab746746d09f0a05cabb75148b496c8d5543036d7eaccca1966a4801efb36ce`
- `git apply --check`와 `git diff --check`: 통과.
- `npm run check`: 타입 검사 통과, 테스트 파일 220개 / 단위 테스트 2,719건 통과, 6건 건너뜀, 실패 0건, Vite 빌드 및 배포 파일 점검 통과.
- `VITE_DJ_ARCHIPELAGO=1 VITE_SEAWAY_INK=1 npm run build`와 배포 파일 점검: 통과.
- 데스크톱/폰 세로/폰 가로 Playwright Chromium:
  - 먹빛 뱃길·실항해·화면 시험 14건 통과(실항해 Q61 및 M-6 전체 순회는 데스크톱에서만 검증하여 4건 의도적으로 건너뜀).
  - 기존 풀등/나침반 뱃길 획득·안내·맺음 회귀 9건 통과(물 밑과의 병용 3건은 별도 플래그 검증).
  - 물 밑 보기와의 병용: 3개 화면에서 3건 통과.
  - 합계: 대상 화면 시험 26건 통과, 실패 0건(전체 실항해는 데스크톱 전용).
- 전체 942건 화면 시험은 실행하지 않았다. 실제 기기 성능/터치 및 극단적으로 작은 사용자 지정 화면은 미검증.
- 배포 파일 점검 경고: 181개 합계 14.74 MB(압축 약 8.19 MB). 목표 8 MB에 비해 초과. 시험 통로, 실제 날짜, 실제 좌표, 추적 코드 검사는 통과했다. 인증값이 없는 시험 환경이라 해당 값 대조는 건너뛰었다(.env.local 파일은 읽지 않음).

## 남은 단계

`AGENT_RULES.md`의 전체 화면 시험 통과 조건을 충족할 때까지 원격 커밋·푸시·main 반영 및 Vercel 운영 배포는 하지 않았다. 기본 공개 설정도 그대로 유지했다. 패치를 최신 main 기준으로 적용하기 전에 원격 HEAD가 바뀌었는지 확인한다.

```sh
git fetch origin
git checkout main
git pull --ff-only origin main
git apply --check Incheon_Seaway_M6_Reintegrated_20261225.patch
git apply Incheon_Seaway_M6_Reintegrated_20261225.patch
npm ci
npm run check
npm run e2e
```
