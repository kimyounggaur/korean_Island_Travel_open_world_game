/**
 * GeoTIFF 읽기(설계 05의 4장, 개발 계획 07의 R-2). 새 패키지 없이 Node 기본 기능(zlib)만 쓴다.
 *
 * 읽는 것
 *  - 클래식 TIFF와 BigTIFF, 리틀·빅 엔디언
 *  - 조각(tile)으로 나뉜 파일과 줄 묶음(strip)으로 나뉜 파일
 *  - 압축 없음과 Deflate(8, 32946), 예측기 1(없음)·2(가로 차이)·3(실수)
 *  - 8·16·32비트 정수와 32·64비트 실수, 밴드 하나
 *  - 위치 맞춤: ModelPixelScale + ModelTiepoint, 또는 (돌아가지 않은) ModelTransformation
 * 안 읽는 것: LZW·JPEG 같은 다른 압축, 밴드가 여럿인 파일, 돌아간 좌표, 맨 앞 쪽 말고 개요(overview) 쪽.
 * 첫 쪽(IFD)이 원본 해상도다. 개요를 뒤에 붙인 COG(예: Copernicus DEM)도 첫 쪽만 읽는다.
 *
 * 이 파일은 값을 어디에도 적어 두지 않는다. 파일 안의 위도·경도는 읽은 쪽의 메모리에만 있다(AGENT_RULES 10).
 */
import { inflateSync } from 'node:zlib';

export class GeoTiffError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeoTiffError';
  }
}

/** 칸 번호 → 실제 위치(위도·경도 도, 또는 평면 m) */
export interface GeoRef {
  model: 'geographic' | 'projected' | 'unknown';
  /** 좌표계 번호(EPSG). 파일에 없으면 null */
  epsg: number | null;
  /** 한 칸이 점(표본)이면 true, 네모(면)이면 false */
  pixelIsPoint: boolean;
  /** 0번째 칸의 가운데가 놓인 곳. x는 경도(또는 동쪽 m), y는 위도(또는 북쪽 m) */
  x0: number;
  y0: number;
  /** 칸 간격. 동쪽으로 갈수록 x가 커지고(dx > 0), 북쪽이 위인 파일은 아래로 갈수록 y가 작아진다(dy < 0) */
  dx: number;
  dy: number;
}

export interface GeoTiffInfo {
  width: number;
  height: number;
  bitsPerSample: 8 | 16 | 32 | 64;
  /** 1 부호 없는 정수, 2 부호 있는 정수, 3 실수 */
  sampleFormat: 1 | 2 | 3;
  compression: number;
  predictor: number;
  layout: 'tile' | 'strip';
  chunkWidth: number;
  chunkHeight: number;
  chunkCount: number;
  littleEndian: boolean;
  bigTiff: boolean;
  /** 파일 안의 쪽 수(원본 + 개요) */
  pages: number;
  /** 값이 없는 칸의 표시(GDAL_NODATA). 없으면 null */
  nodata: number | null;
  geo: GeoRef | null;
}

export interface GeoTiff {
  readonly info: GeoTiffInfo;
  /** 칸 (x0, y0)에서 가로 w칸, 세로 h칸을 읽는다. 파일 밖과 값 없음(nodata)은 NaN이다. */
  readWindow(x0: number, y0: number, w: number, h: number): Float32Array;
}

/** TIFF 항목 값의 자료형별 바이트 수 */
const TYPE_BYTES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4, 16: 8, 17: 8, 18: 8 };

const TAG = {
  width: 256,
  height: 257,
  bits: 258,
  compression: 259,
  stripOffsets: 273,
  samples: 277,
  rowsPerStrip: 278,
  stripCounts: 279,
  predictor: 317,
  tileWidth: 322,
  tileHeight: 323,
  tileOffsets: 324,
  tileCounts: 325,
  sampleFormat: 339,
  pixelScale: 33550,
  tiepoint: 33922,
  transformation: 34264,
  geoKeys: 34735,
  geoDoubles: 34736,
  geoAscii: 34737,
  nodata: 42113,
} as const;

interface Entry {
  type: number;
  count: number;
  /** 값이 놓인 파일 안의 위치 */
  at: number;
}

