/** TideBED 응답을 다루는 순수 함수들(시험 가능). 항목 이름은 실제 응답을 보고 정한다. */

export function buildTideBedUrl(
  base: string,
  p: { key: string; lat: string; lon: string; date: string; min: number; page: number; rows: number },
): string {
  const u = new URL(base);
  u.searchParams.set('serviceKey', p.key);
  u.searchParams.set('lat', p.lat);
  u.searchParams.set('lot', p.lon);
  u.searchParams.set('reqDate', p.date);
  u.searchParams.set('min', String(p.min));
  u.searchParams.set('pageNo', String(p.page));
  u.searchParams.set('numOfRows', String(p.rows));
  u.searchParams.set('type', 'json');
  return u.toString();
}

/** 공공데이터포털 응답에서 항목 배열을 찾는다(response.body.items.item 모양이 흔하다). */
export function findItems(json: unknown): Record<string, unknown>[] {
  const seen = new Set<unknown>();
  const walk = (v: unknown): Record<string, unknown>[] | null => {
    if (!v || typeof v !== 'object' || seen.has(v)) return null;
    seen.add(v);
    if (Array.isArray(v)) return v.length && v[0] !== null && typeof v[0] === 'object' ? (v as Record<string, unknown>[]) : null;
    const o = v as Record<string, unknown>;
    if (o.item && typeof o.item === 'object' && !Array.isArray(o.item)) return [o.item as Record<string, unknown>];
    for (const k of Object.keys(o)) {
      const r = walk(o[k]);
      if (r) return r;
    }
    return null;
  };
  return walk(json) ?? [];
}

/** 시각 글자 → 한국 시각 ISO('2027-04-01 06:10', '202704010610' 등을 받는다) */
export function toKstISO(s: string): string {
  const d = s.replace(/[^0-9]/g, '');
  if (d.length < 12) throw new Error(`시각을 읽지 못했습니다: ${s}`);
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${d.slice(8, 10)}:${d.slice(10, 12)}:00+09:00`;
}

/**
 * 항목들 → 평균해면 기준 높이(m)의 고른 간격 시계열.
 * 같은 시각이 겹치면 하나만 쓰고, 빠진 칸이 있으면 멈춘다(조용히 메우지 않는다).
 */
export function normalizeTideItems(
  items: Record<string, unknown>[],
  f: { time: string; level: string; msl: string },
  intervalMin: number,
): { startISO: string; values: number[] } {
  if (!Number.isFinite(intervalMin) || intervalMin <= 0) throw new Error(`간격(intervalMin)은 0보다 큰 숫자여야 합니다: ${intervalMin}`);
  if (items.length === 0) throw new Error('정리할 조위 항목이 비어 있습니다');
  const byTime = new Map<number, number>();
  for (const it of items) {
    const iso = toKstISO(String(it[f.time] ?? ''));
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) throw new Error(`유효하지 않은 시각입니다: ${iso}`);
    const rawLevel = it[f.level];
    const rawMsl = it[f.msl];
    if (
      rawLevel === null ||
      rawLevel === undefined ||
      String(rawLevel).trim() === '' ||
      rawMsl === null ||
      rawMsl === undefined ||
      String(rawMsl).trim() === ''
    ) {
      throw new Error(`숫자가 아닌 값(${iso}, ${f.level}/${f.msl})`);
    }
    const cm = Number(rawLevel);
    const msl = Number(rawMsl);
    if (!Number.isFinite(cm) || !Number.isFinite(msl)) throw new Error(`숫자가 아닌 값(${iso}, ${f.level}/${f.msl})`);
    byTime.set(ms, (cm - msl) / 100);
  }
  const times = [...byTime.keys()].sort((a, b) => a - b);
  const step = intervalMin * 60e3;
  const values: number[] = [];
  for (let t = times[0]; t <= times[times.length - 1]; t += step) {
    const v = byTime.get(t);
    if (v === undefined) throw new Error(`빠진 시각이 있습니다: ${new Date(t + 9 * 3600e3).toISOString().slice(0, 16)} (KST)`);
    values.push(v);
  }
  return { startISO: new Date(times[0] + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00', values };
}

export interface TideFields {
  time: string;
  level: string;
  msl: string;
}

/**
 * 응답 항목 이름을 정한다. 순서: 명령줄(--time-field= 등) → 환경 변수(TIDE_TIME_FIELD 등) → data/tide/fields.json.
 * 항목 이름은 비밀값이 아니므로 fields.json에 적어 저장소에 올린다.
 */
export function resolveFields(
  argv: string[],
  env: Record<string, string | undefined>,
  file?: Partial<TideFields>,
): TideFields | null {
  const arg = (n: string) => argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=');
  const pick = (n: 'time' | 'level' | 'msl') =>
    arg(`${n}-field`) || env[`TIDE_${n.toUpperCase()}_FIELD`] || file?.[n] || '';
  const f = { time: pick('time'), level: pick('level'), msl: pick('msl') };
  return f.time && f.level && f.msl ? f : null;
}
