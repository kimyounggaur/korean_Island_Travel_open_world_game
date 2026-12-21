import { drawFlag, FLAG_PATHS, INK_COLORS, recommendedInk, type FlagDesign } from '../deokjeok/flag';
import { potPatternStrokes, type PotTravelPattern } from '../mungap/travel-pattern';
/** Shares validated normalized line geometry with pottery. Only the new cloth
 * layers are transformed here; the workshop canvas and base stamp are untouched. */
export function flagTravelStrokes(pattern?:PotTravelPattern|null) {
  return potPatternStrokes(pattern).map(stroke=>({
    kind:stroke.kind,
    points:stroke.points.map(({u,v})=>stroke.kind==='ink'?{x:39+(u-.32)/.36*308,y:155-(v-.34)/.36*22}:
      stroke.kind==='shore'?{x:39+(u-.32)/.36*308,y:187-(v-.18)/.10*18}:
      {x:340+(u-.5)*430,y:30-(v-.79)*430})
  }));
}
/** Clipping keeps the original silhouettes (rectangle/fork/rounded) and one
 * pattern source renders identically in its preview and on the real boat. */
export function drawTravelFlag(ctx:CanvasRenderingContext2D,flag:FlagDesign,pattern?:PotTravelPattern|null):void {
  drawFlag(ctx,flag);
  if(!pattern)return;
  ctx.save();ctx.scale(ctx.canvas.width/420,ctx.canvas.height/200);
  ctx.clip(new Path2D(FLAG_PATHS[flag.shape]));
  ctx.strokeStyle=INK_COLORS[recommendedInk(flag.base)];
  ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=3.8;
  for(const stroke of flagTravelStrokes(pattern)){
    if(!stroke.points.length)continue;
    ctx.beginPath();for(const [i,p] of stroke.points.entries()){if(i)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y);}ctx.stroke();
  }
  ctx.restore();
}
