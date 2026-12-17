import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { coastalGrid, surfaceHeight } from './coastal-grid';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';

it.each(['ijak','deokjeok','practice-sea'])('%s 지형은 바깥 테두리 이외에 열린 선이 없고 해안 격자를 보존한다', name => {
  const meta:HeightfieldMeta = JSON.parse(readFileSync('public/terrain/'+name+'.json','utf8'));
  const buf = readFileSync('public/terrain/'+name+'.u16');
  const hf = new Heightfield(meta,decodeU16(new Uint16Array(buf.buffer,buf.byteOffset,buf.length/2),meta.hmin,meta.hmax));
  const grid = coastalGrid(hf), pos = grid.attributes.position, idx = grid.index!;
  expect(idx.count/3).toBeLessThan(150000);
  const open = new Set<number>();
  const add = (a:number,b:number)=>{
    if (!open.delete(b*pos.count+a)) open.add(a*pos.count+b);
  };
  let area=0, min=Infinity;
  for (let i=0;i<idx.count;i+=3) {
    const a=idx.getX(i), b=idx.getX(i+1), c=idx.getX(i+2);
    const twice=(pos.getZ(b)-pos.getZ(a))*(pos.getX(c)-pos.getX(a)) -
      (pos.getX(b)-pos.getX(a))*(pos.getZ(c)-pos.getZ(a));
    area+=twice/2;
    min=Math.min(min,twice);
    add(a,b); add(b,c); add(c,a);
  }
  expect(min).toBeGreaterThan(0);
  expect(area).toBeCloseTo(hf.size**2,1);
  for(const key of open) {
    const i=Math.floor(key/pos.count), j=key%pos.count;
    const atEdge = (a:number,b:number) => a===b && Math.abs(a)===hf.size/2;
    expect(atEdge(pos.getX(i),pos.getX(j)) || atEdge(pos.getZ(i),pos.getZ(j))).toBe(true);
  }
  const coast = hf.data.reduce((n,h)=>n+Number(h> -7.8),0);
  let retained=0;
  for(let i=0;i<pos.count;i++) if(pos.getY(i)> -7.8) retained++;
  expect(retained).toBe(coast);
  grid.dispose();
});

it('발과 발자국은 삼각형의 대각선을 기준으로 지표면을 따라간다',()=>{
  const sample=(x:number,z:number)=>(x+1)*(z+1);
  expect(surfaceHeight(sample,2,2,-.5,-.5)).toBeCloseTo(0);
  expect(surfaceHeight(sample,2,2,.5,.5)).toBeCloseTo(2);
  expect(surfaceHeight(sample,2,2,0,0)).toBeCloseTo(0);
});
