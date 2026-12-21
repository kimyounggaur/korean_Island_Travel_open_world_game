# 롤북 설명 삽화 제작 기록

- 작업일: 2026-12-18 (KST).
- 제작 방식: ChatGPT 내장 이미지 생성 도구로 오리지널 3분할 스토리보드 8장 및 사리·조금 보완 삽화 1장을 생성. 생성 시트 원본은 배포하지 않으며, 롤북에서 쓰는 최종 24장만 `public/rollbook/`에 수록.
- 최종 파일의 전체 크기: **1,695,170 bytes** (약 1.62 MiB).
- 1536×1024 시트의 각 열을 가로 3등분하고 이웃 패널 경계의 흰 선을 제외하기 위해 내부 분할선에서 2px씩 여백을 잘라낸 다음, 420×840 이내로 LANCZOS 축소하고 WebP (quality 74, method 6)로 인코딩했다. 시트 02의 오른쪽 열은 사용하지 않으며, 1024×1536 보완 삽화 전체를 560×840으로 축소해 대체했다.
- 게임 세계관을 위한 가상 설명 삽화다. 지도, 수심, 물때, 조차 표시, 실제 조작 UI와 섬 모습은 모두 개념 예시이며 실제 장소·항행용 지도·정확한 관측값·항행 경로·관광 사진으로 사용하지 않는다. 실제 바다에서는 현지 물때표와 통제/안내를 따라야 한다.
- 사리·조금 비교 그림은 동일한 구조물의 물때 범위 차이를 설명하는 모식 삽화이며, 눈금 없는 막대의 실제 조차값과 비율을 의미하지 않는다. 기존 달 그림은 달 위상과 물때를 직접 연결하는 오해를 줄이기 위해 폐기, 달·시간 표기가 없는 비교 이미지로 교체했다.
- 원본 시트의 작업 식별자는 재생성 프롬프트와 매핑을 추적하기 위한 기록이며, 원본 PNG 및 중간 파일은 저장소에 포함하지 않는다.

## 시트 및 패널 매핑

| 시트 · 주제 | 왼쪽 | 중앙 | 오른쪽 | 생성 작업 식별자 |
|---|---|---|---|---|
| 01 · 출항 | `launch.webp` | `controls.webp` | `viewpoint.webp` | `5c76e8aa-bf98-49cc-9831-8026033a81fc` |
| 02 · 물때 | `tide-cycle.webp` | `tide-clock.webp` | `spring-neap.webp` (보완 그림으로 대체) | `3eb751c3-a2af-4437-8948-45983ea9e758` |
| 03 · 이동/승하선 | `shallow-water.webp` | `disembark.webp` | `return-boat.webp` | `c7ab863a-f1be-4f24-93f0-23c5e873e3f2` |
| 04 · 해도 | `local-map.webp` | `incheon-map.webp` | `access-grades.webp` | `9fade06b-80ee-4dea-9735-a1f5b338e619` |
| 05 · 탐험 | `puldeung.webp` | `island-observatory.webp` | `mokseom-road.webp` | `74967756-a702-4fe3-ba58-c85665ee214b` |
| 06 · 사진 | `free-photo.webp` | `observation.webp` | `ghost-pair.webp` | `afa5b7fa-e088-41cb-9813-817b9dcd17d4` |
| 07 · 항해록 | `discovery-stamps.webp` | `tide-quiz.webp` | `album.webp` | `923162b4-82f5-4110-8d43-2406cb55f01c` |
| 08 · 안전/설정 | `rising-warning.webp` | `missed-return.webp` | `settings.webp` | `2e028daa-b579-48b7-a9cf-95c5db52321b` |
| 보완 · 사리/조금 | \- | 전체 이미지 | `spring-neap.webp` | `02526d9e-f633-47dc-b34b-bed07b56e12a` |

## 실제 사용한 생성 프롬프트

공통 스타일·형식 문구를 각 시트의 세 패널 지시문 앞에 그대로 붙여 총 8개 프롬프트로 생성했다.

### 공통 프롬프트

