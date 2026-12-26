import type * as THREE from 'three';
import type { SeungbongFixture } from '../seungbong/layout';
import {seatSurface} from '../seungbong/seat';
import type { ProductionLayer } from './seungbong-production-layer';

type Ground=(x:number,z:number)=>number;

/** The named moving GLB pivots are reset to their neutral pose at load by
 * ProductionLayer. Scale *around their authored sockets*, then attach under
 * the existing SeatMotion pivot. No double animation, collision, or altered
 * avatar pose. The original geometry stays as loading/error/distance fallback. */
export function registerSeatProduction(
  layer:ProductionLayer,root:THREE.Group,f:SeungbongFixture,
  staticMesh:THREE.Object3D,movingSeat:THREE.Object3D|undefined,_ground:Ground
):void{
  const surface=seatSurface(f);
  if(f.id==='rockingChair'&&movingSeat){
    const sy=surface.seatY/.405;
    layer.addBatch(movingSeat,'rocking-chair-production',[
      {id:'SB37',position:[0,-.045*sy,0],scale:[1,sy,1],anchor:'native',name:'seungbong-rocker-model'}
    ],{fallback:[...movingSeat.children],range:48});
  }else if(f.id==='swing'&&movingSeat){
    const sy=surface.seatY/-1.8;
    const frameY=surface.pivotY/2.25;
    // Both ropes and support mounts keep their original +/- .33m spacing.
    // Their top socket is exactly at the existing SwingPivot.
    layer.addBatch(movingSeat,'swing-seat-production',[
      {id:'SB38',position:[0,-2.25*sy,0],scale:[1,sy,1],anchor:'native',name:'seungbong-swing-seat-model'}
    ],{fallback:[...movingSeat.children],range:48});
    layer.addBatch(root,'swing-support-production',[
      {id:'SB39',position:[0,0,0],scale:[1,frameY,1],anchor:'native',name:'seungbong-swing-support-model'}
    ],{fallback:[staticMesh],range:48});
  }else if(f.id==='forestBench'||f.id==='sunsetBench'){
    // Shelter's SB03 is handled by fixture production. SB40 is the true rest
    // bench, fitted to the already-approved footprint and seat surface.
    layer.addBatch(root,f.id+'-production',[
      {id:'SB40',position:[0,0,0],scale:[Math.min(1,f.width/1.82),surface.seatY/.444,Math.min(1,f.depth/.4982)],
        anchor:'native',name:'seungbong-rest-bench-model'}
    ],{fallback:[staticMesh],range:48});
  }
}
