/**
 * 지형 미리보기 그림(PNG) 만들기(개발 계획 07의 R-2). 새 패키지 없이 Node 기본 기능(zlib)만 쓴다.
 *  - encodePng: 8비트 RGBA를 PNG로 묶는다(줄 필터 없음).
 *  - renderPreview: 높이 격자 위에 바다·땅 색, 그늘(북서쪽 빛), 1 km 격자선, 섬 윤곽 후보(빨강)와 점(노랑), 섬 번호, 축척 막대, 북쪽 표시를 그린다.
 * 사람이 눈으로 '동쪽이 오른쪽, 북쪽이 위, 모양이 닮았는가'를 확인하려는 그림이다. 글꼴이 없어서 숫자와 N은 3×5 점 글꼴로 그린다.
 */
import { deflateSync } from 'node:zlib';
import type { Pt } from './coast';
import type { Grid } from './terrain-grid';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let k = 0; k < 4; k++) out[4 + k] = type.charCodeAt(k);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** 8비트 RGBA(줄 순서) → PNG 바이트 */
export function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  if (!(width > 0 && height > 0) || rgba.length !== width * height * 4) throw new Error('PNG 크기와 화소 수가 맞지 않습니다');
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // 필터 없음
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, width);
  v.setUint32(4, height);
  ihdr[8] = 8; // 비트 깊이
  ihdr[9] = 6; // 색 종류: RGBA
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', new Uint8Array(deflateSync(raw, { level: 6 }))), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/* ───────────── 그리기 도구 ───────────── */

export interface Image {
  width: number;
  height: number;
  rgba: Uint8Array;
}

type Rgb = readonly [number, number, number];

const GLYPHS: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  N: ['101', '111', '111', '111', '101'],
};

class Canvas {
  readonly rgba: Uint8Array;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.rgba = new Uint8Array(width * height * 4);
  }
  set(x: number, y: number, c: Rgb, alpha = 1): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const k = (y * this.width + x) * 4;
    for (let q = 0; q < 3; q++) this.rgba[k + q] = Math.round(this.rgba[k + q] * (1 - alpha) + c[q] * alpha);
    this.rgba[k + 3] = 255;
  }
  rect(x0: number, y0: number, w: number, h: number, c: Rgb, alpha = 1): void {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, c, alpha);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: Rgb, thick = 1): void {
    const dx = Math.abs(x1 - x0);
    const sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0);
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (let guard = 0; guard < 100000; guard++) {
      this.rect(x - (thick >> 1), y - (thick >> 1), thick, thick, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }
  text(s: string, x: number, y: number, size: number, fg: Rgb, outline: Rgb): void {
    const draw = (ox: number, oy: number, c: Rgb): void => {
      let cx = x + ox;
      for (const ch of s) {
        const g = GLYPHS[ch];
        if (g) {
          for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) if (g[r][q] === '1') this.rect(cx + q * size, y + oy + r * size, size, size, c);
        }
        cx += 4 * size;
      }
    };
    for (const [ox, oy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ]) {
      draw(ox, oy, outline);
    }
    draw(0, 0, fg);
  }
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const LAND_STOPS: readonly (readonly [number, Rgb])[] = [
  [0, [128, 184, 104]],
  [20, [170, 200, 112]],
  [60, [212, 196, 122]],
  [150, [176, 132, 92]],
  [300, [128, 104, 92]],
  [600, [236, 236, 236]],
];

function landColor(e: number): Rgb {
  if (e <= LAND_STOPS[0][0]) return LAND_STOPS[0][1];
  for (let k = 1; k < LAND_STOPS.length; k++) {
    if (e <= LAND_STOPS[k][0]) {
      const [e0, c0] = LAND_STOPS[k - 1];
      const [e1, c1] = LAND_STOPS[k];
      const t = (e - e0) / (e1 - e0);
      return [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t)];
    }
  }
  return LAND_STOPS[LAND_STOPS.length - 1][1];
}

export interface PreviewIsland {
  id: string;
  points: readonly Pt[];
  centroid: { x: number; z: number };
}

export interface PreviewOptions {
  /** 땅과 바다를 가르는 높이(m) */
  level: number;
  /** 격자점 하나를 몇 화소로 그릴지. 기본: 점이 600개보다 적으면 2, 아니면 1 */
  scale?: number;
  /** 격자선 간격(m). 기본 1,000 */
  gridLineM?: number;
}

