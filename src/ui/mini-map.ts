/**
 * 작은 해도(미니맵): 놀이 화면 오른쪽 위에 늘 떠 있는 작은 지도(구상 08, M-1·M-2).
 * 북쪽이 위로 고정이고, 지금 놀고 있는 몸(배 또는 사람)이 늘 한가운데에 있다.
 * 배를 탈 때는 가운데에서 가장자리까지 250 m, 걸을 때는 90 m를 보여 주고, 바뀔 때 0.4초 동안 부드럽게 옮겨 간다(흔들림 줄이기에서는 바로).
 * 걷는 동안에는 세워 둔 배를 따로 그리고, 배가 그림 밖이면 가장자리에 그쪽을 가리키는 화살표(거리 숫자 없음)를 그린다.
 * 지나온 길은 점선으로 그린다(보이는 범위 안만 보인다).
 * 바탕(늘 마른 땅·드러난 모래·배가 걸리는 얕은 곳·얕은 물·깊은 물·해안선)은 해도(sea-map.ts)와 같은 색칠을 작은 그림 한 장에 미리 칠해 두고,
 * 그리는 때마다 그 그림을 밀어 붙인다. 다시 칠하는 때는 물높이가 0.05 m 넘게 바뀌었거나 가운데가 칸 하나를 넘었거나 범위가 바뀌는 중일 때뿐이다.
 * 그 위의 것(선착장·관측 지점·모래톱 자리·배가 갈 수 있는 끝·지나온 길·이름표·세워 둔 배·북쪽·내 모양)은 그릴 때마다 새로 그린다.
 * 좌표는 모두 게임 m이고, 축척 막대와 좌표 숫자는 적지 않는다. 계산은 mini-map-view.ts의 순수 함수가 한다.
 * 이 파일은 화면 시험(tests/e2e/minimap.spec.ts)으로 확인한다.
 */
import type { TrackView } from '../play/track';
import { MINI_C as C, MINI_FONT as FONT, classify, drawPierAnchor, paintCells, type MapSpec } from './sea-map';
import { ARROW, MINI, RangeEase, edgeArrow, miniBase, miniFrame, miniKey, miniToPx, northMark, pickLabels, placeLabels, rangeFor, wedgePoints, type EdgeArrow, type MiniBase, type MiniFrame, type Rect } from './mini-map-view';
import { HUD_T, MAP_T, SEAMARK_MAP_T as S } from './texts';
import { compassIndex } from '../play/seamark';
import './mini-map-compass.css';
import { strokeTrack } from './track-draw';

/** 세워 둔 배를 그리는 자리: 화살표(그림 밖)이거나 제 자리의 쐐기(그림 안) */
interface AnchorSpot {
  arrow: EdgeArrow | null;
  x: number;
  y: number;
  /** 이름표가 덮지 않아야 하는 네모 */
  box: Rect;
}

export interface MiniNow {
  /** 지금 놀고 있는 몸의 자리(게임 m). 그림의 가운데가 된다 */
  x: number;
  z: number;
  /** 배 방향(라디안, 앞이 (sin h, cos h)) */
  h: number;
  /** 물 높이(m) */
  lv: number;
  /** 걷는 중이면 쐐기 대신 점으로 그리고, 범위를 90 m로 좁힌다 */
  walking: boolean;
  /** 시각(초). 범위가 바뀌는 시간을 재는 데만 쓴다 */
  t: number;
  /** 흔들림 줄이기(기기의 동작 줄이기 포함): 범위가 바로 바뀐다 */
  calm?: boolean;
  /** 걷는 중에 세워 둔 배의 자리·방향. 배를 타고 있으면 없다 */
  boat?: { x: number; z: number; h: number } | null;
  /** 지나온 길(점선). 없으면 그리지 않는다 */
  track?: TrackView | null;
  selectedPierId?: string | null;
}

export class MiniMapUi {
  private base: HTMLCanvasElement | null = null;
  private key = '';
  private frame: MiniFrame | null = null;
  private at = { x: 0, z: 0 };
  private readonly ease = new RangeEase();
  private octant = -1;
  /** 시험용: 바탕을 칠한 횟수와 그린 횟수 */
  repaints = 0;
  draws = 0;

