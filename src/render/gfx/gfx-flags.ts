export const gfxKeys=['tiles','quality','post','waves','sss','ripples','skyrefl','foam','spray','rock','ibl','shadow2','mirror','rays','mblur','grade'] as const;
export type GfxKey=typeof gfxKeys[number];
export type GfxFlags=Record<GfxKey,boolean>;
export const dependencies:Partial<Record<GfxKey,readonly GfxKey[]>>={post:['quality'],waves:['tiles'],sss:['waves'],foam:['ripples'],rock:['ripples'],mirror:['skyrefl'],rays:['post'],mblur:['post'],grade:['post']};
const base:readonly GfxKey[]=['tiles','quality'];
export const groups:Record<string,readonly GfxKey[]>={'gfx-base':base,'gfx-sea':[...base,'waves','sss','ripples','skyrefl','foam','spray'],'gfx-light':[...base,'post','rock','ibl','shadow2','grade'],'gfx-all':gfxKeys.filter(k=>k!=='mblur')};
export function gfxFlags(env:Record<string,unknown>,search:string):GfxFlags{
 const variables=(k:GfxKey)=>env['VITE_GFX_'+k.toUpperCase()];
 const allowPreview=env.PROD!==true||env.VITE_ALLOW_PREVIEW==='1';
 const args=allowPreview?new URLSearchParams(search).getAll('preview'):[];
 const name=args.length===1?args[0]:'';
 const selected=Object.hasOwn(groups,name)?groups[name]:gfxKeys.filter(k=>name==='gfx-'+k);
 const wanted=new Set(gfxKeys.filter(k=>k!=='mblur'&&(variables(k)==='1'||selected.includes(k))));
 const enabled=new Set<GfxKey>();
 function activate(k:GfxKey):boolean{
  if(k==='mblur'||variables(k)==='0')return false;
  if(!(dependencies[k]??[]).every(activate))return false;
  enabled.add(k);return true;
 }
 for(const k of wanted)activate(k);
 return Object.fromEntries(gfxKeys.map(k=>[k,enabled.has(k)])) as GfxFlags;
}
export type GfxTier='low'|'mid'|'high';
export const isTier=(v:unknown):v is GfxTier=>v==='low'||v==='mid'||v==='high';
export function gfxQuery(search:string,dev=false){
 const q=new URLSearchParams(search);
 const one=(k:string)=>q.getAll(k).length===1?q.get(k):null;
 const tier=one('gfx'),look=one('look');
 return {tier:isTier(tier)?tier:undefined,fixed:one('gfxfix')==='1',look:look==='0'||look==='1'||look==='2'?Number(look) as 0|1|2:dev&&look==='aces'?'aces' as const:undefined};
}
