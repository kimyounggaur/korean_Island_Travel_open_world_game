/**
 * 공통 해도 미술. 장식·기호만 이미지화하고, 지형·좌표·물때 판정은 항상 게임 데이터가 그린다.
 * Atlas 좌표는 public/chart/manifest.json과 일치한다. 원본 및 제작 기록: art/chart/.
 */
import { MAP_T } from './texts';

export const CHART_COLORS = {
  ink: '#3B2A0B', paper: '#F1DEB8', halo: '#F8EED5', land: '#F6E7C8',
  sand: '#E1BC72', deep: '#D8B783', mid: '#A7C7BA', shoal: '#548B88',
  signal: '#FF6A3D', sea: '#A7C7BA', spot: '#17656C', edge: '#856541',
} as const;
export const CHART_FONT = '"Noto Serif KR","Nanum Myeongjo","Batang","AppleMyungjo","IBM Plex Sans KR",serif';

const FILES = {
  paper: 'paper-grain.webp', relief: 'ijak-relief.webp',
  markers: 'voyage-markers.webp', ornaments: 'chart-ornaments.webp',
} as const;
type Atlas = keyof typeof FILES;
export type ReliefKind = 'pine' | 'ridge' | 'village' | 'rocks' | 'pier';
export type MarkerKind = 'boat' | 'walker' | 'pin' | 'buoy' | 'stamp';
type SpriteKind = ReliefKind | MarkerKind | 'compass' | 'corner';
type Sprite = readonly [Atlas, number, number, number, number];
const SPRITES: Record<SpriteKind, Sprite> = {
  pine: ['relief', 20, 33, 300, 275],
  ridge: ['relief', 361, 86, 300, 168],
  village: ['relief', 702, 76, 300, 188],
  rocks: ['relief', 20, 407, 300, 208],
  pier: ['relief', 361, 405, 300, 213],
  boat: ['markers', 51, 48, 68, 160],
  walker: ['markers', 216, 48, 77, 160],
  pin: ['markers', 372, 48, 106, 160],
  buoy: ['markers', 42, 304, 85, 160],
  stamp: ['markers', 176, 304, 157, 160],
  compass: ['ornaments', 13, 12, 229, 232],
  corner: ['ornaments', 268, 18, 232, 220],
};

/** fetch+Blob keeps the same loading path on hosting and the offline single-HTML build. */
async function decodeAtlas(file: string): Promise<CanvasImageSource> {
  const resp = await fetch(import.meta.env.BASE_URL + 'chart/' + file);
  if (!resp.ok) throw new Error('Chart art unavailable: ' + file);
  const blob = await resp.blob();
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob); }
    catch { /* Safari and older browsers can decode the same blob as an image. */ }
  }
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Chart image decode failed: ' + file));
      img.src = url;
    });
  } finally { URL.revokeObjectURL(url); }
}

export class ChartArt {
  private images = new Map<Atlas, CanvasImageSource>();
  private listeners = new Set<() => void>();
  private started = false;
  private settled = false;

  /** True once all assets have settled (failed assets have safe, nonblocking fallbacks). */
  get loaded(): boolean { return this.settled; }

  /** Lazy, shared between the two map tabs. The caller may redraw once after decode. */
  load(onReady?: () => void): void {
    if (this.settled) return;
    if (onReady) this.listeners.add(onReady);
    if (this.started) return;
    this.started = true;
    const entries = Object.entries(FILES) as [Atlas, string][];
    void Promise.allSettled(entries.map(async ([key, file]) => {
      this.images.set(key, await decodeAtlas(file));
    })).then(() => {
      this.settled = true;
      const listeners = Array.from(this.listeners);
      this.listeners.clear();
      // A destroyed/hidden chart must not interrupt the other chart's redraw.
      for (const callback of listeners) {
        try { callback(); } catch { /* geometry remains usable even without illustration */ }
      }
    });
  }