class Cursor {
  private readonly view: DataView;
  constructor(
    readonly data: Uint8Array,
    readonly le: boolean,
    readonly big: boolean,
  ) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }
  private need(at: number, len: number): void {
    if (!Number.isSafeInteger(at) || at < 0 || at + len > this.data.length) {
      throw new GeoTiffError('TIFF 파일이 중간에 끊겼거나 위치 값이 잘못되었습니다');
    }
  }
  u8(at: number): number {
    this.need(at, 1);
    return this.data[at];
  }
  u16(at: number): number {
    this.need(at, 2);
    return this.view.getUint16(at, this.le);
  }
  i16(at: number): number {
    this.need(at, 2);
    return this.view.getInt16(at, this.le);
  }
  u32(at: number): number {
    this.need(at, 4);
    return this.view.getUint32(at, this.le);
  }
  i32(at: number): number {
    this.need(at, 4);
    return this.view.getInt32(at, this.le);
  }
  u64(at: number): number {
    this.need(at, 8);
    const v = this.view.getBigUint64(at, this.le);
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new GeoTiffError('TIFF 파일의 위치 값이 너무 큽니다');
    return Number(v);
  }
  i64(at: number): number {
    this.need(at, 8);
    const v = this.view.getBigInt64(at, this.le);
    if (v > BigInt(Number.MAX_SAFE_INTEGER) || v < -BigInt(Number.MAX_SAFE_INTEGER)) throw new GeoTiffError('TIFF 파일의 값이 너무 큽니다');
    return Number(v);
  }
  f32(at: number): number {
    this.need(at, 4);
    return this.view.getFloat32(at, this.le);
  }
  f64(at: number): number {
    this.need(at, 8);
    return this.view.getFloat64(at, this.le);
  }
  /** 위치 값(클래식은 4바이트, BigTIFF는 8바이트) */
  ptr(at: number): number {
    return this.big ? this.u64(at) : this.u32(at);
  }
}

function readIfd(c: Cursor, at: number): { entries: Map<number, Entry>; next: number } {
  const count = c.big ? c.u64(at) : c.u16(at);
  const head = c.big ? 8 : 2;
  const size = c.big ? 20 : 12;
  const inline = c.big ? 8 : 4;
  if (count > 4096) throw new GeoTiffError('TIFF 항목이 너무 많습니다(파일이 망가졌을 수 있습니다)');
  const entries = new Map<number, Entry>();
  for (let k = 0; k < count; k++) {
    const e = at + head + k * size;
    const tag = c.u16(e);
    const type = c.u16(e + 2);
    const n = c.big ? c.u64(e + 4) : c.u32(e + 4);
    const field = e + (c.big ? 12 : 8);
    const bytes = (TYPE_BYTES[type] ?? 0) * n;
    entries.set(tag, { type, count: n, at: bytes <= inline ? field : c.ptr(field) });
  }
  return { entries, next: c.ptr(at + head + count * size) };
}

function numbers(c: Cursor, e: Entry): number[] {
  const size = TYPE_BYTES[e.type];
  if (!size) throw new GeoTiffError(`지원하지 않는 TIFF 항목 자료형입니다(${e.type})`);
  if (e.count > 50_000_000) throw new GeoTiffError('TIFF 항목이 너무 큽니다');
  const out = new Array<number>(e.count);
  for (let k = 0; k < e.count; k++) {
    const p = e.at + k * size;
    switch (e.type) {
      case 1:
      case 2:
      case 7:
        out[k] = c.u8(p);
        break;
      case 6:
        out[k] = (c.u8(p) << 24) >> 24;
        break;
      case 3:
        out[k] = c.u16(p);
        break;
      case 8:
        out[k] = c.i16(p);
        break;
      case 4:
      case 13:
        out[k] = c.u32(p);
        break;
      case 9:
        out[k] = c.i32(p);
        break;
      case 16:
      case 18:
        out[k] = c.u64(p);
        break;
      case 17:
        out[k] = c.i64(p);
        break;
      case 11:
        out[k] = c.f32(p);
        break;
      case 12:
        out[k] = c.f64(p);
        break;
      case 5:
        out[k] = c.u32(p) / c.u32(p + 4);
        break;
      default:
        out[k] = c.i32(p) / c.i32(p + 4);
    }
  }
  return out;
}

