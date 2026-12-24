import { describe,expect,it } from 'vitest';
import { APPEARANCE_OPTIONS, CABIN_SLOTS, decodeAppearance, decodeCabin, defaultCabin, defaultAppearance, normalizeBoatName, placeCabin, swapCabin, type CabinReference } from './wardrobe';
import { availableCabinLinks, invalidCabinLinks, resolveCabinLink, type LinkChoice, type OptionalLinkSource } from './links';
import { defaultIjak, IJAK_BUOY } from '../ijak/memory';
import type { PhotoRecord } from '../journal/store';
import * as THREE from 'three';
import { BoatDecoration, decorationPose } from '../render/boat-decoration';
import { DEFAULT_FLAG } from './flag';
import { blankCard,emptySoijak } from '../soijak/memory';

describe('D6 cosmetic contract Q31–36',()=>{
  it('validates appearance independently and preserves other choices',()=>{
    const a=decodeAppearance({hull:'mint',roof:'invalid',name:' 바람  결 ',lamp:'warm',rope:'double',deck:'oak',nameplate:'walnut'});
    expect(a).toEqual({hull:'mint',roof:'original',name:'바람 결',lamp:'warm',rope:'double',deck:'oak',nameplate:'walnut'});
    expect(decodeAppearance({})).toEqual(defaultAppearance());
    for(const [key,opts] of Object.entries(APPEARANCE_OPTIONS))for(const {id}of opts)expect(decodeAppearance({[key]:id})[key as keyof ReturnType<typeof defaultAppearance>]).toBe(id);
  });
  it('normalizes Hangul and visible graphemes, strips bidi and controls',()=>{
    expect(normalizeBoatName('  가나\u202e\n다라 마바사아자차 ')).toBe('가나다라 마바사');
    expect(normalizeBoatName('가나')).toBe('가나');
    expect(normalizeBoatName('   ')).toBe('');
    expect(normalizeBoatName('<해풍>')).toBe('<해풍>');
  });
  it('matches form and reduced-motion cutoffs',()=>{
    expect(decorationPose(.10,false)).toMatchObject({cloth:true,fold:expect.closeTo(1),decal:false});
    expect(decorationPose(.125,false)).toMatchObject({cloth:true,fold:expect.closeTo(.5),decal:false});
    expect(decorationPose(.15,false)).toMatchObject({cloth:false,fold:0,decal:true});
    expect(decorationPose(.5,true).pose).toBe(0);
    expect(decorationPose(.5001,true).pose).toBe(1);
    expect(decorationPose(.69,false).cloth).toBe(false);
  });
  it('clones only editable pigment vertices, restores originals and reattaches on replacement',()=>{
    const boat=new THREE.Group();
    function model(){
      const root=new THREE.Group(), lod=new THREE.Group(), launch=new THREE.Group(),mast=new THREE.Group();
      lod.name='LOD0';launch.name='Launch0';mast.name='Mast0';root.add(lod);lod.add(launch,mast);
      const g=new THREE.BoxGeometry(.1,.1,.1);
      const c=new THREE.Color('#F4EFE4'),sea=new THREE.Color('#2A6F7D');
      const cs=new Float32Array(g.getAttribute('position').count*3);
      for(let i=0;i<cs.length/3;i++)cs.set((i%2?sea:c).toArray(),i*3);
      g.setAttribute('color',new THREE.BufferAttribute(cs,3));
      const paint=new THREE.MeshStandardMaterial({vertexColors:true});paint.name='Paint';
      const hull=new THREE.Mesh(g,paint);launch.add(hull);
      const glassGeo=g.clone(),glass=new THREE.MeshStandardMaterial();glass.name='Glass';const window=new THREE.Mesh(glassGeo,glass);launch.add(window);
      return {root,hull,window,mast,original:g,originalGlass:glassGeo};
    }
    let m=model();boat.add(m.root);
    const decorator=new BoatDecoration(boat), appearance={...defaultAppearance(),hull:'mint' as const};
    decorator.update(appearance,DEFAULT_FLAG,.12,false);
    expect(m.hull.geometry).not.toBe(m.original);
    expect(m.window.geometry).toBe(m.originalGlass);
    const originalColor=m.original.getAttribute('color'), now=m.hull.geometry.getAttribute('color');
    expect(now.getX(0)).not.toBe(originalColor.getX(0));
    expect(now.getX(1)).toBe(originalColor.getX(1));
    expect(m.mast.children.filter(n=>n.name==='DJ_Cloth')).toHaveLength(1);
    decorator.update(appearance,DEFAULT_FLAG,.15,false);
    expect(m.mast.getObjectByName('DJ_Cloth')?.visible).toBe(false);
    decorator.update(appearance,DEFAULT_FLAG,0,false);
    expect(m.mast.getObjectByName('DJ_Cloth')?.visible).toBe(true);
    const old=m; m=model();boat.clear();boat.add(m.root);decorator.update(appearance,DEFAULT_FLAG);
    expect(old.hull.geometry).toBe(old.original);expect(old.mast.children).toHaveLength(0);
    expect(m.mast.children).toHaveLength(1);
    decorator.dispose();expect(m.hull.geometry).toBe(m.original);expect(m.mast.children).toHaveLength(0);
  });
});