  private sprite(
    ctx: CanvasRenderingContext2D, kind: SpriteKind, x: number, y: number,
    width: number, height: number,
  ): boolean {
    const [key, sx, sy, sw, sh] = SPRITES[kind];
    const image = this.images.get(key);
    if (!image) return false;
    ctx.drawImage(image, sx, sy, sw, sh, x, y, width, height);
    return true;
  }

  /** A warm textured sheet under point-map geometry; all lines here are decorative. */
  paper(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.save();
    ctx.fillStyle = CHART_COLORS.paper;
    ctx.fillRect(0, 0, w, h);
    this.paperTexture(ctx, w, h);
    const shade = ctx.createRadialGradient(w * .47, h * .46, Math.min(w, h) * .10,
      w * .47, h * .46, Math.hypot(w, h) * .57);
    shade.addColorStop(0, '#F8EED500');
    shade.addColorStop(1, '#98703B33');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    // An old chart's rhumb lines, not navigational data, behind the map dots.
    const cx = w * .80, cy = h * .66, r = Math.hypot(w, h);
    ctx.strokeStyle = 'rgba(133,101,65,.13)';
    ctx.lineWidth = .65;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 12;
      const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
      ctx.moveTo(cx - dx, cy - dy); ctx.lineTo(cx + dx, cy + dy);
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Grain may cover the five dynamic cell colors with a light multiply only. */
  paperTexture(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const image = this.images.get('paper');
    if (!image || w <= 0 || h <= 0) return;
    const tile = ctx.createPattern(image, 'repeat');
    if (!tile) return;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha *= .32;
    ctx.fillStyle = tile;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  /** Compact decorative frame and compass; renderer coordinates stay north-up. */
  ornaments(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    if (w < 36 || h < 36) return;
    ctx.save();
    ctx.lineWidth = .7;
    ctx.strokeStyle = 'rgba(104,74,36,.55)';
    ctx.strokeRect(3.5, 3.5, w - 7, h - 7);
    ctx.lineWidth = .55;
    ctx.strokeStyle = 'rgba(104,74,36,.30)';
    ctx.strokeRect(7.5, 7.5, w - 15, h - 15);
    const size = Math.min(w < 620 ? 52 : 66, h * .24);
    const x = w - size / 2 - 14, y = size / 2 + 23;
    if (size >= 20) {
      if (!this.sprite(ctx, 'compass', x - size * .5, y - size * .5, size, size)) {
        this.fallbackCompass(ctx, x, y, size / 2);
      }
      const northSize = size < 42 ? 10 : 12;
      ctx.font = `700 ${northSize}px ${CHART_FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.lineWidth = 2.5; ctx.strokeStyle = CHART_COLORS.halo; ctx.fillStyle = CHART_COLORS.ink;
      ctx.strokeText(MAP_T.north, x, y - size * .5 - 2);
      ctx.fillText(MAP_T.north, x, y - size * .5 - 2);
    }
    // Original flower scrollwork, deliberately just at paper margins.
    if (w >= 420 && h >= 240) {
      ctx.globalAlpha *= .42;
      this.sprite(ctx, 'corner', w - 30, h - 29, 21, 20);
      ctx.translate(30, 29); ctx.rotate(Math.PI);
      this.sprite(ctx, 'corner', 0, 0, 21, 20);
    }
    ctx.restore();
  }

  private fallbackCompass(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = CHART_COLORS.edge; ctx.lineWidth = .8;
    ctx.beginPath(); ctx.arc(0, 0, r * .73, 0, 2 * Math.PI); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      ctx.save(); ctx.rotate(i * Math.PI / 4);
      const end = i % 2 === 0 ? r : r * .63;
      ctx.fillStyle = i === 0 ? CHART_COLORS.spot : CHART_COLORS.ink;
      ctx.beginPath(); ctx.moveTo(0, -end); ctx.lineTo(r * .15, 0);
      ctx.lineTo(0, r * .14); ctx.lineTo(-r * .15, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /** Natural/architectural ornaments have a bottom-center anchor; clipping belongs to the caller. */
  relief(ctx: CanvasRenderingContext2D, kind: ReliefKind, x: number, y: number,
    width: number, muted = false): void {
    if (width < 12) return;
    const [, , , sw, sh] = SPRITES[kind];
    const height = width * sh / sw;
    ctx.save();
    if (muted) ctx.globalAlpha *= .58;
    this.sprite(ctx, kind, x - width / 2, y - height, width, height);
    ctx.restore();
  }

  /** Boat/walker/stamp/buoy use center anchor; numbered observation pin uses the tip. */
  marker(ctx: CanvasRenderingContext2D, kind: MarkerKind, x: number, y: number,
    size: number, rotation = 0): void {
    if (size <= 0) return;
    const [, , , sw, sh] = SPRITES[kind];
    const width = size * sw / Math.max(sw, sh);
    const height = size * sh / Math.max(sw, sh);
    ctx.save(); ctx.translate(x, y);
    // Current position is signaled through both outline and pictogram, not just color.
    if (kind === 'boat' || kind === 'walker') {
      ctx.beginPath(); ctx.arc(0, 0, size * .485, 0, Math.PI * 2);
      ctx.fillStyle = CHART_COLORS.halo; ctx.fill();
      ctx.lineWidth = Math.max(2, size * .085);
      ctx.strokeStyle = CHART_COLORS.ink; ctx.stroke();
      ctx.lineWidth = Math.max(1.2, size * .055);
      ctx.strokeStyle = CHART_COLORS.signal; ctx.stroke();
    }
    if (kind === 'boat' || kind === 'walker') ctx.rotate(rotation);
    const top = kind === 'pin' ? -height : -height / 2;
    if (!this.sprite(ctx, kind, -width / 2, top, width, height)) {
      this.fallbackMarker(ctx, kind, size);
    }
    ctx.restore();
  }

  private fallbackMarker(ctx: CanvasRenderingContext2D, kind: MarkerKind, size: number): void {
    ctx.scale(size, size);
    ctx.strokeStyle = CHART_COLORS.ink;
    ctx.fillStyle = CHART_COLORS.spot;
    ctx.lineWidth = .035;
    ctx.lineJoin = 'round';
    if (kind === 'pin') {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-.07, -.18, -.32, -.49, -.32, -.68);
      ctx.arc(0, -.68, .32, Math.PI, 0);
      ctx.bezierCurveTo(.32, -.49, .07, -.18, 0, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = CHART_COLORS.halo;
      ctx.beginPath(); ctx.arc(0, -.68, .22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (kind === 'boat') {
      ctx.beginPath(); ctx.moveTo(0, -.43);
      ctx.quadraticCurveTo(-.25, -.15, -.20, .24);
      ctx.lineTo(-.13, .38); ctx.lineTo(.13, .38); ctx.lineTo(.20, .24);
      ctx.quadraticCurveTo(.25, -.15, 0, -.43);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = CHART_COLORS.halo; ctx.fillRect(-.13, -.07, .26, .19);
    } else if (kind === 'walker') {
      ctx.fillStyle = CHART_COLORS.signal;
      ctx.beginPath(); ctx.ellipse(0, -.04, .18, .24, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = CHART_COLORS.ink;
      ctx.beginPath(); ctx.arc(0, -.23, .12, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = .09; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-.09, .13); ctx.lineTo(-.10, .35);
      ctx.moveTo(.08, .13); ctx.lineTo(.09, .30); ctx.stroke();
    } else if (kind === 'buoy') {
      ctx.fillStyle = CHART_COLORS.signal;
      ctx.beginPath(); ctx.arc(0, .15, .24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = CHART_COLORS.halo; ctx.fillRect(-.22, .11, .44, .09);
      ctx.beginPath(); ctx.moveTo(-.12, .05); ctx.lineTo(0, -.38);
      ctx.lineTo(.12, .05); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(0, 0, .43, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = CHART_COLORS.halo; ctx.lineWidth = .09; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-.22, -.01); ctx.lineTo(-.06, .16); ctx.lineTo(.24, -.17); ctx.stroke();
    }
  }
}

export const chartArt = new ChartArt();