function ascii(c: Cursor, e: Entry): string {
  let s = '';
  for (let k = 0; k < e.count; k++) {
    const b = c.u8(e.at + k);
    if (b === 0) break;
    s += String.fromCharCode(b);
  }
  return s;
}

/** GeoKey 목록(번호 → 값). 값이 숫자 하나이거나 글이다. */
function parseGeoKeys(c: Cursor, dir: Entry | undefined, doubles: Entry | undefined, text: Entry | undefined): Map<number, number | string> {
  const keys = new Map<number, number | string>();
  if (!dir) return keys;
  const v = numbers(c, dir);
  const n = v[3] ?? 0;
  const dbl = doubles ? numbers(c, doubles) : [];
  const asc = text ? ascii(c, text) : '';
  for (let k = 0; k < n; k++) {
    const id = v[4 + k * 4];
    const loc = v[5 + k * 4];
    const cnt = v[6 + k * 4];
    const val = v[7 + k * 4];
    if (id === undefined || loc === undefined || cnt === undefined || val === undefined) break;
    if (loc === 0) keys.set(id, val);
    else if (loc === TAG.geoDoubles) keys.set(id, dbl[val] ?? NaN);
    else if (loc === TAG.geoAscii) keys.set(id, asc.slice(val, val + cnt).replace(/\|$/, ''));
  }
  return keys;
}

function readGeoRef(c: Cursor, get: (tag: number) => Entry | undefined): GeoRef | null {
  const scaleE = get(TAG.pixelScale);
  const tieE = get(TAG.tiepoint);
  const transE = get(TAG.transformation);
  if (!(scaleE && tieE) && !transE) return null;
  const keys = parseGeoKeys(c, get(TAG.geoKeys), get(TAG.geoDoubles), get(TAG.geoAscii));
  const modelKey = keys.get(1024);
  const model = modelKey === 2 ? 'geographic' : modelKey === 1 ? 'projected' : 'unknown';
  const pixelIsPoint = keys.get(1025) === 2;
  const epsgKey = model === 'geographic' ? keys.get(2048) : model === 'projected' ? keys.get(3072) : undefined;
  const epsg = typeof epsgKey === 'number' && epsgKey > 0 && epsgKey < 32767 ? epsgKey : null;
  // 칸 가운데를 가리키는 쪽이 점(PixelIsPoint)이면 그대로, 면(PixelIsArea)이면 반 칸 더한다
  const half = pixelIsPoint ? 0 : 0.5;
  if (scaleE && tieE) {
    const s = numbers(c, scaleE);
    const t = numbers(c, tieE);
    if (s.length < 2 || t.length < 6) throw new GeoTiffError('위치 맞춤 항목(ModelPixelScale, ModelTiepoint)의 길이가 맞지 않습니다');
    if (t.length > 6) throw new GeoTiffError('기준점이 여러 개인 파일은 읽지 않습니다');
    const [sx, sy] = s;
    const [ti, tj, , tx, ty] = t;
    return { model, epsg, pixelIsPoint, x0: tx + (half - ti) * sx, y0: ty - (half - tj) * sy, dx: sx, dy: -sy };
  }
  const m = numbers(c, transE as Entry);
  if (m.length !== 16) throw new GeoTiffError('ModelTransformation의 길이가 16이 아닙니다');
  if (Math.abs(m[1]) > 0 || Math.abs(m[4]) > 0) throw new GeoTiffError('돌아간 좌표를 가진 파일은 읽지 않습니다');
  return { model, epsg, pixelIsPoint, x0: m[3] + half * m[0], y0: m[7] + half * m[5], dx: m[0], dy: m[5] };
}

/** 예측기 2(가로 차이)를 되돌린다. 값은 비트 수 만큼의 정수로 더하고 넘치면 돌아간다. 줄마다 처음 값이 기준이다. */
function undoHorizontal(buf: Uint8Array, rows: number, cols: number, bits: 8 | 16 | 32, le: boolean): void {
  const bps = bits / 8;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  for (let r = 0; r < rows; r++) {
    let prev = 0;
    for (let k = 0; k < cols; k++) {
      const off = (r * cols + k) * bps;
      if (bits === 8) {
        prev = k === 0 ? buf[off] : (buf[off] + prev) & 0xff;
        buf[off] = prev;
      } else if (bits === 16) {
        prev = k === 0 ? view.getUint16(off, le) : (view.getUint16(off, le) + prev) & 0xffff;
        view.setUint16(off, prev, le);
      } else {
        prev = k === 0 ? view.getUint32(off, le) : (view.getUint32(off, le) + prev) >>> 0;
        view.setUint32(off, prev, le);
      }
    }
  }
}