describe('D7 cabin Q38–42',()=>{
  it('has six typed places, validates angles and nonexistent flags',()=>{
    expect(Object.keys(defaultCabin())).toEqual(CABIN_SLOTS);
    const c=decodeCabin({wallA:{kind:'builtin',item:'woodFrame',angle:15},wallB:{kind:'flag',id:'dj1',angle:0},shelfL:{kind:'builtin',item:'lighthouse',angle:-15},shelfR:{kind:'builtin',item:'lighthouse',angle:15},radio:{kind:'builtin',item:'compass',angle:0}},[]);
    expect(c).toMatchObject({wallA:{angle:0},wallB:null,shelfL:{angle:-15},shelfR:null,radio:null});
  });
  it('never duplicates a limited keepsake; refuses invalid exchanges without mutating draft',()=>{
    let cabin=defaultCabin();
    const lighthouse={kind:'builtin',item:'lighthouse',angle:15} as const;
    expect(placeCabin(cabin,'shelfL',lighthouse)).toBeNull();
    cabin=placeCabin(cabin,'shelfL',lighthouse,true)!;
    expect(cabin.shelfL).toEqual(lighthouse);
    expect(placeCabin(cabin,'shelfR',lighthouse,true)).toBeNull();
    expect(swapCabin(cabin,'shelfL','shelfR')).toBeNull(); // compass cannot move to left
    expect(cabin.shelfL).toEqual(lighthouse);
    cabin=placeCabin(cabin,'shelfR',null)!;
    expect(swapCabin(cabin,'shelfL','shelfR')).toMatchObject({shelfL:null,shelfR:lighthouse});
    expect(placeCabin(cabin,'radio',{kind:'flag',id:'dj1',angle:0},true)).toBeNull();
  });
});

