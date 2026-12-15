/**
 * 시작 물때 점검(10단계): 놀이를 시작하고 풀등이 드러나기까지 실제 몇 분인가를 알려 준다.
 * 목표는 3분 안팎(구상 발전안 6-2). 물때 파일(src/data/tide.json)을 새로 맞춘 뒤 한 번 돌려 보세요.
 * 어긋나면 안내하는 값을 src/main.ts의 START_SHIFT_H에 넣습니다. 네트워크를 쓰지 않습니다.
 *   npm run tide:start
 */
import { existsSync, readFileSync } from 'node:fs';
import { PROTOTYPE_MODEL, type TideModel } from '../src/tide';
import { emergeMinutes, emergeOnTarget, suggestShift } from '../src/tide/start';
import type { TideFile } from '../src/tide/tide-file';

const COMP = 60;
const CREST_DEFAULT = -2;

function crestFromOutline(): number {
  const p = 'assets/terrain/ijak.outline.json';
  if (!existsSync(p)) return CREST_DEFAULT;
  try {
    const o = JSON.parse(readFileSync(p, 'utf8')) as { sandbars?: { name: string; crest: number }[] };
    return o.sandbars?.find((s) => s.name === '풀등')?.crest ?? CREST_DEFAULT;
  } catch {
    return CREST_DEFAULT;
  }
}

let model: TideModel = PROTOTYPE_MODEL;
let start = 1.13;
let src = '0단계 시안의 2성분 모형(물때 파일 없음)';
const tp = 'src/data/tide.json';
if (existsSync(tp)) {
  const f = JSON.parse(readFileSync(tp, 'utf8')) as TideFile;
  model = f.model;
  start = f.start;
  src = '물때 파일 src/data/tide.json';
}
const crest = crestFromOutline();
const min = emergeMinutes(model, start, crest, COMP);
console.log(`자료: ${src}`);
console.log(`시작 ${start.toFixed(2)} 시간, 풀등 꼭대기 ${crest} m, 시간 압축 ${COMP}배`);
if (min === null) {
  console.log('풀등이 드러나는 때를 찾지 못했습니다(꼭대기 높이와 물때 자료를 확인하세요).');
  process.exit(1);
}
console.log(`풀등이 드러나기까지: 실제 ${min.toFixed(1)}분`);
if (emergeOnTarget(min)) {
  console.log('목표(3분 안팎)에 맞습니다. 시작 이동값(START_SHIFT_H)은 0으로 두세요.');
} else {
  const s = suggestShift(model, start, crest, COMP);
  const m2 = emergeMinutes(model, start + s, crest, COMP);
  console.log(`목표(3분 안팎)에서 벗어납니다. src/main.ts의 START_SHIFT_H를 ${s.toFixed(2)}로 하면 실제 ${m2?.toFixed(1)}분이 됩니다.`);
}
