import type { ClearSpace } from './sailing-sight';
import * as THREE from 'three';
import { HARBOR } from '../world/harbor';
import { seaFogLabelOpacity, type FogRange } from '../fog/weather';

export interface LabelSpec {
  name: string;
  /** 게임 좌표 */
  x: number;
  y: number;
  z: number;
  /** 'island' 섬 이름, 'bar' 모래톱 이름, 'place' 대합실 같은 가까이서만 보이는 장소 이름 */
  kind?: 'island' | 'bar' | 'place';
}

/** 이름표가 보이는 정도(0~1). 가까우면 흐려지고(near 안쪽에서 0), 아주 멀어도 흐려진다. */
export const LABEL_FADE = { nearOut: 110, nearIn: 300, farIn: 1500, farOut: 2100 } as const;

/** 장소 이름표(대합실)가 보이는 정도. 섬 이름표와 반대로 가까이서만 보인다: 4 m 안에서는 숨고, 9~60 m에서 또렷하고, 90 m 밖에서는 숨는다(항구 상세 설계서 6-6). */
export const PLACE_FADE = { nearOut: 4, nearIn: 9, farIn: 60, farOut: 90 } as const;
/** 대합실 이름표는 지붕 위로 이만큼(m) 띄운다 */
export const PLACE_LIFT = 0.6;

/** 항구 계획의 대합실마다 장소 이름표 한 장(자리는 지붕 위 0.6 m). 글은 장소 파일의 `shelters[].name` */
export function shelterLabelSpecs(shelters: readonly { name: string; x: number; z: number; floorY: number }[]): LabelSpec[] {
  return shelters.map((s) => ({ name: s.name, x: s.x, y: s.floorY + HARBOR.SHELTER_H + PLACE_LIFT, z: s.z, kind: 'place' as const }));
}

export type LabelFogRange = FogRange & { strength: number };

export function labelOpacity(dist: number, f: { nearOut: number; nearIn: number; farIn: number; farOut: number } = LABEL_FADE, fog?: LabelFogRange): number {
  const up = Math.min(1, Math.max(0, (dist - f.nearOut) / (f.nearIn - f.nearOut)));
  const down = Math.min(1, Math.max(0, (f.farOut - dist) / (f.farOut - f.farIn)));
  const base = Math.min(up, down);
  return fog ? base * seaFogLabelOpacity(dist, fog.near, fog.far, fog.strength) : base;
}

/**
 * 섬 이름표: 화면 위 글자(HTML)다. 3D 글자 모양은 쓰지 않는다.
 * 매 프레임 자리와 투명도만 바꾼다(transform, opacity만 건드려 다시 배치하지 않는다).
 */
export class IslandLabels {
  private items: { el: HTMLElement; pos: THREE.Vector3; fade: { nearOut: number; nearIn: number; farIn: number; farOut: number } }[] = [];
  private readonly v = new THREE.Vector3();

  constructor(private readonly root: HTMLElement) {}

  set(specs: LabelSpec[]): void {
    this.root.replaceChildren();
    this.items = specs.map((s) => {
      const el = document.createElement('div');
      el.className = s.kind === 'place' ? 'placeLabel' : 'islandLabel' + (s.kind === 'bar' ? ' bar' : '');
      el.textContent = s.name;
      this.root.appendChild(el);
      return { el, pos: new THREE.Vector3(s.x, s.y, s.z), fade: s.kind === 'place' ? PLACE_FADE : LABEL_FADE };
    });
  }

  /** 섬과 모래톱 이름표의 수(장소 이름표는 세지 않는다) */
  get count(): number {
    return this.items.filter((it) => it.fade === LABEL_FADE).length;
  }

  /** 장소 이름표(대합실)의 수 */
  get placeCount(): number {
    return this.items.filter((it) => it.fade === PLACE_FADE).length;
  }

  update(camera: THREE.Camera, w: number, h: number, clear?: readonly ClearSpace[], fog?: LabelFogRange): void {
    for (const it of this.items) {
      const d = camera.position.distanceTo(it.pos);
      this.v.copy(it.pos).project(camera);
      const behind = this.v.z > 1 || this.v.z < -1;
      const op = behind ? 0 : labelOpacity(d, it.fade, fog);
      it.el.style.opacity = op < 0.02 ? '0' : op.toFixed(2);
      if (op < 0.02) continue;
      const x=(this.v.x*.5+.5)*w;
      let y=(-this.v.y*.5+.5)*h;
      if (clear?.some(p=>Math.abs(x-p.x)<(p.caption?146:84) && Math.abs(y-p.y)<34)) {
        const above = Math.min(...clear.map(p=>p.y))-40;
        y = above>24 ? above : Math.max(...clear.map(p=>p.y))+40;
      }
      it.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    }
  }
}
