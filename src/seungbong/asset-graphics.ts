import { SEUNGBONG_ASSETS } from './assets';
import type { SoundFocus } from './memory';

export const FOCUS_GRAPHIC={sea:'SB53',pine:'SB54',pebble:'SB55',wetStep:'SB56',breaker:'SB57',chime:'SB58',cricket:'SB59'} as const satisfies Record<SoundFocus,GraphicId>;
export type GraphicId='SB49'|'SB53'|'SB54'|'SB55'|'SB56'|'SB57'|'SB58'|'SB59'|'SB60';
const cache=new Map<GraphicId,Promise<string|null>>();
/** Same local lazy path in the online app and the single-file fetch adapter.
 * Only trusted standalone graphics from the authored manifest are accepted. */
export function graphicMarkup(id:GraphicId):Promise<string|null>{
  let pending=cache.get(id);
  if(!pending){
    pending=(async()=>{
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
      try{
        const asset=SEUNGBONG_ASSETS[id],res=await fetch(import.meta.env.BASE_URL+asset.path,{signal:controller.signal});
        if(!res.ok)return null;
        const content=await res.text();
        if(new TextEncoder().encode(content).byteLength!==asset.bytes||
          !/^<svg\b/.test(content.trim())||/<(?:script|foreignObject|iframe|image)\b|\bon\w+\s*=|javascript:|<!doctype|<!entity/i.test(content))return null;
        return content;
      }catch{return null;}finally{clearTimeout(timer);}
    })();
    cache.set(id,pending);
  }
  return pending;
}
export const svgData=(markup:string)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(markup);
export async function graphicDataUrl(id:GraphicId):Promise<string|null>{
  const markup=await graphicMarkup(id);return markup?svgData(markup):null;
}
/** Draw an authored image in an image context (no duplicate inline SVG IDs).
 * Initial text or picture remains usable if the asset is unavailable. */
export function fillProductionGraphic(target:HTMLElement,id:GraphicId):void{
  void graphicDataUrl(id).then(async url=>{
    if(!url)return;
    const image=document.createElement('img');image.alt='';image.setAttribute('aria-hidden','true');image.src=url;
    image.className='sb-production-icon';
    try{await image.decode();target.replaceChildren(image);}catch{/* visible original */}
  });
}
export function productionIcon(id:GraphicId,className:string,fallback:string):HTMLSpanElement{
  const target=document.createElement('span');target.className=className;target.textContent=fallback;target.setAttribute('aria-hidden','true');
  fillProductionGraphic(target,id);return target;
}