/**
 * 예측기 3(실수)을 되돌린다. 줄마다 (1) 바이트를 앞에서부터 더해 가며 차이를 풀고 (2) 가장 높은 바이트 층부터
 * 쌓여 있는 것을 칸별로 다시 모은다. 결과는 리틀 엔디언 바이트다(파일의 엔디언과 상관없이 층은 높은 바이트부터다).
 */
function undoFloat(buf: Uint8Array, rows: number, cols: number, bps: number): Uint8Array {
  const rowBytes = cols * bps;
  const out = new Uint8Array(rows * rowBytes);
  const tmp = new Uint8Array(rowBytes);
  for (let r = 0; r < rows; r++) {
    const base = r * rowBytes;
    tmp[0] = buf[base];
    for (let k = 1; k < rowBytes; k++) tmp[k] = (buf[base + k] + tmp[k - 1]) & 0xff;
    for (let k = 0; k < cols; k++) {
      for (let b = 0; b < bps; b++) out[base + k * bps + (bps - 1 - b)] = tmp[b * cols + k];
    }
  }
  return out;
}

type Getter = (view: DataView, off: number, le: boolean) => number;

function getterFor(bits: number, fmt: number): Getter {
  if (fmt === 3) return bits === 32 ? (v, o, le) => v.getFloat32(o, le) : (v, o, le) => v.getFloat64(o, le);
  if (fmt === 2) {
    if (bits === 8) return (v, o) => v.getInt8(o);
    return bits === 16 ? (v, o, le) => v.getInt16(o, le) : (v, o, le) => v.getInt32(o, le);
  }
  if (bits === 8) return (v, o) => v.getUint8(o);
  return bits === 16 ? (v, o, le) => v.getUint16(o, le) : (v, o, le) => v.getUint32(o, le);
}

