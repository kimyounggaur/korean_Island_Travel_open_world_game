/**
 * 시험 전용: 작은 GeoTIFF(클래식 TIFF)를 메모리에서 만든다.
 * 읽기 코드(geotiff.ts)를 여러 조건으로 두드려 보고, 합성 지형으로 도구 전체를 돌려 볼 때만 쓴다.
 * 파이썬으로 따로 만든 고정 시험 파일은 scripts/lib/fixtures/ 에 있다. 이쪽은 조건을 마음대로 바꿔 보려는 용도다.
 * 시험 안에서는 위치 값을 한국과 상관없는 가상의 값으로만 쓴다(AGENT_RULES 10).
 */
import { deflateSync } from 'node:zlib';

export interface TestGeo {
  /** 0번째 칸 가운데의 위치 */
  x0: number;
  y0: number;
  dx: number;
  /** 북쪽이 위인 파일은 음수 */
  dy: number;
  pixelIsPoint: boolean;
  /** 투영 좌표계(평면 m)이면 true. 기본은 위도·경도(EPSG 4326) */
  projected?: boolean;
}

export interface TestTiffSpec {
  width: number;
  height: number;
  /** 칸 값. 길이 width × height, 줄 순서(위에서 아래, 왼쪽에서 오른쪽) */
  values: ArrayLike<number>;
  type?: 'f32' | 'i16';
  bigEndian?: boolean;
  /** 조각(tile) 한 변. 없으면 줄 묶음(strip)으로 만든다 */
  tile?: number;
  /** 줄 묶음의 줄 수(기본 16) */
  rows?: number;
  deflate?: boolean;
  /** 예측기: f32는 3(실수), i16은 2(가로 차이) */
  predictor?: boolean;
  geo?: TestGeo | null;
  /** 값 없음 표시(문자 그대로 파일에 적힌다. 예: '-9999') */
  nodata?: string | null;
  /** 이 번호의 조각은 파일에 쓰지 않는다(크기 0, 위치 0) */
  sparse?: number[];
  /** 시험용: 압축 번호를 일부러 바꾼다 */
  compressionTag?: number;
  /** 시험용: 칸당 밴드 수를 일부러 바꾼다 */
  samplesPerPixel?: number;
  /** 시험용: 파일 끝에서 이 바이트 수만큼 잘라 낸다(조각 자료가 맨 뒤에 있다) */
  chopTail?: number;
}

const SHORT = 3;
const LONG = 4;
const ASCII = 2;
const DOUBLE = 12;

interface Entry {
  tag: number;
  type: number;
  count: number;
  bytes: Uint8Array;
}

