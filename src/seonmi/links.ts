import { SM_MODEL_T } from '../ui/texts';
/** Read-only adapters: a performance owns references and local props, never an owner photo or source record. */
import type { AssetId, ExternalRef, SeonmiSource } from './model';
import { decodeIjak } from '../ijak/memory';
import { decodeSoijak } from '../soijak/memory';
import { decodeSoya } from '../soya/book';
import { decodeMungap } from '../mungap/memory';
import type { PhotoRecord } from '../journal/store';
const glazeColors={earth:'#a77553',honey:'#b87938',teal:'#397f78',milk:'#e4d9b8'} as const;
export function sourceChoices(rawIjak:unknown,rawSoijak:unknown,rawSoya:unknown,rawMungap:unknown,photos:readonly PhotoRecord[]):SeonmiSource[]{
  const shared=decodeIjak(rawIjak),generation=shared.memory.generation;
  const choices:SeonmiSource[]=[];
  if(!shared.writable)return choices;
  const greeting=shared.memory.greeting;
  // Source identity only; no new music or owner-state transitions are generated here.
  if(greeting)choices.push({ref:{kind:'greeting',generation,revision:greeting.revision},label:SM_MODEL_T.linkGreeting});
  const soijak=decodeSoijak(rawSoijak,generation);
  if(soijak.writable){
    for(const photo of photos){
      if(!['soijak-lookout','buoy-keunpulan'].includes(photo.vp)||!['low','high'].includes(photo.slot)||!photo.displayTag||photo.poseVersion!=='soijak-v1')continue;
      choices.push({ref:{kind:'photo',generation,id:photo.id,tag:photo.displayTag},label:SM_MODEL_T.linkSoijak+(photo.vp==='soijak-lookout'?SM_MODEL_T.linkLookout:SM_MODEL_T.linkKeunpulan)+' '+(photo.slot==='low'?SM_MODEL_T.linkLow:SM_MODEL_T.linkHigh),preview:photo.blob});
    }
  }
  const soya=decodeSoya(rawSoya,generation);
  if(soya.writable)for(const page of soya.memory.pages)for(const sample of page.samples){
    if(!['shorebird','crab'].includes(sample.subject)||sample.evidence!=='direct')continue;
    const asset:AssetId=sample.subject==='shorebird'?'gull':'duri';
    choices.push({ref:{kind:'soya',generation,epoch:soya.memory.epoch,pageId:page.pageId,sampleId:sample.sampleId,frameRev:page.frameRev},label:SM_MODEL_T.linkSoya+(sample.subject==='shorebird'?SM_MODEL_T.linkShorebird:SM_MODEL_T.linkCrab),asset});
  }
  const mungap=decodeMungap(rawMungap,generation);
  if(mungap.writable)for(const pot of mungap.memory.pots){
    // Collision envelope is the theatre's standard paper pot; only its decoration changes.
    const plant=mungap.memory.plants.find(p=>p.id===pot.plantId);
    choices.push({ref:{kind:'pot',generation,epoch:mungap.memory.epoch,id:pot.id,revision:pot.revision},label:SM_MODEL_T.linkMungapPot+pot.id+(plant?SM_MODEL_T.linkFlowerSuffix:''),asset:'pot',color:glazeColors[pot.design.glaze]});
  }
  return choices;
}
export function sameSource(a:ExternalRef,b:ExternalRef){
  if(a.kind!==b.kind||a.generation!==b.generation)return false;
  const x=Object.entries(a).sort(([a],[b])=>a.localeCompare(b)),y=Object.entries(b).sort(([a],[b])=>a.localeCompare(b));
  return JSON.stringify(x)===JSON.stringify(y);
}