export function openGeoTiff(data: Uint8Array): GeoTiff {
  if (data.length < 8) throw new GeoTiffError('TIFF 파일이 너무 짧습니다');
  let le: boolean;
  if (data[0] === 0x49 && data[1] === 0x49) le = true;
  else if (data[0] === 0x4d && data[1] === 0x4d) le = false;
  else throw new GeoTiffError('TIFF 파일이 아닙니다(앞머리가 II나 MM이 아님)');
  const head = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const magic = head.getUint16(2, le);
  let big: boolean;
  let first: number;
  if (magic === 42) {
    big = false;
    first = head.getUint32(4, le);
  } else if (magic === 43) {
    big = true;
    if (data.length < 16 || head.getUint16(4, le) !== 8) throw new GeoTiffError('BigTIFF 머리가 올바르지 않습니다');
    const v = head.getBigUint64(8, le);
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new GeoTiffError('TIFF 파일의 위치 값이 너무 큽니다');
    first = Number(v);
  } else {
    throw new GeoTiffError(`TIFF 파일이 아닙니다(확인 번호 ${magic})`);
  }
  const c = new Cursor(data, le, big);
  const ifd = readIfd(c, first);
  const get = (tag: number): Entry | undefined => ifd.entries.get(tag);

  // 쪽 수(원본 + 개요). 순환하거나 읽을 수 없으면 거기서 멈춘다.
  let pages = 1;
  const seen = new Set<number>([first]);
  for (let nx = ifd.next; nx !== 0 && pages < 64 && !seen.has(nx); ) {
    seen.add(nx);
    try {
      nx = readIfd(c, nx).next;
    } catch {
      break;
    }
    pages++;
  }

  const one = (tag: number, fallback?: number): number => {
    const e = get(tag);
    if (!e) {
      if (fallback === undefined) throw new GeoTiffError(`필요한 TIFF 항목(번호 ${tag})이 없습니다`);
      return fallback;
    }
    const v = numbers(c, e)[0];
    if (v === undefined) throw new GeoTiffError(`TIFF 항목(번호 ${tag})이 비었습니다`);
    return v;
  };

  const width = one(TAG.width);
  const height = one(TAG.height);
  if (!(width >= 1 && height >= 1 && width <= 400_000 && height <= 400_000)) throw new GeoTiffError('이미지 크기가 올바르지 않습니다');
  if (one(TAG.samples, 1) !== 1) throw new GeoTiffError('밴드가 여럿인 파일은 읽지 않습니다(밴드 하나짜리 지형 자료만)');
  const bits = one(TAG.bits, 1);
  const fmt = one(TAG.sampleFormat, 1);
  const compression = one(TAG.compression, 1);
  const predictor = one(TAG.predictor, 1);
  const okType = (fmt === 3 && (bits === 32 || bits === 64)) || ((fmt === 1 || fmt === 2) && (bits === 8 || bits === 16 || bits === 32));
  if (!okType) throw new GeoTiffError(`지원하지 않는 값 형식입니다(비트 ${bits}, 형식 ${fmt}). 정수 8·16·32비트와 실수 32·64비트만 읽습니다`);
  if (compression !== 1 && compression !== 8 && compression !== 32946) {
    throw new GeoTiffError(`지원하지 않는 압축입니다(번호 ${compression}). 압축 없음과 Deflate만 읽습니다. gdal_translate -co COMPRESS=DEFLATE 같은 도구로 바꿔 주세요`);
  }
  if (predictor !== 1 && predictor !== 2 && predictor !== 3) throw new GeoTiffError(`지원하지 않는 예측기입니다(번호 ${predictor})`);
  if (predictor === 2 && fmt === 3) throw new GeoTiffError('실수 자료에 예측기 2는 읽지 않습니다');
  if (predictor === 3 && fmt !== 3) throw new GeoTiffError('정수 자료에 예측기 3은 읽지 않습니다');
  const bps = bits / 8;

  // 조각 배치
  const tiled = get(TAG.tileWidth) !== undefined && get(TAG.tileHeight) !== undefined;
  let chunkWidth: number;
  let chunkHeight: number;
  let offsets: number[];
  let counts: number[];
  let across: number;
  let expected: number;
  if (tiled) {
    chunkWidth = one(TAG.tileWidth);
    chunkHeight = one(TAG.tileHeight);
    if (!(chunkWidth >= 1 && chunkHeight >= 1)) throw new GeoTiffError('조각 크기가 올바르지 않습니다');
    across = Math.ceil(width / chunkWidth);
    expected = across * Math.ceil(height / chunkHeight);
    const eo = get(TAG.tileOffsets);
    const ec = get(TAG.tileCounts);
    if (!eo || !ec) throw new GeoTiffError('조각의 위치 목록이 없습니다');
    offsets = numbers(c, eo);
    counts = numbers(c, ec);
  } else {
    chunkWidth = width;
    chunkHeight = Math.min(one(TAG.rowsPerStrip, height), height);
    if (!(chunkHeight >= 1)) throw new GeoTiffError('줄 묶음 크기가 올바르지 않습니다');
    across = 1;
    expected = Math.ceil(height / chunkHeight);
    const eo = get(TAG.stripOffsets);
    if (!eo) throw new GeoTiffError('줄 묶음의 위치 목록이 없습니다');
    offsets = numbers(c, eo);
    const ec = get(TAG.stripCounts);
    if (ec) counts = numbers(c, ec);
    else if (compression === 1) counts = offsets.map((_, k) => Math.min(chunkHeight, height - k * chunkHeight) * width * bps);
    else throw new GeoTiffError('압축된 줄 묶음의 크기 목록이 없습니다');
  }
  if (offsets.length !== expected || counts.length !== expected) throw new GeoTiffError(`조각 수가 맞지 않습니다(필요 ${expected}, 파일 ${offsets.length}·${counts.length})`);

  const nodataEntry = get(TAG.nodata);
  const nodataText = nodataEntry ? ascii(c, nodataEntry).trim() : '';
  const nodataValue = nodataText === '' ? NaN : Number(nodataText);
  const nodata = Number.isFinite(nodataValue) ? nodataValue : null;
  const nd = nodata === null ? null : fmt === 3 && bits === 32 ? Math.fround(nodata) : nodata;

  const info: GeoTiffInfo = {
    width,
    height,
    bitsPerSample: bits as 8 | 16 | 32 | 64,
    sampleFormat: fmt as 1 | 2 | 3,
    compression,
    predictor,
    layout: tiled ? 'tile' : 'strip',
    chunkWidth,
    chunkHeight,
    chunkCount: expected,
    littleEndian: le,
    bigTiff: big,
    pages,
    nodata,
    geo: readGeoRef(c, get),
  };
  const getter = getterFor(bits, fmt);

  /** 조각 하나를 풀어 칸 바이트로 돌려준다. 비어 있는 조각(크기 0)은 null. */
  function chunk(idx: number, rows: number): { bytes: Uint8Array; le: boolean } | null {
    const need = rows * chunkWidth * bps;
    const off = offsets[idx];
    const cnt = counts[idx];
    if (cnt === 0) return null;
    if (off + cnt > data.length) throw new GeoTiffError(`조각 ${idx}이 파일 끝을 넘습니다(파일이 잘렸을 수 있습니다)`);
    const raw = data.subarray(off, off + cnt);
    let buf: Uint8Array;
    if (compression === 1) {
      // 복사: 아래에서 고쳐 쓰므로 원본 파일 바이트를 건드리지 않는다(Buffer의 slice는 복사가 아니라 같은 메모리라서 직접 복사)
      buf = new Uint8Array(Math.min(raw.length, need));
      buf.set(raw.subarray(0, buf.length));
    } else {
      try {
        buf = inflateSync(raw);
      } catch {
        throw new GeoTiffError(`조각 ${idx}의 압축을 풀지 못했습니다(파일이 망가졌을 수 있습니다)`);
      }
    }
    if (buf.length < need) throw new GeoTiffError(`조각 ${idx}의 크기가 모자랍니다(필요 ${need} 바이트, 있음 ${buf.length})`);
    if (buf.length > need) buf = buf.subarray(0, need);
    if (predictor === 2) {
      undoHorizontal(buf, rows, chunkWidth, bits as 8 | 16 | 32, le);
      return { bytes: buf, le };
    }
    if (predictor === 3) return { bytes: undoFloat(buf, rows, chunkWidth, bps), le: true };
    return { bytes: buf, le };
  }

  function readWindow(x0: number, y0: number, w: number, h: number): Float32Array {
    if (![x0, y0, w, h].every(Number.isInteger) || w < 0 || h < 0) throw new GeoTiffError('읽을 범위는 정수여야 합니다');
    const out = new Float32Array(w * h).fill(NaN);
    const xa = Math.max(0, x0);
    const ya = Math.max(0, y0);
    const xb = Math.min(width, x0 + w);
    const yb = Math.min(height, y0 + h);
    if (xa >= xb || ya >= yb) return out;
    for (let cy = Math.floor(ya / chunkHeight); cy <= Math.floor((yb - 1) / chunkHeight); cy++) {
      for (let cx = Math.floor(xa / chunkWidth); cx <= Math.floor((xb - 1) / chunkWidth); cx++) {
        const gx0 = cx * chunkWidth;
        const gy0 = cy * chunkHeight;
        // 조각은 가장자리에서도 가득 찬 크기이고, 줄 묶음의 마지막만 줄이 모자란다
        const rows = tiled ? chunkHeight : Math.min(chunkHeight, height - gy0);
        const ch = chunk(cy * across + cx, rows);
        if (ch === null) {
          // 비어 있는 조각: 값 없음 표시가 있으면 NaN, 없으면 0(GDAL과 같은 규칙)
          if (nd === null) {
            for (let y = Math.max(ya, gy0); y < Math.min(yb, gy0 + rows); y++) {
              for (let x = Math.max(xa, gx0); x < Math.min(xb, gx0 + chunkWidth); x++) out[(y - y0) * w + (x - x0)] = 0;
            }
          }
          continue;
        }
        const view = new DataView(ch.bytes.buffer, ch.bytes.byteOffset, ch.bytes.byteLength);
        for (let y = Math.max(ya, gy0); y < Math.min(yb, gy0 + rows); y++) {
          const rowBase = (y - gy0) * chunkWidth;
          const outBase = (y - y0) * w - x0;
          for (let x = Math.max(xa, gx0); x < Math.min(xb, gx0 + chunkWidth); x++) {
            const v = getter(view, (rowBase + (x - gx0)) * bps, ch.le);
            out[outBase + x] = nd !== null && v === nd ? NaN : v;
          }
        }
      }
    }
    return out;
  }

  return { info, readWindow };
}
