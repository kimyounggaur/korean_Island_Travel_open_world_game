/**
 * 정리된 시계열(data/tide/series.json) → 게임 물때 파일(src/data/tide.json)
 * 쓰는 법: npm run tide:fit   (또는 npm run tide:fit -- 다른/시계열.json src/data/tide.json)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { makeTideFile, type TideSeries } from '../src/tide/tide-file';

const [input = 'data/tide/series.json', output = 'src/data/tide.json'] = process.argv.slice(2);
const series = JSON.parse(readFileSync(input, 'utf8')) as TideSeries;
const days = (series.values.length * series.intervalMin) / 60 / 24;
if (days < 29) {
  console.error(`시계열이 ${days.toFixed(1)}일뿐입니다. M2와 N2를 가르려면 29일 이상이 필요합니다.`);
  process.exit(1);
}
const f = makeTideFile(series);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(f, null, 1) + '\n');
console.log(`물때 파일을 만들었습니다: ${output}`);
console.log(`  자료 ${f.fittedFrom.count}개(${f.fittedFrom.days}일), 맞춤 차이 제곱평균 ${(f.rms * 100).toFixed(1)} cm, 가장 큰 차이 ${(f.maxAbs * 100).toFixed(1)} cm`);
for (const c of f.model.terms) console.log(`  ${c.name.padEnd(4)} 진폭 ${c.amp.toFixed(3)} m  위상 ${c.phase.toFixed(1)}°`);
if (series.reference) {
  console.log('  TideBED 4성분과 진폭 비교(S2에는 K2가, K1에는 P1이 섞여 조금 클 수 있음):');
  for (const [name, ref] of Object.entries(series.reference)) {
    const got = f.model.terms.find((c) => c.name === name);
    if (got && ref) console.log(`   ${name}: 맞춤 ${got.amp.toFixed(3)} m / TideBED ${ref.amp.toFixed(3)} m`);
  }
}
console.log(f.rms <= 0.15 ? '  판정: 기준(15 cm) 안' : '  판정: 기준(15 cm)을 넘었습니다. 막혔을 때 H-4를 보세요.');