export function renderPreview(grid: Grid, islands: readonly PreviewIsland[], options: PreviewOptions): Image {
  const { n, size, step } = grid;
  const half = size / 2;
  const scale = options.scale ?? (n < 600 ? 2 : 1);
  const W = n * scale;
  const cv = new Canvas(W, W);
  const level = options.level;
  const gridLineM = options.gridLineM ?? 1000;

  // 바탕: 바다 깊이·땅 높이 색 + 북서쪽 빛 그늘
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = grid.z[j * n + i];
      let c: Rgb;
      if (Number.isNaN(v)) {
        c = (i + j) % 2 === 0 ? [185, 185, 185] : [150, 150, 150];
      } else if (v <= level) {
        const t = Math.min(1, Math.max(0, (level - v) / 40));
        c = [lerp(122, 26, t), lerp(176, 72, t), lerp(220, 142, t)];
      } else {
        const g = (di: number, dj: number): number => {
          const ii = Math.min(n - 1, Math.max(0, i + di));
          const jj = Math.min(n - 1, Math.max(0, j + dj));
          const w = grid.z[jj * n + ii];
          return Number.isNaN(w) ? v : w;
        };
        const dzdx = ((g(1, 0) - g(-1, 0)) / (2 * step)) * 2.5; // 낮은 섬도 그늘이 보이게 기울기를 키운다
        const dzdz = ((g(0, 1) - g(0, -1)) / (2 * step)) * 2.5;
        const len = Math.hypot(dzdx, 1, dzdz);
        const dot = (-dzdx * -0.5 + 1 * 0.7 + -dzdz * -0.5) / len / Math.hypot(0.5, 0.7, 0.5);
        const shade = Math.min(1.15, Math.max(0.4, 0.55 + 0.6 * dot));
        const base = landColor(v - level);
        c = [Math.min(255, base[0] * shade), Math.min(255, base[1] * shade), Math.min(255, base[2] * shade)];
      }
      const rgb: Rgb = [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])];
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) cv.set(i * scale + dx, j * scale + dy, rgb);
    }
  }

  const px = (x: number): number => Math.round(((x + half) / step + 0.5) * scale - 0.5);
  const pz = (z: number): number => Math.round(((z + half) / step + 0.5) * scale - 0.5);

  // 격자선(1 km마다), 원점 축은 조금 진하게
  for (let m = -Math.floor(half / gridLineM) * gridLineM; m <= half; m += gridLineM) {
    const a = m === 0 ? 0.5 : 0.22;
    const X = px(m);
    const Z = pz(m);
    for (let k = 0; k < W; k++) {
      cv.set(X, k, [255, 255, 255], a);
      cv.set(k, Z, [255, 255, 255], a);
    }
  }

  // 섬 윤곽 후보(빨강)와 점(노랑)
  const thick = scale >= 2 ? 2 : 1;
  for (const isl of islands) {
    const p = isl.points;
    for (let k = 0; k < p.length; k++) {
      const a = p[k];
      const b = p[(k + 1) % p.length];
      cv.line(px(a[0]), pz(a[1]), px(b[0]), pz(b[1]), [235, 30, 30], thick);
    }
    for (const q of p) cv.rect(px(q[0]) - 1, pz(q[1]) - 1, 3, 3, [255, 225, 0]);
  }
  // 섬 번호(c1 → 1)
  const label = Math.max(2, Math.round(W / 330));
  for (const isl of islands) {
    const t = isl.id.replace(/^c/, '');
    cv.text(t, px(isl.centroid.x) - Math.round((t.length * 4 - 1) * label * 0.5), pz(isl.centroid.z) - Math.round(2.5 * label), label, [255, 255, 255], [0, 0, 0]);
  }

  // 축척 막대(1 km)와 북쪽 표시
  const barPx = Math.round((1000 / step) * scale);
  const bx = Math.round(W * 0.03);
  const by = W - Math.round(W * 0.04);
  cv.rect(bx - 2, by - 5, barPx + 4, 10, [0, 0, 0]);
  cv.rect(bx, by - 3, barPx, 6, [255, 255, 255]);
  cv.rect(bx, by - 3, Math.round(barPx / 2), 6, [40, 40, 40]);
  const ax = W - Math.round(W * 0.05);
  const ay = Math.round(W * 0.09);
  const ah = Math.round(W * 0.05);
  for (let r = 0; r < ah; r++) {
    const w = Math.round((r / ah) * ah * 0.35);
    cv.rect(ax - w - 1, ay + r - ah, 2 * w + 3, 1, [0, 0, 0]);
  }
  for (let r = 1; r < ah - 1; r++) {
    const w = Math.round((r / ah) * ah * 0.35);
    cv.rect(ax - w, ay + r - ah, 2 * w + 1, 1, [255, 255, 255]);
  }
  cv.text('N', ax - Math.round(1.5 * label), ay + 3, label, [255, 255, 255], [0, 0, 0]);

  return { width: W, height: W, rgba: cv.rgba };
}