function photo(id:string,seq:number,slot:'low'|'high'|'free',tag='1234567890abcdef'):PhotoRecord{
  return {id,seq,slot,displayTag:tag,clock:'14:35',t:0,level:2,vp:slot==='free'?'':IJAK_BUOY,blob:new Blob(['test'])};
}
describe('D11 read-only linking contracts Q61–66',()=>{
  it('lists nothing with no source; resolves latest observation and rejects ID reuse',()=>{
    const empty={photos:[],ijak:undefined};
    expect(availableCabinLinks(empty,0)).toEqual([]);
    const old=photo('p1',1,'low'),pinned=photo('p2',2,'free'),saved={photos:[old,pinned],ijak:defaultIjak()};
    const slot={kind:'slot',vp:IJAK_BUOY,slot:'low',generation:0,angle:0} as const;
    const pin={kind:'pinned',id:'p2',tag:pinned.displayTag!,generation:0,angle:0} as const;
    expect(resolveCabinLink(slot,saved,0).photo).toEqual(old);
    expect(resolveCabinLink(pin,saved,0).photo).toEqual(pinned);
    const latest=photo('p3',3,'low'), replacement=photo('p2',4,'free','abcdef1234567890');
    const changed={photos:[replacement,latest],ijak:defaultIjak()};
    expect(resolveCabinLink(slot,changed,0).photo).toEqual(latest);
    expect(resolveCabinLink(pin,changed,0).status).toBe('missing');
    expect(resolveCabinLink(slot,{...changed,ijak:defaultIjak(1,1)},1).status).toBe('missing');
    expect(invalidCabinLinks({wallA:pin,desk:slot},changed,0)).toEqual(['wallA']);
  });
  it('checks generation and greeting revision without changing Ijak source',()=>{
    const ijak={...defaultIjak(),greeting:{keys:[1,3],gapsMs:[0,400],revision:1,phase:'answered'}};
    const saved={ijak,photos:[]},ref={kind:'ijakGreeting',revision:1,generation:0,angle:0} as const;
    const copy=structuredClone(saved);
    expect(resolveCabinLink(ref,saved,0).status).toBe('ready');
    expect(resolveCabinLink({...ref,revision:2},saved,0).status).toBe('changed');
    expect(saved).toEqual(copy);
  });
  it('resolves native Soijak card faces and owner photo without copying card data, checks stale and missing revisions',()=>{
    const card=blankCard('s1');card.revision=3;card.cover='B';
    card.B.source={kind:'slot',vp:'soijak-lookout',slot:'high'};
    const original={...photo('p1',1,'high'),vp:'soijak-lookout'},next={...original,id:'p2',seq:2};
    const saved={photos:[original,next],ijak:defaultIjak(),soijak:{...emptySoijak(),cards:[card]}};
    const ref={kind:'soijak',cardId:card.id,revision:3,face:'cover',generation:0,angle:0} as const;
    expect(availableCabinLinks(saved,0).filter(c=>c.ref.kind==='soijak')).toHaveLength(3);
    expect(resolveCabinLink(ref,saved,0)).toMatchObject({status:'ready',postcard:{card,face:'B',photo:next}});
    expect(resolveCabinLink({...ref,revision:2},saved,0).status).toBe('changed');
    expect(resolveCabinLink({...ref,generation:1},saved,0).status).toBe('missing');
    expect(resolveCabinLink(ref,{...saved,soijak:emptySoijak()},0).status).toBe('missing');
    expect(resolveCabinLink(ref,{...saved,soijak:{schema:999}},0).status).toBe('unsupported');
    expect(resolveCabinLink(ref,{...saved,photos:[]},0)).toMatchObject({status:'ready',postcard:{face:'B',photo:undefined}});
    expect(saved.soijak.cards[0]).toEqual(card);
  });
  it('keeps optional owner sources unavailable until valid adapters are supplied (8 combinations)',()=>{
    const s={kind:'soijak',cardId:'s1',revision:1,face:'cover',generation:0,angle:0} as const;
    const t={kind:'stitch',cardId:'sb1',soundRevision:1,generation:0,angle:0} as const;
    const snd={...t,kind:'sound'} as const;
    const adapter=(refs:CabinReference[]):OptionalLinkSource=>({
      list:()=>refs.map(ref=>({ref,label:'원본'} as LinkChoice)),
      resolve:r=>({status:refs.some(v=>JSON.stringify(v)===JSON.stringify(r))?'ready':'changed',label:'원본'})
    });
    for(const i of [false,true])for(const so of [false,true])for(const sb of [false,true]){
      const saved={photos:i?[photo('p1',1,'low')]:[],ijak:i?defaultIjak():undefined};
      const opt={soijak:so?adapter([s]):undefined,seungbong:sb?adapter([snd,t]):undefined};
      const refs=availableCabinLinks(saved,0,opt).map(c=>c.ref.kind);
      expect(refs.includes('slot')).toBe(i);expect(refs.includes('soijak')).toBe(so);
      expect(refs.includes('sound')).toBe(sb);expect(refs.includes('stitch')).toBe(sb);
      expect(resolveCabinLink(s,saved,0,opt).status).toBe(so?'ready':'unsupported');
    }
  });
});
