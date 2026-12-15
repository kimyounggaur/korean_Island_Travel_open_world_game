/**
 * 해도 시트: 장소 파일(게임 좌표)과 지형에서 해도 자료를 만들고, 시트 안의 글(물 높이, 색 설명, 관측 지점 목록)을 채운다.
 * 그리기는 src/ui/sea-map.ts가 한다. 글은 이 파일(MAPT)에 모아 둔다.
 */
import { bearingDir, type Places } from '../world/places';
import { esc } from './html';
import { CELL, SeaMapUi, cellCss, mapBounds, type Cell, type MapNow, type MapSpec, type XZ } from './sea-map';
import { MAP_T } from './texts';

export const MAPT = {
  now: (lv: number, rt: number): string => MAP_T.now(fmtLevel(lv), rt),
  hint: MAP_T.hint,
  spotsTitle: MAP_T.spotsTitle,
  note: MAP_T.note,
  legend: [
    { cls: CELL.land, label: MAP_T.legend.land },
    { cls: CELL.sand, label: MAP_T.legend.sand },
    { cls: CELL.shoal, label: MAP_T.legend.shoal },
    { cls: CELL.mid, label: MAP_T.legend.mid },
    { cls: CELL.deep, label: MAP_T.legend.deep },
  ] as { cls: Cell; label: string }[],
} as const;

/** +1.2, −3.4처럼 부호를 붙인 소수 한 자리(음수는 '−') */
export function fmtLevel(lv: number): string {
  const v = Math.round(lv * 10) / 10;
  return v < 0 ? `−${Math.abs(v).toFixed(1)}` : `+${v.toFixed(1)}`;
}

/** 모래톱 메타(게임 좌표)와 장소 파일(게임 좌표)로 해도 자료를 만든다. 장소 파일이 없으면 지형 가운데 일대만 보인다. */
export function buildMapSpec(gp: Places | null, bars: { id: string; name: string; x: number; z: number }[], size: number): MapSpec {
  const pts: XZ[] = [];
  const labels = (gp?.labels ?? []).map((l) => ({ name: l.name, x: l.x, z: l.z, kind: l.kind === 'bar' ? ('bar' as const) : ('island' as const) }));
  const piers = (gp?.piers ?? []).map((p) => {
    const [dx, dz] = bearingDir(p.dirDeg);
    return { x0: p.x, z0: p.z, x1: p.x + dx * p.len, z1: p.z + dz * p.len };
  });
  const spots = (gp?.viewpoints ?? []).map((v) => ({ id: v.id, name: v.name, x: v.x, z: v.z }));
  for (const c of gp?.cards ?? []) for (const q of c.poly) pts.push(q);
  for (const l of labels) pts.push([l.x, l.z]);
  for (const p of piers) pts.push([p.x0, p.z0], [p.x1, p.z1]);
  for (const s of spots) pts.push([s.x, s.z]);
  for (const b of bars) pts.push([b.x, b.z]);
  // 자료가 없으면 지형 가운데 60%를 보인다
  const raw = pts.length ? mapBounds(pts) : { x0: -size * 0.3, x1: size * 0.3, z0: -size * 0.3, z1: size * 0.3 };
  // 지형 밖은 그릴 높이가 없으므로 권역(가운데에서 ±size/2) 안으로 자른다
  const half = size / 2;
  const bounds = { x0: Math.max(-half, raw.x0), x1: Math.min(half, raw.x1), z0: Math.max(-half, raw.z0), z1: Math.min(half, raw.z1) };
  return { bounds, labels, piers, spots, bars };
}

export interface MapEls {
  canvas: HTMLCanvasElement;
  now: HTMLElement;
  legend: HTMLElement;
  spots: HTMLElement;
  note: HTMLElement;
}

export class MapSheet {
  private readonly ui: SeaMapUi;

  constructor(
    private readonly els: MapEls,
    readonly spec: MapSpec,
    heightAt: (x: number, z: number) => number,
  ) {
    this.ui = new SeaMapUi(els.canvas, spec, heightAt);
    els.legend.innerHTML = MAPT.legend.map((l) => `<li><i style="background:${cellCss(l.cls)}"></i>${esc(l.label)}</li>`).join('');
    els.spots.innerHTML = spec.spots.length ? spec.spots.map((s) => `<li>${esc(s.name)}</li>`).join('') : '';
    els.spots.hidden = spec.spots.length === 0;
    els.note.textContent = `${MAPT.hint} ${MAPT.note}`;
  }

  /** 시트가 열려 있을 때 불러 그린다 */
  refresh(now: MapNow, rt: number): void {
    this.els.now.textContent = MAPT.now(now.lv, rt);
    this.ui.render(now);
  }

  /** 게임 좌표 → 캔버스 안 CSS 픽셀(시험용) */
  toPx(x: number, z: number): XZ {
    return this.ui.toPx(x, z);
  }
}
