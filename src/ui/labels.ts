import * as THREE from 'three';

export interface LabelSpec {
  name: string;
  /** 게임 좌표 */
  x: number;
  y: number;
  z: number;
  kind?: 'island' | 'bar';
}

/** 이름표가 보이는 정도(0~1). 가까우면 흐려지고(near 안쪽에서 0), 아주 멀어도 흐려진다. */
export const LABEL_FADE = { nearOut: 110, nearIn: 300, farIn: 1500, farOut: 2100 } as const;

export function labelOpacity(dist: number, f = LABEL_FADE): number {
  const up = Math.min(1, Math.max(0, (dist - f.nearOut) / (f.nearIn - f.nearOut)));
  const down = Math.min(1, Math.max(0, (f.farOut - dist) / (f.farOut - f.farIn)));
  return Math.min(up, down);
}

/**
 * 섬 이름표: 화면 위 글자(HTML)다. 3D 글자 모양은 쓰지 않는다.
 * 매 프레임 자리와 투명도만 바꾼다(transform, opacity만 건드려 다시 배치하지 않는다).
 */
export class IslandLabels {
  private items: { el: HTMLElement; pos: THREE.Vector3 }[] = [];
  private readonly v = new THREE.Vector3();

  constructor(private readonly root: HTMLElement) {}

  set(specs: LabelSpec[]): void {
    this.root.replaceChildren();
    this.items = specs.map((s) => {
      const el = document.createElement('div');
      el.className = 'islandLabel' + (s.kind === 'bar' ? ' bar' : '');
      el.textContent = s.name;
      this.root.appendChild(el);
      return { el, pos: new THREE.Vector3(s.x, s.y, s.z) };
    });
  }

  get count(): number {
    return this.items.length;
  }

  update(camera: THREE.Camera, w: number, h: number): void {
    for (const it of this.items) {
      const d = camera.position.distanceTo(it.pos);
      this.v.copy(it.pos).project(camera);
      const behind = this.v.z > 1 || this.v.z < -1;
      const op = behind ? 0 : labelOpacity(d);
      it.el.style.opacity = op < 0.02 ? '0' : op.toFixed(2);
      if (op >= 0.02) it.el.style.transform = `translate(${((this.v.x * 0.5 + 0.5) * w).toFixed(1)}px,${((-this.v.y * 0.5 + 0.5) * h).toFixed(1)}px) translate(-50%,-50%)`;
    }
  }
}
