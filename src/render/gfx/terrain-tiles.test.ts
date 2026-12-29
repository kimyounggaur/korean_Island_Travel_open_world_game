import {expect,it} from 'vitest';
import * as THREE from 'three';
import {tileGeometries} from './terrain-tiles';
it('retains original vertices, normals, all oriented triangles exactly once and correct bounds',()=>{
 const source=new THREE.PlaneGeometry(100,100,21,21).rotateX(-Math.PI/2);
 const tiles=tileGeometries(source,100);const triangles=(a:ArrayLike<number>)=>Array.from({length:a.length/3},(_,i)=>Array.from({length:3},(_,j)=>a[i*3+j]).join(',')).sort();
 expect(tiles.length).toBe(36);
 expect(triangles(tiles.flatMap(t=>Array.from(t.index!.array)))).toEqual(triangles(source.index!.array));
 for(const t of tiles){expect(t.getAttribute('position')).toBe(source.getAttribute('position'));expect(t.getAttribute('normal')).toBe(source.getAttribute('normal'));for(const i of t.index!.array)expect(t.boundingBox!.containsPoint(new THREE.Vector3().fromBufferAttribute(t.getAttribute('position'),i))).toBe(true);}
});
