import * as THREE from 'three';
import type { Heightfield } from '../world/heightfield';

/** 수심 변화가 있는 해안은 원본 격자를 전부 쓴다. 먼바다 바닥만 8칸씩 합친다.
 * 두 밀도가 만날 때는 경계의 점을 하나도 빼지 않아 틈이 나지 않는다. */
export function coastalGrid(hf: Heightfield): THREE.BufferGeometry {
  const { n, size, data } = hf;
  const block = 8, width = Math.ceil((n - 1) / block);
  const full = new Uint8Array(width * width);
  for (let row = 0; row < width; row++) {
    for (let col = 0; col < width; col++) {
      const x = col * block, z = row * block, k = row * width + col;
      if (x + block >= n || z + block >= n) full[k] = 1;
      for (let j = 0; !full[k] && j <= block; j++) {
        for (let i = 0; i <= block; i++) {
          if (data[(z+j)*n+x+i] > -7.8) { full[k] = 1; break; }
        }
      }
    }
  }
  const map = new Int32Array(n*n).fill(-1);
  const pos: number[] = [], indices: number[] = [];
  function vertex(x: number, z: number) {
    const k = z*n+x;
    if (map[k] < 0) {
      map[k] = pos.length/3;
      pos.push((x/(n-1)-.5)*size, data[k], (z/(n-1)-.5)*size);
    }
    return map[k];
  }
  function square(x:number,z:number,len:number) {
    const a=vertex(x,z), b=vertex(x+len,z), c=vertex(x,z+len), d=vertex(x+len,z+len);
    indices.push(a,c,b, b,c,d);
  }
  for (let row=0; row<width; row++) for (let col=0; col<width; col++) {
    const x=col*block, z=row*block, k=row*width+col;
    if (full[k]) {
      for (let j=z; j<Math.min(z+block,n-1); j++)
        for (let i=x; i<Math.min(x+block,n-1); i++) square(i,j,1);
      continue;
    }
    const left=col>0 && full[k-1], right=col+1<width && full[k+1];
    const top=row>0 && full[k-width], bottom=row+1<width && full[k+width];
    if (!(left || right || top || bottom)) {
      square(x,z,block);
      continue;
    }
    const mid=vertex(x+block/2,z+block/2);
    let prev=vertex(x,z);
    const edge=(u:number,v:number)=>{
      const next=vertex(u,v);
      indices.push(mid,prev,next);
      prev=next;
    };
    for (let i=left?1:block; i<=block; i++) edge(x,z+i);
    for (let i=bottom?1:block; i<=block; i++) edge(x+i,z+block);
    for (let i=right?1:block; i<=block; i++) edge(x+block,z+block-i);
    for (let i=top?1:block; i<=block; i++) edge(x+block-i,z);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** 발과 발자국은 렌더링된 지형 삼각형에 밀착시킨다. */
export function surfaceHeight(sample:(x:number,z:number)=>number, size:number, grid:number, x:number, z:number) {
  if (!grid) return sample(x,z);
  const half = size/2;
  const x0 = Math.floor((x+half)/grid)*grid-half;
  const z0 = Math.floor((z+half)/grid)*grid-half;
  const u = (x-x0)/grid, v = (z-z0)/grid;
  const b = sample(x0+grid,z0), c = sample(x0,z0+grid);
  return u+v <= 1
    ? b*u+c*v+sample(x0,z0)*(1-u-v)
    : b*(1-v)+c*(1-u)+sample(x0+grid,z0+grid)*(u+v-1);
}
