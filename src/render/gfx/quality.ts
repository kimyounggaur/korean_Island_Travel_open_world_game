import type {GfxTier} from './gfx-flags';
export type GfxPreference='auto'|GfxTier;
export const tiers=['low','mid','high'] as const;
export const profiles={
 low:{segments:64,samples:0,anisotropy:1,foam:0,spray:0,ibl:0,nearShadow:1024,farShadow:0,mirror:0,bloom:0},
 mid:{segments:96,samples:2,anisotropy:4,foam:512,spray:128,ibl:64,nearShadow:1024,farShadow:1024,mirror:0,bloom:1},
 high:{segments:128,samples:4,anisotropy:8,foam:1024,spray:384,ibl:128,nearShadow:2048,farShadow:1024,mirror:.5,bloom:2},
} as const;

export function autoTier(touch:boolean,memory:number|undefined,cores:number|undefined,hdr:boolean,samples:number):GfxTier{
 if(touch)return ((memory!==undefined&&memory<=4)||(cores!==undefined&&cores<=4))?'low':'mid';
 return hdr&&samples>=4?'high':'mid';
}
export const gfxStorageKey='iiv-gfx-v1';
export const scales=[1,.85,.7,.6] as const;
export type GfxScale=typeof scales[number];
export function savedQuality(raw:string|null):{tier:GfxTier;scale:GfxScale}|null{
 try{const x=JSON.parse(raw??'null');return x&&tiers.includes(x.tier)&&scales.includes(x.scale)?{tier:x.tier,scale:x.scale}:null;}catch{return null;}
}
