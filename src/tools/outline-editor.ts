/**
 * 섬 윤곽 편집기(개발 도구). 개발 서버에서 /tools/outline-editor.html 로 연다. 배포 빌드에는 들어가지 않는다.
 * 실제 크기(m) 좌표로 섬 해안선, 봉우리, 모래톱을 그려 assets/terrain/*.outline.json 형식으로 저장한다.
 */
import sampleJson from '../../assets/terrain/practice-sea.outline.json';
import oldHandDrawnJson from '../../assets/terrain/old/ijak-handdrawn.outline.json';
import { validateOutline, type Island, type Outline, type Sandbar, type Vec2 } from '../world/outline';
import { bearingDir, nearestPierRoot, pierEnds, validatePlaces, type Places } from '../world/places';
import { heightAt } from '../world/terrain-gen';

type Sel =
  | { kind: 'island'; i: number; v?: number }
  | { kind: 'peak'; i: number; p: number }
  | { kind: 'bar'; i: number }
  | null;
type Drag =
  | { kind: 'pan'; sx: number; sy: number; cx: number; cz: number }
  | { kind: 'vertex'; i: number; v: number }
  | { kind: 'peak'; i: number; p: number }
  | { kind: 'bar'; i: number; dx: number; dz: number }
  | { kind: 'img'; sx: number; sy: number; ix: number; iz: number }
  | null;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('cv');
const g = cv.getContext('2d')!;

let o: Outline = structuredClone(sampleJson as Outline);
let sel: Sel = null;
let drag: Drag = null;
let mode: 'edit' | 'add-island' | 'add-peak' | 'img' = 'edit';
let draft: Vec2[] = [];
let view = { cx: 0, cz: 0, zoom: 0.1 };
let img: HTMLImageElement | null = null;
const imgPos = { x: 0, z: 0 };
let preview: { canvas: HTMLCanvasElement; size: number } | null = null;
let previewOn = false;
let dpr = 1;
/** 참고로 겹쳐 보는 장소 파일(읽기 전용). 숫자는 파일에서 직접 고친다. */
let places: Places | null = null;
/** 비교용으로 겹쳐 보는 다른 윤곽(읽기 전용, 점선). 옛 손그림 윤곽과 새 윤곽을 함께 보며 다듬을 때 쓴다. */
let ghost: { label: string; outline: Outline } | null = null;

const W = () => cv.clientWidth;
const H = () => cv.clientHeight;
const toScreen = (x: number, z: number): [number, number] => [W() / 2 + (x - view.cx) * view.zoom, H() / 2 + (z - view.cz) * view.zoom];
const toWorld = (sx: number, sy: number): [number, number] => [view.cx + (sx - W() / 2) / view.zoom, view.cz + (sy - H() / 2) / view.zoom];
const round1 = (v: number) => Math.round(v * 10) / 10;

function fit(): void {
  view = { cx: 0, cz: 0, zoom: (Math.min(W(), H()) * 0.9) / o.size };
}

function resize(): void {
  dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(W() * dpr);
  cv.height = Math.round(H() * dpr);
  draw();
}

function islandFill(i: number): string {
  return sel?.kind === 'island' && sel.i === i ? 'rgba(120,180,110,.55)' : 'rgba(110,160,100,.4)';
}