  /**
   * canvas: 그림이 놓일 캔버스(크기는 CSS가 정한다). spec: 해도와 같은 자료. heightAt: 지형 높이.
   * limit: 배가 갈 수 있는 끝(가운데에서 한 변의 절반, 게임 m)
   */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly spec: MapSpec,
    private readonly heightAt: (x: number, z: number) => number,
    private readonly limit: number,
  ) {}

  /** 마지막으로 그린 그림의 한 변(CSS px). 아직 그리지 못했으면 0 */
  get size(): number {
    return this.frame?.size ?? 0;
  }

  /** 마지막으로 그린 때의 가운데(게임 m) */
  get center(): { x: number; z: number } {
    return { ...this.at };
  }

  /** 마지막으로 그린 때의 범위(가운데에서 가장자리까지, 게임 m). 아직 그리지 못했으면 배 범위 */
  get range(): number {
    return this.frame?.range ?? MINI.range;
  }

  /** 범위가 바뀌는 중인가(시험용) */
  get zooming(): boolean {
    return this.ease.moving;
  }

  /** 게임 좌표 → 그림 안의 CSS px(마지막으로 그린 틀 기준). 아직 그리지 못했으면 null */
  toPx(x: number, z: number): [number, number] | null {
    return this.frame ? miniToPx(this.frame, this.at.x, this.at.z, x, z) : null;
  }

  clearCompass(): void {
    if (this.octant < 0) return;
    this.octant = -1;
    const button = this.canvas.parentElement;
    button?.removeAttribute('data-compass');
    button?.setAttribute('aria-label', HUD_T.openMini);
  }

  /** 북쪽은 고정한다. 카메라·위치·전후진 속도는 받지 않는다. */
  renderCompass(h: number): boolean {
    const cv = this.canvas, button = cv.parentElement;
    const octant = compassIndex(h);
    if (this.octant < 0) {
      button?.setAttribute('data-compass', '');
      this.frame = this.base = null;
      this.at = { x: 0, z: 0 };
      this.key = '';
      cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height);
    }
    if (octant !== this.octant) {
      this.octant = octant;
      button?.setAttribute('aria-label', S.compass(S.directions[octant]));
    }
    const size = Math.floor(Math.min(cv.clientWidth, cv.clientHeight));
    const ctx = cv.getContext('2d');
    if (!ctx || size < 40) return false;
    const px = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
    if (cv.width !== px || cv.height !== px) cv.width = cv.height = px;
    const r = size / 2;
    ctx.setTransform(px / size, 0, 0, px / size, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.max(13, Math.round(size * .17))}px ${FONT}`;
    for (let d = 0; d < 8; d += 2) {
      const angle = d * Math.PI / 4;
      ctx.fillStyle = d === 0 ? '#932c1a' : C.anchor;
      ctx.fillText(S.directions[d], r + r * .71 * Math.sin(angle), r - r * .71 * Math.cos(angle));
    }
    ctx.beginPath();
    for (const [i, [x, y]] of wedgePoints(h, size / 50).entries()) {
      if (i === 0) ctx.moveTo(r + x, r + y);
      else ctx.lineTo(r + x, r + y);
    }
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = C.ink;
    ctx.fillStyle = C.boat;
    ctx.fill();
    ctx.stroke();
    this.draws++;
    return true;
  }

  /** 한 번 그린다. 캔버스에 크기가 없으면(감춰져 있으면) 아무것도 하지 않고 false */
  render(now: MiniNow): boolean {
    this.clearCompass();
    const cv = this.canvas;
    const size = Math.floor(Math.min(cv.clientWidth, cv.clientHeight));
    if (size < 40) return false;
    const ctx = cv.getContext('2d');
    if (!ctx) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(size * dpr);
    if (cv.width !== px || cv.height !== px) {
      cv.width = px;
      cv.height = px;
    }
    const f = miniFrame(size, this.ease.update(now.t, rangeFor(now.walking), now.calm === true));
    const b = miniBase(f, now.x, now.z);
    const key = miniKey(f, b, now.lv);
    if (key !== this.key || !this.base) this.paintBase(b, now.lv, key);
    if (!this.base) return false;
    this.frame = f;
    this.at = { x: now.x, z: now.z };

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    const span = b.cells * MINI.cellPx;
    ctx.drawImage(this.base, b.dx, b.dy, span, span);
    this.drawOverlay(ctx, f, now);
    this.draws++;
    return true;
  }

  private paintBase(b: MiniBase, lv: number, key: string): void {
    const n = b.cells;
    const cls = classify(this.heightAt, lv, b.view, n, n, MINI.cellPx);
    const base = this.base ?? document.createElement('canvas');
    base.width = n;
    base.height = n;
    const bctx = base.getContext('2d');
    if (!bctx) return;
    const img = bctx.createImageData(n, n);
    img.data.set(paintCells(cls, n, n));
    bctx.putImageData(img, 0, 0);
    this.base = base;
    this.key = key;
    this.repaints++;
  }

  private drawOverlay(ctx: CanvasRenderingContext2D, f: MiniFrame, now: MiniNow): void {
    const S = f.size;
    const P = (x: number, z: number): [number, number] => miniToPx(f, now.x, now.z, x, z);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';

    // 배가 갈 수 있는 끝(점선 네모): 지형 밖은 바다로 칠해지므로 경계를 알려 준다
    const [lx0, ly0] = P(-this.limit, -this.limit);
    const [lx1, ly1] = P(this.limit, this.limit);
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = C.edge;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(lx0, ly0, lx1 - lx0, ly1 - ly0);

    // 모래톱 자리: 점선 고리(드러나 있어도 자리를 알 수 있게)
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = C.ring;
    ctx.lineWidth = 1.4;
    for (const bar of this.spec.bars) {
      const [x, y] = P(bar.x, bar.z);
      if (x < -12 || y < -12 || x > S + 12 || y > S + 12) continue;
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 선착장
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (const p of this.spec.piers) {
      const [a, b] = P(p.x0, p.z0);
      const [c, d] = P(p.x1, p.z1);
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';

    // 관측 지점: 작은 마름모
    for (const s of this.spec.spots) {
      const [x, y] = P(s.x, s.z);
      if (x < -8 || y < -8 || x > S + 8 || y > S + 8) continue;
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x + 6, y);
      ctx.lineTo(x, y + 6);
      ctx.lineTo(x - 6, y);
      ctx.closePath();
      ctx.fillStyle = C.spot;
      ctx.fill();
      ctx.strokeStyle = '#fff8ea';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 지나온 길: 점선(그림 밖은 캔버스가 알아서 자른다). 끊어진 곳 없이 지금 자리까지 이어 그린다
    strokeTrack(ctx, now.track, { x: now.x, z: now.z }, P, { color: C.track, width: 2.2, gap: 4.6 });

    // 이름표: 가까운 것부터 둘까지. 북쪽 표시나 다른 이름표와 겹치면 비키거나 건너뛴다. 종이색 테두리를 둘러 읽기 쉽게
    const north = northMark(S);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `11px ${FONT}`;
    ctx.lineWidth = 3;
    const cand = pickLabels(this.spec.labels, now.x, now.z, f.range, MINI.maxLabels + 4).map((l) => {
      const [x, y] = P(l.x, l.z);
      return { name: l.name, x, y, w: ctx.measureText(l.name).width };
    });
    // 걷는 중에는 걷는 사람 점과 세워 둔 배(또는 화살표)를 이름표가 덮지 않게 그 자리를 비워 둔다(배를 탈 때는 예전과 같다)
    const anchor = this.anchorSpot(f, now, north.box);
    const reserved: Rect[] = [];
    if (now.walking) reserved.push({ l: S / 2 - 8, r: S / 2 + 8, t: S / 2 - 8, b: S / 2 + 8 });
    if (anchor) reserved.push(anchor.box);
    // 내 위치와 정박한 배를 먼저 보장하고 선택된 닻을 우선 그린다.
    const piers = [...this.spec.piers].sort((a,b) => Number(b.id === now.selectedPierId) - Number(a.id === now.selectedPierId));
    for (const pier of piers) {
      const [x,y] = P(pier.x1,pier.z1);
      const selected = pier.id === now.selectedPierId;
      const r = selected ? 9 : 6;
      if (x < r || y < r || x > S-r || y > S-r) continue;
      if (Math.hypot(x-S/2,y-S/2)<18 || (anchor && Math.hypot(x-anchor.x,y-anchor.y)<17)) continue;
      const box = { l:x-r,t:y-r,r:x+r,b:y+r };
      if (box.r > north.box.l && box.l < north.box.r && box.t < north.box.b && box.b > north.box.t) continue;
      if (reserved.some(b => box.r>b.l && box.l<b.r && box.t<b.b && box.b>b.t)) continue;
      drawPierAnchor(ctx,x,y,r,selected);
      reserved.push(box);
    }
    for (const l of placeLabels(cand, S, north.box, MINI.maxLabels, 3, reserved)) {
      ctx.strokeStyle = C.halo;
      ctx.strokeText(l.name, l.x, l.y);
      ctx.fillStyle = C.ink;
      ctx.fillText(l.name, l.x, l.y);
    }

    // 걷는 중에 세워 둔 배(돌아갈 곳): 그림 안이면 방향 쐐기로, 그림 밖이면 가장자리에서 그쪽을 가리키는 화살표로(거리 숫자 없음)
    if (anchor && now.boat) this.drawAnchoredBoat(ctx, now.boat, anchor);

    // 나: 배는 방향 쐐기, 걷는 사람은 점. 늘 한가운데
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.beginPath();
    if (now.walking) ctx.arc(0, 0, 5, 0, Math.PI * 2);
    else {
      const pts = wedgePoints(now.h, 0.9);
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
    }
    ctx.fillStyle = C.boat;
    ctx.fill();
    ctx.strokeStyle = '#fff8ea';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    // 북쪽 표시(오른쪽 위)
    const nx = north.x;
    const ny = north.y;
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(nx + 4, ny + 11);
    ctx.lineTo(nx, ny + 8);
    ctx.lineTo(nx - 4, ny + 11);
    ctx.closePath();
    ctx.fill();
    ctx.font = `12px ${FONT}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = C.halo;
    ctx.strokeText(MAP_T.north, nx, ny + 21);
    ctx.fillText(MAP_T.north, nx, ny + 21);
  }

  /** 걷는 중에 세워 둔 배를 어디에 그릴지: 그림 안이면 제 자리(쐐기), 밖이면 가장자리 화살표. 이름표가 피할 네모도 함께 돌려준다 */
  private anchorSpot(f: MiniFrame, now: MiniNow, avoid: Rect): AnchorSpot | null {
    const boat = now.boat;
    if (!now.walking || !boat) return null;
    const arrow = edgeArrow(f, boat.x - now.x, boat.z - now.z, avoid);
    if (arrow) {
      const h = ARROW.half;
      return { arrow, x: arrow.x, y: arrow.y, box: { l: arrow.x - h, r: arrow.x + h, t: arrow.y - h, b: arrow.y + h } };
    }
    const [x, y] = miniToPx(f, now.x, now.z, boat.x, boat.z);
    return { arrow: null, x, y, box: { l: x - 12, r: x + 12, t: y - 12, b: y + 12 } };
  }

  private drawAnchoredBoat(ctx: CanvasRenderingContext2D, boat: { h: number }, spot: AnchorSpot): void {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.translate(spot.x, spot.y);
    if (spot.arrow) {
      // 화살표: 끝이 +x 쪽(방향각만큼 돌린다)
      ctx.rotate(spot.arrow.angle);
      ctx.moveTo(10, 0);
      ctx.lineTo(-7, -8.5);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, 8.5);
      ctx.closePath();
    } else {
      const pts = wedgePoints(boat.h, 0.8);
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
    }
    ctx.fillStyle = C.anchor;
    ctx.fill();
    ctx.strokeStyle = '#fff8ea';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }
}
