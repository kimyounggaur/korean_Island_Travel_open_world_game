/** Coordinates belong to the independent, fictional cutaway room only.
 * The same footprints drive visual furniture and disc-based collision. */
export interface CabinPoint {x:number;z:number}
export interface CabinFootprint extends CabinPoint {w:number;d:number}
export type CabinDirection='up'|'down'|'left'|'right';
export const CABIN_FLOOR={minX:-1.60,maxX:1.61,minZ:-.91,maxZ:1.33} as const;
export const CABIN_WALK_RADIUS=.22;
export const CABIN_WALK_STEP=.18;
export const CABIN_START:Readonly<CabinPoint>=Object.freeze({x:-.72,z:.90});
export const CABIN_FURNITURE={
  shelfL:{x:-1.07,z:-.63,w:.92,d:.43},
  shelfR:{x:1.07,z:-.63,w:.92,d:.43},
  desk:{x:.91,z:.43,w:1.15,d:.60},
  cupboard:{x:0,z:-.73,w:1.23,d:.40},
  exhibit:{x:.38,z:-.40,w:.39,d:.40},
} as const satisfies Record<string,CabinFootprint>;

const DIRECTIONS:Record<CabinDirection,readonly [number,number]>={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};
function clear(p:CabinPoint,obstacles:readonly CabinFootprint[]):boolean {
  const r=CABIN_WALK_RADIUS;
  if(!Number.isFinite(p.x)||!Number.isFinite(p.z)||p.x<CABIN_FLOOR.minX+r||p.x>CABIN_FLOOR.maxX-r||p.z<CABIN_FLOOR.minZ+r||p.z>CABIN_FLOOR.maxZ-r)return false;
  return obstacles.every(o=>{
    const dx=Math.max(Math.abs(p.x-o.x)-o.w/2,0),dz=Math.max(Math.abs(p.z-o.z)-o.d/2,0);
    return dx*dx+dz*dz>=r*r;
  });
}
export function cabinObstacles(travel:boolean,exhibit:boolean):readonly CabinFootprint[]{
  return [CABIN_FURNITURE.shelfL,CABIN_FURNITURE.shelfR,CABIN_FURNITURE.desk,
    ...(travel?[CABIN_FURNITURE.cupboard]:[]),...(travel&&exhibit?[CABIN_FURNITURE.exhibit]:[])];
}
export function canStandInCabin(p:CabinPoint,travel:boolean,exhibit:boolean):boolean{
  return clear(p,cabinObstacles(travel,exhibit));
}
/** A full segment is checked before moving, so animation cannot cross a wall. */
export function stepCabin(p:CabinPoint,direction:CabinDirection,travel:boolean,exhibit:boolean):CabinPoint{
  const obstacles=cabinObstacles(travel,exhibit),v=DIRECTIONS[direction];
  if(!v||!clear(p,obstacles))return p;
  const [dx,dz]=v;
  for(let i=1;i<=6;i++){
    const d=CABIN_WALK_STEP*i/6;
    if(!clear({x:p.x+dx*d,z:p.z+dz*d},obstacles))return p;
  }
  return {x:p.x+dx*CABIN_WALK_STEP,z:p.z+dz*CABIN_WALK_STEP};
}
export function cabinHeading(direction:CabinDirection):number{
  const [dx,dz]=DIRECTIONS[direction];
  return Math.atan2(dx,dz);
}
