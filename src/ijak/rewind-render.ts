import type { SeaScene } from '../render/sea-scene';
import type { Actors, BoatVisualState } from '../render/actors';
import type { Trails } from '../render/trails';
import type { PlaySession } from '../play/session';
import type { RewindController } from './rewind-controller';
import { rewindBoatWater, type RewindView } from './rewind';

/** Draw only existing meshes against the comparison water. No PlaySession mutation. */
export function drawComparison(
  view:RewindView, rw:RewindController, p:PlaySession,
  sea:SeaScene, actors:Actors, trails:Trails, ground:(x:number,z:number)=>number, simT:number,
  dt:number, coast?:{ update:(position:SeaScene['camera']['position'])=>void }, draw=true,
):void {
  sea.setTide(view.water,view.wet);
  const b=p.boat;
  const visual:BoatVisualState|undefined=p.formEnabled?{p:p.form.p,mix:p.formMix,v:b.v,steer:0}:undefined;
  actors.placeBoat(b.x,b.z,b.h,rewindBoatWater(view.water,p.mooring?.berth??null),ground(b.x,b.z),simT,visual);
  actors.setPersonVisible(false);
  actors.floatMarkers(view.water,simT);
  trails.group.visible=false;
  rw.applyCamera(sea.camera);
  sea.setShadowFocus(null);
  coast?.update(sea.camera.position);
  // Water animation uses dt. Resident animation, light/time-of-day and lamp phase retain the entry values.
  sea.render(dt,draw);
}

/** Must run synchronously when rewind closes, before unlocking controls. */
export function restoreComparison(
  water:number,wet:number,p:PlaySession|undefined,
  sea:SeaScene,actors:Actors,trails:Trails,ground:(x:number,z:number)=>number,simT:number,
):void {
  sea.setTide(water,wet);
  trails.group.visible=true;
  if(!p)return;
  const b=p.boat;
  const visual:BoatVisualState|undefined=p.formEnabled?{p:p.form.p,mix:p.formMix,v:b.v,steer:0}:undefined;
  actors.placeBoat(b.x,b.z,b.h,rewindBoatWater(water,p.mooring?.berth??null),ground(b.x,b.z),simT,visual);
  actors.floatMarkers(water,simT);
  actors.setPersonVisible(p.mode==='walk');
  sea.setShadowFocus({x:p.at.x,y:p.mode==='walk'?p.walkSupport.y:p.boatWaterY,z:p.at.z});
}