function draw(): void {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#0b4552';
  g.fillRect(0, 0, W(), H());
  // 참고 그림
  if (img) {
    const wM = Number($<HTMLInputElement>('imgW').value) || o.size;
    const hM = (wM * img.naturalHeight) / img.naturalWidth;
    const [x0, y0] = toScreen(imgPos.x - wM / 2, imgPos.z - hM / 2);
    g.globalAlpha = Number($<HTMLInputElement>('imgA').value);
    g.drawImage(img, x0, y0, wM * view.zoom, hM * view.zoom);
    g.globalAlpha = 1;
  }
  // 높이 미리보기
  if (previewOn && preview) {
    const [x0, y0] = toScreen(-o.size / 2, -o.size / 2);
    g.globalAlpha = 0.75;
    g.imageSmoothingEnabled = true;
    g.drawImage(preview.canvas, x0, y0, o.size * view.zoom, o.size * view.zoom);
    g.globalAlpha = 1;
  }
  // 1 km 격자와 권역 테두리
  g.strokeStyle = 'rgba(255,255,255,.08)';
  g.lineWidth = 1;
  const half = o.size / 2;
  for (let v = -Math.floor(half / 1000) * 1000; v <= half; v += 1000) {
    let [a, b] = toScreen(v, -half);
    let [c, d] = toScreen(v, half);
    g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke();
    [a, b] = toScreen(-half, v);
    [c, d] = toScreen(half, v);
    g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke();
  }
  g.strokeStyle = 'rgba(243,221,176,.6)';
  const [rx0, ry0] = toScreen(-half, -half);
  g.strokeRect(rx0, ry0, o.size * view.zoom, o.size * view.zoom);
  // 모래톱
  o.sandbars.forEach((b, i) => {
    const [sx, sy] = toScreen(b.cx, b.cz);
    g.save();
    g.translate(sx, sy);
    g.rotate((b.rotDeg * Math.PI) / 180);
    g.beginPath();
    g.ellipse(0, 0, b.rx * view.zoom, b.rz * view.zoom, 0, 0, Math.PI * 2);
    g.fillStyle = 'rgba(243,221,176,.25)';
    g.fill();
    g.strokeStyle = sel?.kind === 'bar' && sel.i === i ? '#ff6a3d' : 'rgba(243,221,176,.9)';
    g.setLineDash([6, 4]);
    g.stroke();
    g.setLineDash([]);
    g.restore();
    handle(sx, sy, sel?.kind === 'bar' && sel.i === i, 'square');
  });
  // 섬
  o.islands.forEach((isl, i) => {
    poly(isl.outline, islandFill(i), sel?.kind === 'island' && sel.i === i ? '#ff6a3d' : 'rgba(243,221,176,.9)');
    for (const [p, pk] of isl.peaks.entries()) {
      const [sx, sy] = toScreen(pk.x, pk.z);
      const on = sel?.kind === 'peak' && sel.i === i && sel.p === p;
      if (on) {
        g.strokeStyle = 'rgba(255,106,61,.6)';
        g.beginPath();
        g.arc(sx, sy, pk.radius * view.zoom, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = on ? '#ff6a3d' : '#2b5f2e';
      g.beginPath(); g.moveTo(sx, sy - 9); g.lineTo(sx - 7, sy + 5); g.lineTo(sx + 7, sy + 5); g.closePath(); g.fill();
      g.strokeStyle = '#fff8ea'; g.stroke();
    }
    if ((sel?.kind === 'island' || sel?.kind === 'peak') && sel.i === i) {
      isl.outline.forEach(([x, z], v) => {
        const [sx, sy] = toScreen(x, z);
        handle(sx, sy, sel?.kind === 'island' && sel.v === v, 'circle');
        const [nx, nz] = isl.outline[(v + 1) % isl.outline.length];
        const [mx, my] = toScreen((x + nx) / 2, (z + nz) / 2);
        g.fillStyle = 'rgba(255,248,234,.75)';
        g.font = '12px system-ui';
        g.fillText('+', mx - 3, my + 4);
      });
    }
  });
  drawGhost();
  // 그리는 중인 섬
  if (draft.length) {
    poly(draft, 'rgba(255,106,61,.2)', '#ff6a3d', draft.length < 3);
    for (const [x, z] of draft) handle(...toScreen(x, z), true, 'circle');
  }
  drawPlaces();
  // 축척 막대
  const bar = niceLen(120 / view.zoom);
  g.fillStyle = '#fff8ea';
  g.fillRect(16, H() - 24, bar * view.zoom, 3);
  g.font = '12px system-ui';
  g.fillText(bar >= 1000 ? `${bar / 1000} km` : `${bar} m`, 16, H() - 30);
  g.fillText('북 ↑', W() - 44, 22);
}

/** 겹쳐 보는 다른 윤곽: 섬은 점선 다각형, 모래톱은 점선 타원. 눌러도 고를 수 없다(비교만). */
function drawGhost(): void {
  if (!ghost) return;
  g.save();
  g.strokeStyle = '#ffb347';
  g.fillStyle = 'rgba(255,179,71,.08)';
  g.lineWidth = 1.5;
  g.setLineDash([7, 5]);
  for (const isl of ghost.outline.islands) {
    g.beginPath();
    isl.outline.forEach(([x, z], k) => {
      const [sx, sy] = toScreen(x, z);
      if (k) g.lineTo(sx, sy);
      else g.moveTo(sx, sy);
    });
    g.closePath();
    g.fill();
    g.stroke();
  }
  for (const b of ghost.outline.sandbars) {
    const [sx, sy] = toScreen(b.cx, b.cz);
    g.save();
    g.translate(sx, sy);
    g.rotate((b.rotDeg * Math.PI) / 180);
    g.beginPath();
    g.ellipse(0, 0, b.rx * view.zoom, b.rz * view.zoom, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
  g.setLineDash([]);
  g.fillStyle = '#ffd89b';
  g.font = '12px system-ui';
  for (const isl of ghost.outline.islands) {
    const xs = isl.outline.map((p) => p[0]);
    const zs = isl.outline.map((p) => p[1]);
    const [lx, ly] = toScreen((Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...zs));
    g.fillText(`(${ghost.label}) ${isl.name}`, lx - 30, ly - 6);
  }
  g.restore();
}

/** 장소 파일(<권역>.places.json)의 자리를 겹쳐 그린다: 출발점(삼각형), 선착장(굵은 선), 관측 지점(점과 바라보는 쪽), 이름표(글자). */
function drawPlaces(): void {
  if (!places) return;
  g.font = '12px system-ui';
  g.lineCap = 'round';
  for (const p of places.piers) {
    const e = pierEnds(p);
    const [a, b] = toScreen(e.x0, e.z0);
    const [c, d] = toScreen(e.x1, e.z1);
    g.strokeStyle = '#d9a35f';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(a, b);
    g.lineTo(c, d);
    g.stroke();
    g.lineWidth = 1;
    g.fillStyle = '#ffe3b3';
    g.fillText(p.name, c + 6, d - 4);
  }
  // 방파제(굵은 회색 선, 자리를 확인하기 전이면 점선), 등대(머리의 초록 점), 대합실(네모와 열린 앞면 쪽 짧은 선)
  for (const w of places.breakwaters ?? []) {
    const px = w.pts.map(([x, z]) => toScreen(x, z));
    g.lineJoin = 'round';
    g.lineCap = 'butt';
    g.setLineDash(w.p ? [8, 6] : []);
    g.strokeStyle = '#a8a89e';
    g.lineWidth = Math.max(5, 12 * view.zoom);
    g.beginPath();
    px.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    g.setLineDash([]);
    g.lineCap = 'round';
    g.lineWidth = 1;
    const [tx, ty] = px[0];
    g.fillStyle = '#e4e4da';
    g.fillText(`방파제 ${w.name}${w.p ? ' (확인 전)' : ''}`, tx + 8, ty - 8);
    if (w.light) {
      const [hx, hy] = px[px.length - 1];
      g.fillStyle = '#58d36b';
      g.strokeStyle = '#062a33';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(hx, hy, 6, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.lineWidth = 1;
    }
  }
  for (const v of places.shelters ?? []) {
    const [a, b] = toScreen(v.x, v.z);
    const [fx, fz] = bearingDir(v.dirDeg);
    g.setLineDash(v.p ? [3, 3] : []);
    g.fillStyle = 'rgba(255,240,200,.35)';
    g.strokeStyle = '#ffe3b3';
    g.lineWidth = 2;
    g.fillRect(a - 6, b - 6, 12, 12);
    g.strokeRect(a - 6, b - 6, 12, 12);
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(a + fx * 6, b + fz * 6);
    g.lineTo(a + fx * 15, b + fz * 15);
    g.stroke();
    g.lineWidth = 1;
    g.fillStyle = '#ffe3b3';
    g.fillText(`${v.name}${v.p ? ' (확인 전)' : ''}`, a + 10, b - 8);
  }
  for (const v of places.viewpoints) {
    const [a, b] = toScreen(v.x, v.z);
    const [c, d] = toScreen(v.lookX, v.lookZ);
    g.strokeStyle = 'rgba(255,248,234,.7)';
    g.setLineDash([3, 4]);
    g.beginPath();
    g.moveTo(a, b);
    g.lineTo(c, d);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = '#7fe3ff';
    g.strokeStyle = '#062a33';
    g.beginPath();
    g.arc(a, b, 6, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#c8f4ff';
    g.fillText(v.name, a + 9, b + 4);
  }
  const s = places.start;
  const [sx, sy] = toScreen(s.x, s.z);
  const [dx, dz] = bearingDir(s.heading);
  g.save();
  g.translate(sx, sy);
  g.rotate(Math.atan2(dz, dx) + Math.PI / 2);
  g.fillStyle = '#ff6a3d';
  g.strokeStyle = '#062a33';
  g.beginPath();
  g.moveTo(0, -11);
  g.lineTo(7, 8);
  g.lineTo(-7, 8);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
  g.fillStyle = '#ffd0bf';
  g.fillText('배 출발', sx + 10, sy + 4);
  g.fillStyle = 'rgba(243,221,176,.9)';
  for (const l of places.labels) {
    const [a, b] = toScreen(l.x, l.z);
    g.fillText(`「${l.name}」`, a - 18, b);
  }
  // 내리지 않는 구역: 윤곽 둘레(자주색 점선)와 거기서 margin(m)까지 뻗는 띠(아주 옅게)
  for (const q of places.noLanding ?? []) {
    g.save();
    g.lineJoin = 'round';
    g.beginPath();
    q.poly.forEach(([x, z], k) => {
      const [sx, sy] = toScreen(x, z);
      if (k) g.lineTo(sx, sy);
      else g.moveTo(sx, sy);
    });
    g.closePath();
    g.strokeStyle = 'rgba(220,120,255,.16)';
    g.lineWidth = Math.max(1, 2 * q.margin * view.zoom);
    g.stroke();
    g.strokeStyle = 'rgba(230,150,255,.95)';
    g.lineWidth = 1.5;
    g.setLineDash([4, 4]);
    g.stroke();
    g.restore();
    const xs = q.poly.map((p) => p[0]);
    const zs = q.poly.map((p) => p[1]);
    const [lx, ly] = toScreen((Math.min(...xs) + Math.max(...xs)) / 2, Math.max(...zs) + q.margin);
    g.fillStyle = '#f0c8ff';
    g.fillText(`${q.name}: 내리지 않음`, lx - 36, ly + 14);
  }
}

function poly(pts: Vec2[], fill: string, stroke: string, open = false): void {
  if (!pts.length) return;
  g.beginPath();
  pts.forEach(([x, z], k) => {
    const [sx, sy] = toScreen(x, z);
    if (k) g.lineTo(sx, sy);
    else g.moveTo(sx, sy);
  });
  if (!open) g.closePath();
  if (!open) {
    g.fillStyle = fill;
    g.fill();
  }
  g.strokeStyle = stroke;
  g.lineWidth = 1.5;
  g.stroke();
  g.lineWidth = 1;
}

function handle(sx: number, sy: number, on: boolean, shape: 'circle' | 'square'): void {
  g.fillStyle = on ? '#ff6a3d' : '#fff8ea';
  g.strokeStyle = '#062a33';
  g.beginPath();
  if (shape === 'circle') g.arc(sx, sy, 5, 0, Math.PI * 2);
  else g.rect(sx - 5, sy - 5, 10, 10);
  g.fill();
  g.stroke();
}

function niceLen(v: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const k of [1, 2, 5, 10]) if (k * p >= v) return k * p;
  return 10 * p;
}

/** 화면 좌표에서 집을 수 있는 것을 찾는다 */
function pick(sx: number, sy: number): Drag | { kind: 'insert'; i: number; v: number } | { kind: 'select-island'; i: number } | null {
  const near = (x: number, z: number, r = 9) => {
    const [a, b] = toScreen(x, z);
    return Math.hypot(a - sx, b - sy) <= r;
  };
  if (sel && (sel.kind === 'island' || sel.kind === 'peak')) {
    const isl = o.islands[sel.i];
    for (let v = 0; v < isl.outline.length; v++) if (near(...isl.outline[v])) return { kind: 'vertex', i: sel.i, v };
    for (let v = 0; v < isl.outline.length; v++) {
      const [x, z] = isl.outline[v];
      const [nx, nz] = isl.outline[(v + 1) % isl.outline.length];
      if (near((x + nx) / 2, (z + nz) / 2, 8)) return { kind: 'insert', i: sel.i, v };
    }
  }
  for (let i = 0; i < o.islands.length; i++)
    for (let p = 0; p < o.islands[i].peaks.length; p++) if (near(o.islands[i].peaks[p].x, o.islands[i].peaks[p].z, 10)) return { kind: 'peak', i, p };
  for (let i = 0; i < o.sandbars.length; i++) if (near(o.sandbars[i].cx, o.sandbars[i].cz, 10)) return { kind: 'bar', i, dx: 0, dz: 0 };
  const [wx, wz] = toWorld(sx, sy);
  for (let i = o.islands.length - 1; i >= 0; i--) if (inside(o.islands[i].outline, wx, wz)) return { kind: 'select-island', i };
  return null;
}

function inside(pts: Vec2[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function onDown(e: PointerEvent): void {
  cv.setPointerCapture(e.pointerId);
  const r = cv.getBoundingClientRect();
  const sx = e.clientX - r.left;
  const sy = e.clientY - r.top;
  const [wx, wz] = toWorld(sx, sy);
  if (mode === 'add-island') {
    draft.push([round1(wx), round1(wz)]);
    draw();
    return;
  }
  if (mode === 'add-peak') {
    const i = sel && sel.kind !== 'bar' ? sel.i : o.islands.findIndex((isl) => inside(isl.outline, wx, wz));
    if (i >= 0) {
      o.islands[i].peaks.push({ x: round1(wx), z: round1(wz), height: 40, radius: 500, power: 1.5 });
      sel = { kind: 'peak', i, p: o.islands[i].peaks.length - 1 };
      setMode('edit');
      changed();
    } else status('봉우리는 섬 안쪽을 눌러 넣습니다.');
    return;
  }
  if (mode === 'img') {
    drag = { kind: 'img', sx, sy, ix: imgPos.x, iz: imgPos.z };
    return;
  }
  const hit = pick(sx, sy);
  if (!hit) {
    drag = { kind: 'pan', sx, sy, cx: view.cx, cz: view.cz };
    return;
  }
  if (hit.kind === 'insert') {
    const isl = o.islands[hit.i];
    const [x, z] = isl.outline[hit.v];
    const [nx, nz] = isl.outline[(hit.v + 1) % isl.outline.length];
    isl.outline.splice(hit.v + 1, 0, [round1((x + nx) / 2), round1((z + nz) / 2)]);
    sel = { kind: 'island', i: hit.i, v: hit.v + 1 };
    drag = { kind: 'vertex', i: hit.i, v: hit.v + 1 };
    changed();
    return;
  }
  if (hit.kind === 'select-island') {
    sel = { kind: 'island', i: hit.i };
    drag = { kind: 'pan', sx, sy, cx: view.cx, cz: view.cz };
    refreshPanel();
    draw();
    return;
  }
  if (hit.kind === 'vertex') sel = { kind: 'island', i: hit.i, v: hit.v };
  if (hit.kind === 'peak') sel = { kind: 'peak', i: hit.i, p: hit.p };
  if (hit.kind === 'bar') {
    sel = { kind: 'bar', i: hit.i };
    hit.dx = o.sandbars[hit.i].cx - wx;
    hit.dz = o.sandbars[hit.i].cz - wz;
  }
  drag = hit as Drag;
  refreshPanel();
  draw();
}

function onMove(e: PointerEvent): void {
  const r = cv.getBoundingClientRect();
  const sx = e.clientX - r.left;
  const sy = e.clientY - r.top;
  const [wx, wz] = toWorld(sx, sy);
  // 마우스 자리(실제 m). 장소 파일의 x, z를 고칠 때 이 숫자를 읽는다. 위도·경도로 바꾸어 보여 주지 않는다.
  // 장소 파일을 겹쳐 둔 때에는 가장 가까운 선착장 뿌리에서 본 방위(북 0, 동 90)와 거리도 보여 준다(방파제 점을 잡을 때 쓴다).
  const root = places ? nearestPierRoot(places.piers, wx, wz) : null;
  const rootText = root ? ` · ${root.name} 뿌리에서 방위 ${Math.round(root.deg) % 360}도 · 거리 ${Math.round(root.dist)} m` : '';
  $('mpos').textContent = `마우스 자리(m)  x ${Math.round(wx)} (동쪽 +) · z ${Math.round(wz)} (남쪽 +)${rootText}`;
  if (!drag) return;
  switch (drag.kind) {
    case 'pan':
      view.cx = drag.cx - (sx - drag.sx) / view.zoom;
      view.cz = drag.cz - (sy - drag.sy) / view.zoom;
      break;
    case 'img':
      imgPos.x = drag.ix + (sx - drag.sx) / view.zoom;
      imgPos.z = drag.iz + (sy - drag.sy) / view.zoom;
      break;
    case 'vertex':
      o.islands[drag.i].outline[drag.v] = [round1(wx), round1(wz)];
      break;
    case 'peak': {
      const pk = o.islands[drag.i].peaks[drag.p];
      pk.x = round1(wx);
      pk.z = round1(wz);
      break;
    }
    case 'bar':
      o.sandbars[drag.i].cx = round1(wx + drag.dx);
      o.sandbars[drag.i].cz = round1(wz + drag.dz);
      break;
  }
  draw();
}

function onUp(): void {
  const was = drag?.kind;
  drag = null;
  if (was && was !== 'pan' && was !== 'img') changed();
}

function onWheel(e: WheelEvent): void {
  e.preventDefault();
  const r = cv.getBoundingClientRect();
  const sx = e.clientX - r.left;
  const sy = e.clientY - r.top;
  const [wx, wz] = toWorld(sx, sy);
  view.zoom = Math.min(5, Math.max(0.005, view.zoom * Math.exp(-e.deltaY * 0.0015)));
  view.cx = wx - (sx - W() / 2) / view.zoom;
  view.cz = wz - (sy - H() / 2) / view.zoom;
  draw();
}

function finishDraft(): void {
  if (draft.length < 3) {
    status('섬은 점이 3개 이상이어야 합니다.');
    return;
  }
  const id = uniqueId('island');
  const isl: Island = { id, name: `새 섬 ${o.islands.length + 1}`, outline: draft, beachTop: 2.2, beachWidth: 420, coastRise: 60, roughness: 0.18, peaks: [] };
  o.islands.push(isl);
  draft = [];
  sel = { kind: 'island', i: o.islands.length - 1 };
  setMode('edit');
  changed();
}

function uniqueId(base: string): string {
  const ids = new Set([...o.islands.map((x) => x.id), ...o.sandbars.map((x) => x.id)]);
  let k = 1;
  while (ids.has(`${base}-${k}`)) k++;
  return `${base}-${k}`;
}

function setMode(m: typeof mode): void {
  mode = m;
  $('bAddIsl').classList.toggle('on', m === 'add-island');
  $('bAddPeak').classList.toggle('on', m === 'add-peak');
  $('bImgMove').classList.toggle('on', m === 'img');
  $<HTMLButtonElement>('bDone').disabled = m !== 'add-island';
  if (m === 'add-island') status('바다를 눌러 해안선 점을 차례로 찍으세요. 두 번 누르거나 완료를 누르면 끝납니다.');
  if (m === 'add-peak') status('봉우리를 넣을 섬 안쪽을 누르세요.');
}

function deleteSelected(): void {
  if (!sel) return;
  if (sel.kind === 'island' && sel.v !== undefined) {
    const isl = o.islands[sel.i];
    if (isl.outline.length <= 3) return status('섬의 점은 3개보다 적어질 수 없습니다. 섬을 지우려면 점을 고르지 말고 섬을 고르세요.');
    isl.outline.splice(sel.v, 1);
    sel = { kind: 'island', i: sel.i };
  } else if (sel.kind === 'island') {
    o.islands.splice(sel.i, 1);
    sel = null;
  } else if (sel.kind === 'peak') {
    o.islands[sel.i].peaks.splice(sel.p, 1);
    sel = { kind: 'island', i: sel.i };
  } else if (sel.kind === 'bar') {
    o.sandbars.splice(sel.i, 1);
    sel = null;
  }
  changed();
}

function numField(label: string, value: number, step: number, set: (v: number) => void): HTMLElement {
  const l = document.createElement('label');
  l.textContent = label;
  const inp = document.createElement('input');
  inp.type = 'number';
  inp.step = String(step);
  inp.value = String(value);
  inp.addEventListener('change', () => {
    const v = Number(inp.value);
    if (Number.isFinite(v)) {
      set(v);
      changed();
    }
  });
  l.appendChild(inp);
  return l;
}

function textField(label: string, value: string, set: (v: string) => void): HTMLElement {
  const l = document.createElement('label');
  l.textContent = label;
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.value = value;
  inp.addEventListener('change', () => {
    set(inp.value.trim());
    changed();
  });
  l.appendChild(inp);
  return l;
}

function refreshPanel(): void {
  $<HTMLInputElement>('rName').value = o.name;
  $<HTMLInputElement>('rSize').value = String(o.size);
  const list = $('list');
  list.replaceChildren();
  o.islands.forEach((isl, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `섬 · ${isl.name} (점 ${isl.outline.length}, 봉우리 ${isl.peaks.length})`;
    b.classList.toggle('sel', (sel?.kind === 'island' || sel?.kind === 'peak') && sel.i === i);
    b.addEventListener('click', () => {
      sel = { kind: 'island', i };
      refreshPanel();
      draw();
    });
    list.appendChild(b);
  });
  o.sandbars.forEach((sb, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `모래톱 · ${sb.name} (꼭대기 ${sb.crest} m)`;
    b.classList.toggle('sel', sel?.kind === 'bar' && sel.i === i);
    b.addEventListener('click', () => {
      sel = { kind: 'bar', i };
      refreshPanel();
      draw();
    });
    list.appendChild(b);
  });
  const props = $('props');
  props.replaceChildren();
  if (sel?.kind === 'island') {
    const isl = o.islands[sel.i];
    props.append(
      textField('이름', isl.name, (v) => (isl.name = v)),
      numField('해변 높이(m)', isl.beachTop ?? 2.2, 0.1, (v) => (isl.beachTop = v)),
      numField('해변 너비(m)', isl.beachWidth ?? 420, 10, (v) => (isl.beachWidth = v)),
      numField('울퉁불퉁(0~0.5)', isl.roughness ?? 0.18, 0.01, (v) => (isl.roughness = v)),
      numField('안쪽 평지(m, 0~30)', isl.inland ?? 0, 0.5, (v) => (isl.inland = v)),
    );
  } else if (sel?.kind === 'peak') {
    const pk = o.islands[sel.i].peaks[sel.p];
    props.append(
      numField('봉우리 높이(m)', pk.height, 1, (v) => (pk.height = v)),
      numField('퍼지는 반지름(m)', pk.radius, 10, (v) => (pk.radius = v)),
      numField('모양(1.5 기본)', pk.power ?? 1.5, 0.1, (v) => (pk.power = v)),
    );
  } else if (sel?.kind === 'bar') {
    const sb: Sandbar = o.sandbars[sel.i];
    props.append(
      textField('이름', sb.name, (v) => (sb.name = v)),
      numField('긴 반지름(m)', sb.rx, 10, (v) => (sb.rx = v)),
      numField('짧은 반지름(m)', sb.rz, 10, (v) => (sb.rz = v)),
      numField('회전(도)', sb.rotDeg, 1, (v) => (sb.rotDeg = v)),
      numField('꼭대기 높이(m)', sb.crest, 0.1, (v) => (sb.crest = v)),
      numField('가장자리 높이(m)', sb.edge, 0.1, (v) => (sb.edge = v)),
      numField('가장자리 울퉁불퉁(0~0.3)', sb.edgeNoise ?? 0, 0.01, (v) => (sb.edgeNoise = v)),
    );
  } else {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = '목록이나 그림에서 고르세요.';
    props.appendChild(p);
  }
}

function status(msg: string): void {
  $('status').textContent = msg;
}

let previewTimer = 0;
function changed(): void {
  refreshPanel();
  const errs = validateOutline(o);
  status(errs.length ? '고칠 것:\n- ' + errs.join('\n- ') : `문제 없음 · 섬 ${o.islands.length}개, 모래톱 ${o.sandbars.length}개`);
  if (previewOn) {
    clearTimeout(previewTimer);
    previewTimer = window.setTimeout(buildPreview, 250);
  }
  draw();
}

/** 160×160으로 높이를 계산해 색으로 칠한다(깊은 물 → 얕은 물 → 모래 → 풀 → 숲). */
function buildPreview(): void {
  const N = 160;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const cg = c.getContext('2d')!;
  const id = cg.createImageData(N, N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = -o.size / 2 + ((i + 0.5) * o.size) / N;
      const z = -o.size / 2 + ((j + 0.5) * o.size) / N;
      const h = heightAt(o, x, z);
      const col = h < -6 ? [20, 70, 110] : h < -2 ? [40, 120, 150] : h < 0 ? [110, 170, 170] : h < 3 ? [235, 210, 160] : h < 20 ? [120, 160, 90] : [60, 110, 60];
      const k = (j * N + i) * 4;
      id.data[k] = col[0];
      id.data[k + 1] = col[1];
      id.data[k + 2] = col[2];
      id.data[k + 3] = 255;
    }
  cg.putImageData(id, 0, 0);
  preview = { canvas: c, size: o.size };
  draw();
}

function download(): void {
  const errs = validateOutline(o);
  if (errs.length) return status('저장 전에 고칠 것:\n- ' + errs.join('\n- '));
  const blob = new Blob([JSON.stringify(o, null, 1) + '\n'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(o.name || 'outline').replace(/[^\p{L}\p{N}_-]+/gu, '-')}.outline.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  status('저장했습니다. 내려받은 파일을 assets/terrain/ 폴더로 옮긴 뒤 높이 지형을 만드세요.');
}

function load(next: Outline): void {
  const errs = validateOutline(next);
  if (errs.length) return status('열 수 없습니다:\n- ' + errs.join('\n- '));
  o = next;
  sel = null;
  draft = [];
  fit();
  changed();
}

function wire(): void {
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp);
  cv.addEventListener('wheel', onWheel, { passive: false });
  cv.addEventListener('dblclick', () => {
    if (mode === 'add-island') {
      draft.pop(); // 두 번 누를 때 생긴 마지막 점 하나를 뺀다
      finishDraft();
    }
  });
  addEventListener('keydown', (e) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && !(e.target instanceof HTMLInputElement)) deleteSelected();
    if (e.key === 'Escape') {
      draft = [];
      setMode('edit');
      draw();
    }
  });
  addEventListener('resize', resize);
  $('bNew').addEventListener('click', () =>
    load({ format: 'iiv-outline', version: 1, name: '새 권역', size: 10000, seabed: { depth: -9.2, noise: 1.1, noiseScale: 1100 }, islands: [], sandbars: [], notes: '' }),
  );
  $('bSample').addEventListener('click', () => load(structuredClone(sampleJson as Outline)));
  $('bOpen').addEventListener('click', () => $('fOpen').click());
  $<HTMLInputElement>('fOpen').addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      load(JSON.parse(await f.text()) as Outline);
    } catch {
      status('JSON 파일을 읽지 못했습니다.');
    }
  });
  $('bSave').addEventListener('click', download);
  $('bPlaces').addEventListener('click', () => $('fPlaces').click());
  $<HTMLInputElement>('fPlaces').addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      const j: unknown = JSON.parse(await f.text());
      const errs = validatePlaces(j, { size: o.size });
      if (errs.length) return status('장소 파일에 고칠 것이 있습니다:\n- ' + errs.join('\n- '));
      places = j as Places;
      const bws = places.breakwaters ?? [];
      const shs = places.shelters ?? [];
      const draftCount = bws.filter((q) => q.p).length + shs.filter((q) => q.p).length;
      status(
        `장소 파일을 겹쳐 봅니다: 선착장 ${places.piers.length}, 관측 지점 ${places.viewpoints.length}, 이름표 ${places.labels.length}, 내리지 않는 구역 ${places.noLanding?.length ?? 0}, ` +
          `방파제 ${bws.length}, 등대 ${bws.filter((q) => q.light).length}, 대합실 ${shs.length}` +
          (draftCount ? `, 확인 전(점선) ${draftCount}` : '') +
          '. 숫자는 파일에서 고치세요.',
      );
      draw();
    } catch {
      status('장소 파일(JSON)을 읽지 못했습니다.');
    }
  });
  $('bPlacesClear').addEventListener('click', () => {
    places = null;
    draw();
  });
  $('bGhostOld').addEventListener('click', () => {
    ghost = { label: '옛 손그림', outline: structuredClone(oldHandDrawnJson as Outline) };
    status('옛 손그림 윤곽을 점선(주황)으로 겹쳐 봅니다. 비교만 할 수 있고 저장되지 않습니다.');
    draw();
  });
  $('bGhost').addEventListener('click', () => $('fGhost').click());
  $<HTMLInputElement>('fGhost').addEventListener('change', async (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    try {
      const j = JSON.parse(await f.text()) as Outline;
      const errs = validateOutline(j);
      if (errs.length) return status('겹칠 윤곽 파일에 고칠 것이 있습니다:\n- ' + errs.join('\n- '));
      ghost = { label: f.name.replace(/\.outline\.json$|\.json$/i, ''), outline: j };
      status(`${f.name}을(를) 점선(주황)으로 겹쳐 봅니다. 비교만 할 수 있고 저장되지 않습니다.`);
      draw();
    } catch {
      status('겹칠 윤곽 파일(JSON)을 읽지 못했습니다.');
    }
    input.value = '';
  });
  $('bGhostClear').addEventListener('click', () => {
    ghost = null;
    draw();
  });
  $('bImg').addEventListener('click', () => $('fImg').click());
  $<HTMLInputElement>('fImg').addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const im = new Image();
    im.onload = () => {
      img = im;
      draw();
    };
    im.src = URL.createObjectURL(f);
  });
  // 지형 밑그림: geo:terrain이 만든 preview.png는 상자 한 변이 곧 윤곽의 한 변이라, 폭과 자리가 저절로 맞는다.
  $('bTerrainImg').addEventListener('click', () => $('fTerrainImg').click());
  $<HTMLInputElement>('fTerrainImg').addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    const im = new Image();
    im.onload = () => {
      img = im;
      imgPos.x = 0;
      imgPos.z = 0;
      $<HTMLInputElement>('imgW').value = String(o.size);
      $<HTMLInputElement>('imgA').value = '0.6';
      status(`지형 밑그림을 깔았습니다(폭 ${o.size} m, 가운데가 권역 원점). 이 그림은 저장되지 않습니다. 윤곽 한 변이 상자 한 변과 다르면 맞지 않으니 확인하세요.`);
      draw();
    };
    im.onerror = () => status('그림을 읽지 못했습니다. geo:terrain이 만든 preview.png를 고르세요.');
    im.src = URL.createObjectURL(f);
    input.value = '';
  });
  $('bImgMove').addEventListener('click', () => setMode(mode === 'img' ? 'edit' : 'img'));
  $('bImgClear').addEventListener('click', () => {
    img = null;
    draw();
  });
  $('imgW').addEventListener('input', draw);
  $('imgA').addEventListener('input', draw);
  $<HTMLInputElement>('rName').addEventListener('change', (e) => {
    o.name = (e.target as HTMLInputElement).value.trim();
    changed();
  });
  $<HTMLInputElement>('rSize').addEventListener('change', (e) => {
    o.size = Number((e.target as HTMLInputElement).value);
    changed();
  });
  $('bAddIsl').addEventListener('click', () => {
    draft = [];
    setMode(mode === 'add-island' ? 'edit' : 'add-island');
    draw();
  });
  $('bDone').addEventListener('click', finishDraft);
  $('bAddPeak').addEventListener('click', () => setMode(mode === 'add-peak' ? 'edit' : 'add-peak'));
  $('bAddBar').addEventListener('click', () => {
    o.sandbars.push({ id: uniqueId('sandbar'), name: `새 모래톱 ${o.sandbars.length + 1}`, cx: round1(view.cx), cz: round1(view.cz), rx: 900, rz: 300, rotDeg: 0, crest: -2, edge: -4.4, outer: -9.4, falloff: 0.7, noise: 0.1 });
    sel = { kind: 'bar', i: o.sandbars.length - 1 };
    changed();
  });
  $('bDel').addEventListener('click', deleteSelected);
  $('bPreview').addEventListener('click', () => {
    previewOn = !previewOn;
    $('bPreview').classList.toggle('on', previewOn);
    if (previewOn) buildPreview();
    else draw();
  });
}

wire();
resize();
fit();
changed();
