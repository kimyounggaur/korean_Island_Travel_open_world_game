# 승봉도 3D 참조 에셋 v1.1

게임에서 사용 중인 절차형 모델과 같은 메시를 독립 GLB 형식으로 내보낸 14종, 그리고 각 모델을 정사영 카메라로 렌더링한 512×512 투명 PNG 14장입니다. 실제 지형에서 승인된 항구 배치를 읽되 GLB의 원점은 각 모델의 로컬 배치 원점으로 옮겼습니다(1단위=1m, 위=+Y). 원래 지형과 절대 위치는 GLB에 포함하지 않습니다.

| 묶음 | 모델 |
| --- | --- |
| 항구 건물 및 활동 | canopy, stage, workshop |
| 쉼과 표시 | bench, forestBench, rockingChair, swing, returnSign, waitingSign |
| 주민 및 동물 | baram, haesol, yeoul, morae, gureum |

- `manifest.json`: 모델별 참고 삼각형 수, 로컬 크기, 제작 상태.
- `sb_*.glb`: 독립 편집·검토용 메시. `sb_*.png`: 해당 메시에서 직접 렌더링한 3/4 뷰.
- 실제 게임은 동일한 절차형 메시와 기존 런타임 동작을 사용합니다. 이 파일을 추가로 받아 두 번 렌더링하거나 충돌 기준을 바꾸지 않습니다.
- 최종 리깅 GLB, 모든 개별 SB01~SB72 납품, PBR 재질 지도, 독립 애니메이션 클립 및 실측 건물 복원은 별도 제작 단계입니다. 공방은 안전 검사를 통과한 2×2.5m 축소형입니다.

재생성(저장소 루트):

```sh
node --import tsx tools/art/export-seungbong-models.ts
npm run dev
# 별도 터미널(필요시 PW_CHROME_PATH 지정)
node tools/art/render-seungbong-previews.mjs http://127.0.0.1:5173
```

브라우저 로딩 검사: 14개 GLB를 GLTFLoader로 불러와 PNG를 렌더링했고, 14개 형식·크기·알파 채널 및 화면 내 배치를 검사했습니다.
