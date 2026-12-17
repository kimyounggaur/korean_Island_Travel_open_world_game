/**
 * 작은 해도(미니맵): 놀이 화면 오른쪽 위에 늘 떠 있는 작은 지도(구상 08, M-1).
 * 북쪽이 위로 고정이고, 지금 놀고 있는 몸(배 또는 사람)이 늘 한가운데에 있다.
 * 바탕(늘 마른 땅·드러난 모래·배가 걸리는 얕은 곳·얕은 물·깊은 물·해안선)은 해도(sea-map.ts)와 같은 색칠을 작은 그림 한 장에 미리 칠해 두고,
 * 그리는 때마다 그 그림을 밀어 붙인다. 다시 칠하는 때는 물높이가 0.05 m 넘게 바뀌었거나 가운데가 칸 하나를 넘었을 때뿐이다.
 * 그 위의 것(선착장·관측 지점·모래톱 자리·배가 갈 수 있는 끝·이름표·북쪽·내 모양)은 그릴 때마다 새로 그린다.
 * 좌표는 모두 게임 m이고, 축척 막대와 좌표 숫자는 적지 않는다. 계산은 mini-map-view.ts의 순수 함수가 한다.
 * 이 파일은 화면 시험(tests/e2e/minimap.spec.ts)으로 확인한다.
 */
import { MINI_C as C, MINI_FONT as FONT, classify, paintCells, type MapSpec } from './sea-map';
import { MINI, miniBase, miniFrame, miniKey, miniToPx, northMark, pickLabels, placeLabels, wedgePoints, type MiniBase, type MiniFrame } from './mini-map-view';
import { MAP_T } from './texts';

export interface MiniNow {
  /** 지금 놀고 있는 몸의 자리(게임 m). 그림의 가운데가 된다 */
  x: number;
  z: number;
  /** 배 방향(라디안, 앞이 (sin h, cos h)) */
  h: number;
  /** 물 높이(m) */
  lv: number;
  /** 걷는 중이면 쐐기 대신 점으로 그린다 */
  walking: boolean;
}

export class MiniMapUi {
  private base: HTMLCanvasElement | null = null;
  private key = '';
  private frame: MiniFrame | null = null;
  private at = { x: 0, z: 0 };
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

  /** 게임 좌표 → 그림 안의 CSS px(마지막으로 그린 틀 기준). 아직 그리지 못했으면 null */
  toPx(x: number, z: number): [number, number] | null {
    return this.frame ? miniToPx(this.frame, this.at.x, this.at.z, x, z) : null;
  }

  /** 한 번 그린다. 캔버스에 크기가 없으면(감춰져 있으면) 아무것도 하지 않고 false */
  render(now: MiniNow): boolean {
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
    const f = miniFrame(size);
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
    for (const l of placeLabels(cand, S, north.box)) {
      ctx.strokeStyle = C.halo;
      ctx.strokeText(l.name, l.x, l.y);
      ctx.fillStyle = C.ink;
      ctx.fillText(l.name, l.x, l.y);
    }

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
}