```text
Use case: illustration-story. Asset type: original editorial educational illustration storyboard for Incheon Island Voyage, a Korean coastal 3D game. Produce a very clean contact sheet with EXACTLY three equal-width vertical panel regions, left to right, divided at exactly 1/3 and 2/3 canvas width. Wide landscape overall 3:2 or 2:1. Each panel is its OWN single complete scene with clear subject, full bleed, no shared horizon across panel borders, no frames or padding or letters. Each scene must fit comfortably in its panel and be crop-ready. Sharp distinct composition, medium view with no subject clipped artificially at column cuts. Art style: finely crafted hand-painted semi-realistic coastal video game field-guide illustrations, realistic coastline and water, soft atmospheric light, tactile painterly watercolor-gouache texture, muted teal, ocean blue, fine warm ivory and burnt orange accents, high visual quality. Korean West Sea environment, rocky low pine islands and broad exposed tidal sand. Consistent game boat ivory hull and deep teal cabin, bright tiny orange flag. Consistent explorer in orange life jacket, muted outdoor clothes, brimmed hat. All fictional conceptual instructional scenes, not actual photography or navigation directions. Absolutely no lettering, symbols made of letters, numerals, watermarks, logos, even on journal/map/keyboard buttons. No human faces in extreme close-up. Distinct panel boundaries, keep all key objects within their panel.
```

### 01 · 출항

```text
Left panel: small ivory-and-white coastal motor boat with blue-green cabin and orange triangular flag cruising across a calm blue-green sea toward low pine-covered islands, from a slightly raised stern camera.
Middle panel: close view of player's hands on compact dark keyboard beside a phone with simple circular virtual joystick (blank unlabeled buttons), coastal boat adventure scene visible through the device; tactile physical controls, no readable text.
Right panel: same small cabin boat seen at near stern and oblique higher aerial viewpoint, two complementary viewpoints clearly shown within the panel like two contrasting photos without borders.
```

### 02 · 물때

```text
Left panel: two clearly contrasted views of the same sandbar and low rocky pine island: left portion pale sand exposed in low water, right portion submerged by higher blue-green water, readable before-and-after scene.
Middle panel: coastal tide observation equipment on a wooden dock, analog nautical clock without numbers, clean simple curved wave motif on a parchment sheet beside it (decorative only, not an accurate data diagram) and small sandbar in distance.
Right panel: two contrasting coastal water heights at the same rocky shore with weathered wooden pile, upper damp waterline and lower exposed wet sand; small symbolic moon accents in sky, no astronomy chart.
```

### 03 · 이동/승하선

```text
Left panel: ivory and teal cabin boat slowing safely in deeper sea just before a broad shallow ochre shoal, overhead shore perspective visually distinguishes deep water and shallow water.
Middle panel: cabin boat resting next to a gently exposed broad sandbar in calm low water, traveler wearing an orange life vest and brimmed hat steps down toward firm wet sandy shore; safe game-like scene.
Right panel: orange-life-jacket traveler walking back along the damp sand toward the waiting boat with orange flag, gentle rising tide in the distance, warm light, no dangerous situation.
```

### 04 · 해도

```text
Left panel: a beautifully painted fictional schematic nautical chart on a wooden table; curving coast, tiny island, sandy shoal and tiny boat symbol, NO coordinates, names, numbers, navigation lines or text.
Middle panel: stylized fictional archipelago overview on a rolled maritime map, many abstracted green rocky islands scattered in blue water, compass rose as abstract shape, no literal geography, no markings or text.
Right panel: coastal island accessibility contrast: accessible wooden pier where little boat can dock versus far distant steep rocky island with no pier, two separate visible scenarios in the same framed scene, no signs or written words.
```

### 05 · 탐험

```text
Left panel: wide low exposed pale-gold sandy tidal flat (puldeung) seemingly like a sand island emerging from shallow teal sea, tiny traveler in orange life vest observing its vastness from shore, cinematic coastal scale.
Middle panel: coastal pine tree beside a small wooden viewing deck, looking out onto calm glittering West Sea islands and beaches, traveler in orange vest with camera looking from the viewpoint.
Right panel: a low pine-crowned miniature rocky island connected to its adjacent shore by a narrow pale natural tidal path across blue-green shallow water, beautiful slightly aerial view, visual not literal geography.
```

### 06 · 사진

