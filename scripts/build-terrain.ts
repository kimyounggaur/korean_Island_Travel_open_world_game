/**
 * 윤곽 파일 → 게임용 높이 지형.
 * 쓰는 법:
 *   npm run terrain:build                                   (연습 바다)
 *   npm run terrain:build -- assets/terrain/ijak.outline.json public/terrain/ijak
 *   선택: --n=512(한 변 꼭짓점 수) --scale=0.25(가로세로 축척)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { validateOutline, type Outline } from '../src/world/outline';
import { buildGrid } from '../src/world/terrain-gen';
import { HEIGHT_RANGE, Heightfield, decodeU16, encodeU16, type HeightfieldMeta } from '../src/world/heightfield';
import { checkHarborOnTerrain } from '../src/world/harbor';
import { toGamePlaces, validatePlaces, type Places } from '../src/world/places';
import { PROTOTYPE_MODEL } from '../src/tide/model';

const args = process.argv.slice(2);
const flag = (name: string, def: number) => {
  const a = args.find((s) => s.startsWith(`--${name}=`));
  return a ? Number(a.split('=')[1]) : def;
};
const [input = 'assets/terrain/practice-sea.outline.json', outPrefix = 'public/terrain/practice-sea'] = args.filter((a) => !a.startsWith('--'));
const n = flag('n', 512);
const scale = flag('scale', 0.25);
/** 가장 높은 물(m). 물때 모형이 낼 수 있는 가장 큰 높이(지금 4.03). 방파제·대합실 검사가 쓴다 */
const highWater = flag('high-water', PROTOTYPE_MODEL.z0 + PROTOTYPE_MODEL.terms.reduce((sum, c) => sum + Math.abs(c.amp), 0));

const outline = JSON.parse(readFileSync(input, 'utf8')) as Outline;
const errors = validateOutline(outline);
if (errors.length) {
  console.error('윤곽 파일에 문제가 있습니다:');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
if (!(n >= 64 && n <= 2048)) {
  console.error('--n은 64~2048이어야 합니다');
  process.exit(1);
}

// 장소 파일(<윤곽 이름>.places.json)이 윤곽 옆에 있으면 검사해서 게임이 읽는 자리(public)로 함께 옮긴다.
const placesIn = input.replace(/\.outline\.json$/, '') + '.places.json';
let placesText: string | null = null;
let places: Places | null = null;
if (existsSync(placesIn)) {
  placesText = readFileSync(placesIn, 'utf8');
  places = JSON.parse(placesText) as Places;
  const pe = validatePlaces(places, { size: outline.size });
  if (pe.length) {
    console.error(`장소 파일 ${placesIn}에 문제가 있습니다:`);
    for (const e of pe) console.error(' - ' + e);
    process.exit(1);
  }
}

const t0 = performance.now();
const grid = buildGrid(outline, n, scale);
let mn = Infinity;
let mx = -Infinity;
for (const v of grid) {
  mn = Math.min(mn, v);
  mx = Math.max(mx, v);
}
const u16 = encodeU16(grid, HEIGHT_RANGE.hmin, HEIGHT_RANGE.hmax);
const meta: HeightfieldMeta = {
  format: 'iiv-heightfield',
  version: 1,
  name: outline.name,
  n,
  size: outline.size * scale,
  realSize: outline.size,
  scale,
  hmin: HEIGHT_RANGE.hmin,
  hmax: HEIGHT_RANGE.hmax,
  source: input,
  sandbars: outline.sandbars.map((b) => ({ id: b.id, name: b.name, crest: b.crest, x: b.cx * scale, z: b.cz * scale })),
};
// 방파제·대합실이 방금 만든 지형과 맞는지 본다(게임이 읽는 u16 값 그대로). 오류가 있으면 아무 파일도 쓰지 않고 멈춘다.
if (places && (places.breakwaters?.length || places.shelters?.length)) {
  const hf = new Heightfield(meta, decodeU16(u16, meta.hmin, meta.hmax));
  const check = checkHarborOnTerrain(toGamePlaces(places, scale), (x, z) => hf.heightAt(x, z), { highWater });
  for (const w of check.warnings) console.warn(' ! 경고: ' + w);
  if (check.errors.length) {
    console.error(`방파제·대합실이 지형과 맞지 않아 아무 파일도 만들지 않았습니다(${placesIn}):`);
    for (const er of check.errors) console.error(' - ' + er);
    process.exit(1);
  }
}
mkdirSync(dirname(outPrefix), { recursive: true });
writeFileSync(`${outPrefix}.u16`, Buffer.from(u16.buffer, u16.byteOffset, u16.byteLength));
writeFileSync(`${outPrefix}.json`, JSON.stringify(meta, null, 1) + '\n');
if (placesText !== null) writeFileSync(`${outPrefix}.places.json`, placesText);
const ms = Math.round(performance.now() - t0);
console.log(`높이 지형을 만들었습니다: ${outPrefix}.u16 / .json`);
console.log(`  꼭짓점 ${n}×${n}, 게임 한 변 ${meta.size} m(실제 ${outline.size} m × ${scale}), 칸 간격 ${(meta.size / (n - 1)).toFixed(2)} m`);
console.log(placesText !== null ? `  장소 파일도 옮겼습니다: ${outPrefix}.places.json` : '  (장소 파일 없음: 선착장·이름표 없이 열립니다)');
console.log(`  높이 ${mn.toFixed(2)} ~ ${mx.toFixed(2)} m, 파일 ${(u16.byteLength / 1024).toFixed(0)} KB, ${ms} ms`);