export function makeTestTiff(spec: TestTiffSpec): Uint8Array {
  const { width, height } = spec;
  const type = spec.type ?? 'f32';
  const le = !spec.bigEndian;
  const bps = type === 'f32' ? 4 : 2;
  const cw = spec.tile ?? width;
  const chh = spec.tile ?? Math.min(spec.rows ?? 16, height);
  const nx = spec.tile ? Math.ceil(width / cw) : 1;
  const ny = Math.ceil(height / chh);

  // 1. 조각 자료
  const chunks: (Uint8Array | null)[] = [];
  for (let cy = 0; cy < ny; cy++) {
    for (let cx = 0; cx < nx; cx++) {
      if (spec.sparse?.includes(cy * nx + cx)) {
        chunks.push(null);
        continue;
      }
      const rows = spec.tile ? chh : Math.min(chh, height - cy * chh);
      const raw = new Uint8Array(rows * cw * bps);
      const dv = new DataView(raw.buffer);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cw; c++) {
          const gx = cx * cw + c;
          const gy = cy * chh + r;
          const v = gx < width && gy < height ? spec.values[gy * width + gx] : 0;
          const off = (r * cw + c) * bps;
          if (type === 'f32') dv.setFloat32(off, v, le);
          else dv.setInt16(off, v, le);
        }
      }
      let body = raw;
      if (spec.predictor) {
        body = new Uint8Array(raw.length);
        const bv = new DataView(body.buffer);
        for (let r = 0; r < rows; r++) {
          if (type === 'f32') {
            // 줄마다: 칸별 바이트를 높은 쪽부터 층으로 쌓고, 줄 전체를 앞 바이트와의 차이로 바꾼다
            const planes = new Uint8Array(cw * 4);
            for (let c = 0; c < cw; c++) {
              for (let b = 0; b < 4; b++) planes[b * cw + c] = raw[(r * cw + c) * 4 + (le ? 3 - b : b)];
            }
            body[r * cw * 4] = planes[0];
            for (let k = 1; k < planes.length; k++) body[r * cw * 4 + k] = (planes[k] - planes[k - 1]) & 0xff;
          } else {
            let prev = 0;
            for (let c = 0; c < cw; c++) {
              const u = dv.getUint16((r * cw + c) * 2, le);
              bv.setUint16((r * cw + c) * 2, c === 0 ? u : (u - prev) & 0xffff, le);
              prev = u;
            }
          }
        }
      }
      chunks.push(spec.deflate ? new Uint8Array(deflateSync(body)) : body);
    }
  }

  // 2. 항목
  const enc = (t: number, vals: number[]): Uint8Array => {
    const size = t === SHORT ? 2 : t === LONG ? 4 : 8;
    const out = new Uint8Array(vals.length * size);
    const v = new DataView(out.buffer);
    vals.forEach((x, k) => {
      if (t === SHORT) v.setUint16(k * 2, x, le);
      else if (t === LONG) v.setUint32(k * 4, x, le);
      else v.setFloat64(k * 8, x, le);
    });
    return out;
  };
  const entries: Entry[] = [];
  const add = (tag: number, t: number, vals: number[]): void => {
    entries.push({ tag, type: t, count: vals.length, bytes: enc(t, vals) });
  };
  add(256, LONG, [width]);
  add(257, LONG, [height]);
  add(258, SHORT, [bps * 8]);
  add(259, SHORT, [spec.compressionTag ?? (spec.deflate ? 8 : 1)]);
  add(262, SHORT, [1]);
  add(277, SHORT, [spec.samplesPerPixel ?? 1]);
  add(284, SHORT, [1]);
  if (spec.predictor) add(317, SHORT, [type === 'f32' ? 3 : 2]);
  add(339, SHORT, [type === 'f32' ? 3 : 2]);
  if (spec.tile) {
    add(322, LONG, [cw]);
    add(323, LONG, [chh]);
  } else {
    add(278, LONG, [chh]);
  }
  if (spec.geo) {
    const g = spec.geo;
    const cornerX = g.pixelIsPoint ? g.x0 : g.x0 - 0.5 * g.dx;
    const cornerY = g.pixelIsPoint ? g.y0 : g.y0 - 0.5 * g.dy;
    add(33550, DOUBLE, [g.dx, -g.dy, 0]);
    add(33922, DOUBLE, [0, 0, 0, cornerX, cornerY, 0]);
    const keys = [
      [1024, 0, 1, g.projected ? 1 : 2],
      [1025, 0, 1, g.pixelIsPoint ? 2 : 1],
      g.projected ? [3072, 0, 1, 3857] : [2048, 0, 1, 4326],
    ];
    add(34735, SHORT, [1, 1, 0, keys.length, ...keys.flat()]);
  }
  if (spec.nodata != null) {
    const text = new TextEncoder().encode(spec.nodata + '\0');
    entries.push({ tag: 42113, type: ASCII, count: text.length, bytes: text });
  }
  // 위치 목록은 자리만 잡아 두고(크기는 위치 값과 상관없다), 배치가 정해진 뒤 채운다
  const offTag = spec.tile ? 324 : 273;
  const cntTag = spec.tile ? 325 : 279;
  const offEntry: Entry = { tag: offTag, type: LONG, count: chunks.length, bytes: new Uint8Array(chunks.length * 4) };
  const cntEntry: Entry = { tag: cntTag, type: LONG, count: chunks.length, bytes: new Uint8Array(chunks.length * 4) };
  entries.push(offEntry, cntEntry);
  entries.sort((a, b) => a.tag - b.tag);

  // 3. 배치: 머리 8바이트, 쪽(IFD), 줄 바깥 값, 마지막에 조각 자료(파일 끝을 자르면 조각만 상한다)
  const ifdAt = 8;
  const ifdSize = 2 + entries.length * 12 + 4;
  let cursor = ifdAt + ifdSize;
  const outOfLine = new Map<Entry, number>();
  for (const e of entries) {
    if (e.bytes.length > 4) {
      outOfLine.set(e, cursor);
      cursor += e.bytes.length + (e.bytes.length % 2);
    }
  }
  const dataStart = cursor;
  const offsets: number[] = [];
  const counts: number[] = [];
  for (const c of chunks) {
    if (c === null) {
      offsets.push(0);
      counts.push(0);
    } else {
      offsets.push(cursor);
      counts.push(c.length);
      cursor += c.length;
    }
  }
  offEntry.bytes = enc(LONG, offsets);
  cntEntry.bytes = enc(LONG, counts);

  // 4. 쓰기
  const total = cursor;
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  out[0] = out[1] = le ? 0x49 : 0x4d;
  v.setUint16(2, 42, le);
  v.setUint32(4, ifdAt, le);
  v.setUint16(ifdAt, entries.length, le);
  entries.forEach((e, k) => {
    const at = ifdAt + 2 + k * 12;
    v.setUint16(at, e.tag, le);
    v.setUint16(at + 2, e.type, le);
    v.setUint32(at + 4, e.count, le);
    const where = outOfLine.get(e);
    if (where === undefined) out.set(e.bytes, at + 8);
    else {
      v.setUint32(at + 8, where, le);
      out.set(e.bytes, where);
    }
  });
  let p = dataStart;
  for (const c of chunks) {
    if (c === null) continue;
    out.set(c, p);
    p += c.length;
  }
  return spec.chopTail ? out.slice(0, Math.max(0, total - spec.chopTail)) : out;
}