```text
Left panel: orange-vested traveler with brimmed hat holding a compact camera up to photograph beautiful coastal island and wide tidal sea, over-the-shoulder view.
Middle panel: a bright orange floating observation buoy near a shoal, traveler with camera composing a fixed-point photo from a consistent viewpoint at shore, contrasting focal points clearly visible.
Right panel: two small overlapping instant photos of exactly the same pine island and sandbar framing, one exposed low-tide sand and one higher seawater, shared horizon and object alignment, slight ghost overlay suggested artistically, zero readable text.
```

### 07 · 항해록

```text
Left panel: open attractive travel journal with rich illustrated circular ink stamps of cabin boat, pine island and seashell-shaped wave, hands using stamp but no words, watercolor paper and dark ocean tabletop.
Middle panel: open travel journal displaying two comparison photographs of the same sandbar at different water heights and a small plain magnifying glass, no question text or lettering.
Right panel: open notebook photo album with several charming mounted photographs of pine-covered rocky islands, teal seas, cabin boat and sunrise, neat archival scrapbook composition, no text.
```

### 08 · 안전/설정

```text
Left panel: traveler in orange life vest walking calmly back toward teal cabin boat before rising water reaches a coastal sandbar, distant gentle tide and orange flag, visible safe retreat, educational game scene.
Middle panel: peaceful safe restart scene: ivory boat with teal cabin and orange flag floating comfortably in deep calm blue-green sea after returning from tidal shore, traveler visible seated safely on boat, bright reassuring sunrise reflection.
Right panel: beautiful flat-lay coastal travel essentials: brimmed hat, orange life jacket, compact camera, folded unlabeled chart, a small gear-shaped icon on a blank round card, driftwood tabletop, no text.
```

### 보완 · 사리와 조금의 조차 범위 비교 (시트 02 오른쪽 대체)

```text
Use case: scientific-educational illustration. Asset type: original creative Korean West Sea game field-guide illustration of conceptual large versus small tidal range. Create ONE tall narrow portrait image with two stacked distinct vignettes, each vignette showing the exact same background of a calm rocky Korean west coast island with pine trees, same view and sunlit sky, identical weathered vertical pier piling as anchor in the foreground. Top vignette: depict LARGE water level change with upper high-water mark and low exposed-water line very far apart on the old timber pier pile; pale broad wet rocky beach exposed. Bottom vignette: SMALLER water level change with upper high-water mark and low-water line only close together near middle of exact same pier piling, deeper shallow turquoise waters. Make the vertical interval intuitive using a simple thin amber bracket with two short horizontal ends beside each wooden piling, top bracket visibly three times taller than bottom bracket. The marks are just conceptual, NOT a calibrated diagram. Both illustrations perfectly same angle, background and scale. No moon, no astronomy or sky cues, daytime blue sky, no sun disk, no text, no numbers, no letters, no logo, no people. Style: consistent highly detailed painterly hand-crafted semi-realistic watercolor gouache coastal game field guide, textured natural rock tide lines and pine foliage, warm gold wet shore, ocean teal. Make top and bottom compositions each fit, divided by a subtle thin straight horizontal ivory border. Clear readable instructional concept. Tall portrait overall, 1:2 or 2:3.
```


## 문갑도 선상 체험판 그림

문갑도 정원 설계서 MG-14의 네 설명을 위해 추가한 원본 창작 개념 삽화다. 실제 문갑도 시설·지형, 실측 해도, 게임 현장 촬영물이 아니다. 기존 30장과 별도로 보관하고, 문갑도 기능을 명시적으로 켠 선상 시험판에는 첫 세 장만 표시한다. 마지막 귀환 그림은 검증된 육상 경로가 있을 때만 노출하도록 분리했다.

- `mungap/mungap-first-pot.svg` — 첫 화분, 선상에서 심기와 물 주기
- `mungap/mungap-share-bud.svg` — 화분 보존과 모종을 보낼 두 자리
- `mungap/mungap-return.svg` — 갈림길의 흰 꽃과 옹기, 바다 벤치의 새 의자와 흰 꽃
- `mungap/mungap-back-to-boat.svg` — 정원에서 같은 선석으로 돌아가는 개념

`node tools/art/mungap-rollbook.mjs` (Inkscape·ImageMagick 필요)로 편집용 SVG와 512×1024 WebP를 재생성한다. 글자와 실제 조작 안내는 롤북 본문에 두었으며 삽화 안에는 문자를 굽지 않았다.
