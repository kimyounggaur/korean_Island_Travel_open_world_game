import type { Line, Mesh, MeshBasicMaterial, TorusGeometry } from 'three';
import { expect, it, vi } from 'vitest';
import type { Berth, PierSite } from '../world/pier-plan';
import { PierMooringVisual } from './pier-visual';

it.each([-1,1] as const)('R05–08 · %s쪽 선석의 두 고리와 줄만 바꾸고 승선 때 감춘다', side => {
  const berth: Berth = { pierId:'ijak-pier', side, boat:{x:5,z:3,h:0}, foot:{x:1,z:3}, enabled:true,
    dockBottom:0, maxBottom:0, ladder:true, minWater:2, maxWater:4, exit:[], blockedReason:null };
  const site: PierSite = {id:berth.pierId,name:'대이작',root:{x:0,z:0},len:24,heading:0,
    forward:{x:0,z:1},right:{x:1,z:0},cardId:null,ramp:null,berths:[berth]};
  const v = new PierMooringVisual([site]);
  const rope = v.group.getObjectByName('pier-mooring-rope') as Line;
  const frame = {mooring:berth,boatY:4,hidden:false,water:4};
  v.update(frame);
  expect(v.group.getObjectByName('pier-mooring-loops')).toBeUndefined();
  const vertices = rope.geometry.attributes.position;
  const sag = () => (vertices.getY(0)+vertices.getY(2))/2 - vertices.getY(1);
  const start = vertices.getY(0), end = vertices.getY(2);
  expect(sag()).toBeCloseTo(.10,5);
  v.update({...frame,slack:'tight'});
  expect(sag()).toBeCloseTo(.02,5);
  const pair = v.group.getObjectByName('pier-mooring-loops')!;
  expect(pair.visible).toBe(true);
  expect(pair.children.length).toBe(2);
  expect(pair.position.x).toBeCloseTo(side*1.07);
  expect(pair.position.z).toBeCloseTo(vertices.getZ(0));
  const [top,bottom] = pair.children as Mesh<TorusGeometry,MeshBasicMaterial>[];
  expect(top.material).toBe(bottom.material);
  expect(top.geometry).toBe(bottom.geometry);
  v.update({...frame,slack:'generous'});
  expect(sag()).toBeCloseTo(.14,5);
  expect(v.group.getObjectByName('pier-mooring-loops')).toBe(pair);
  expect(vertices.getY(0)).toBe(start);
  expect(vertices.getY(2)).toBe(end);
  v.update({...frame,slack:null});
  expect(pair.visible).toBe(false);
  expect(rope.visible).toBe(true);
  v.update({...frame,slack:'tight',boatY:NaN});
  expect(pair.visible).toBe(false);
  expect(rope.visible).toBe(false);
  v.update({...frame,slack:'tight',mooring:null});
  expect(pair.visible).toBe(false);
  expect(rope.visible).toBe(false);
  const released = [vi.spyOn(top.material,'dispose'),vi.spyOn(top.geometry,'dispose')];
  v.dispose();
  for (const spy of released) expect(spy).toHaveBeenCalledTimes(1);
});
