import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { POTTERY_FORMS, POTTERY_GLAZES, addPotteryMark, adjustRoundPottery, createPotteryGeometry, createPotteryModel, defaultPotteryDesign, potteryDragDelta, potterySoilHeight, potteryAllowsSurface, validatePotDesign } from './pottery';

function topology(g:THREE.BufferGeometry){
  const positions=g.getAttribute('position');const idx=g.index!;
  const edges=new Map<string,number>(),directions=new Map<string,number>();let volume=0;
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),cross=new THREE.Vector3();
  for(let i=0;i<idx.count;i+=3){
    const ids=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)];
    for(let j=0;j<3;j++){let x=ids[j],y=ids[(j+1)%3];const key=x<y?`${x}:${y}`:`${y}:${x}`;
      edges.set(key,(edges.get(key)??0)+1);directions.set(key,(directions.get(key)??0)+(x<y?1:-1));}
    a.fromBufferAttribute(positions,ids[0]);b.fromBufferAttribute(positions,ids[1]);c.fromBufferAttribute(positions,ids[2]);
    volume+=a.dot(cross.crossVectors(b,c))/6;
  }
  return {vertices:positions.count,edges:edges.size,triangles:idx.count/3,volume:volume*1e6,closed:[...edges.values()].every(n=>n===2)&&[...directions.values()].every(n=>n===0)};
}

describe('MG8 pottery profile and topology',()=>{
  it.each([[48,578,1728,1152,370.72],[24,290,864,576,367.55],[12,146,432,288,355.03]])('%s segments are closed, oriented and correctly sized',(n,v,e,f,cm3)=>{
    const geometry=createPotteryGeometry(defaultPotteryDesign(),n),t=topology(geometry);
    expect(t).toMatchObject({vertices:v,edges:e,triangles:f,closed:true});expect(t.vertices-t.edges+t.triangles).toBe(2);
    expect(t.volume).toBeCloseTo(cm3,1);geometry.dispose();
  });
  it('all ten shape profiles are valid and all four glazes produce a closed pottery shell',()=>{
    for(const form of POTTERY_FORMS)for(const glaze of POTTERY_GLAZES){
      const design=defaultPotteryDesign(form,glaze);expect(validatePotDesign(design),`${form} / ${glaze}`).toBe(true);
      const shell=createPotteryGeometry(design,12);expect(topology(shell).closed).toBe(true);expect(topology(shell).volume).toBeGreaterThan(0);shell.dispose();
      const model=createPotteryModel(design,{lod:2,soil:false});expect(model.children.some(x=>x.name==='Ceramic')).toBe(true);
    }
  });
  it('round jade shape edits expand the foot and preserve valid mm profile',()=>{
    const basic=defaultPotteryDesign(),big=adjustRoundPottery(basic,160,85,45);
    expect(big.outerYRmm[0][1]).toBe(47);expect(big.outerYRmm[2][1]).toBe(85);expect(validatePotDesign(big)).toBe(true);
    expect(adjustRoundPottery(big,160,90,45)).toBe(big);expect(potteryDragDelta(120,-120,360)).toEqual({radiusMm:24,heightMm:40});
  });
  it('rejects reversed rows, a thin wall, a floating bottom and a fourth mark',()=>{
    let design=defaultPotteryDesign();
    expect(validatePotDesign({...design,outerYRmm:[[0,46],[20,57],[10,72],[100,70],[134,62],[140,65]]})).toBe(false);
    expect(validatePotDesign({...design,innerYRmm:[[8,44],[20,56],[60,66],[100,64],[134,56],[140,59]]})).toBe(false);
    expect(validatePotDesign({...design,innerYRmm:[[3,44],[20,51],[60,66],[100,64],[134,56],[140,59]]})).toBe(false);
    design=addPotteryMark(design,{motif:'rose',u:1.02,v:.4});expect(design.marks[1].u).toBeCloseTo(.02);
    design=addPotteryMark(design,{motif:'pine',u:0,v:.5});expect(design.marks).toHaveLength(3);
    expect(addPotteryMark(design,{motif:'comb',u:.25,v:.3})).toBe(design);
  });
  it('form-specific surfaces restrict the boat stand and hanging objects',()=>{
    expect(POTTERY_FORMS.filter(f=>potteryAllowsSurface(f,'boatStand'))).toEqual(['round','square']);
    expect(potteryAllowsSurface('plate','wall')).toBe(true);
    expect(potteryAllowsSurface('wall','table')).toBe(false);
    expect(potteryAllowsSurface('bell','eaves')).toBe(true);
    expect(potteryAllowsSurface('vase','table')).toBe(true);
  });
  it('both first work forms support a soil socket and conserve wet/dry appearances',()=>{
    for(const form of ['round','square'] as const){
      const d=defaultPotteryDesign(form),dry=createPotteryModel(d,{soil:true}),wet=createPotteryModel(d,{soil:true,watered:true});
      const a=dry.getObjectByName('Soil') as THREE.Mesh,b=wet.getObjectByName('Soil') as THREE.Mesh;
      expect((a.material as THREE.MeshStandardMaterial).color.getHex()).not.toBe((b.material as THREE.MeshStandardMaterial).color.getHex());
      expect(potterySoilHeight(d)).toBeCloseTo(.1246,5);
    }
  });
});
