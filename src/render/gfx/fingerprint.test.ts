import {expect,it} from 'vitest';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const original={
  "shaders:TERRAIN_VERT": "dc95ef7d3de73e577bde7c726911d48069397e617407c4894b18ade4ffd993eb",
  "shaders:TERRAIN_FRAG": "5ee922507f17bbb489d68d117826e49a03f4de138bdd72961f0faa725c4b3c35",
  "shaders:WATER_VERT": "b62ca8363008a32bd11335336ec9a0b44ccafe628647cec01aa7791eeb20f731",
  "shaders:WATER_FRAG": "72d17165cc79285e54f5bb34056098d65a033c65a3d675b12acdf8de7c6b4794",
  "shaders:SKY_VERT": "d7a05c4d54a4de6cb0d7800ba27da1a69008e26f830895c02e45829f29921a0d",
  "shaders:SKY_FRAG": "66ff7b1c7c13bd693d2dad1204711a08b9f5c2e9044c6d83400de6bbe23e1bbd",
  "trails:VERT": "2c81b44607d666eb20688ecff9b99d07ee7e03e722e68951f0b779c516604f70",
  "trails:FRAG": "2d6db94a6146c6fab8bedfa2a724f7730981718730e39cca7557e5d4b6ebc439"
};
it('retains every original OFF shader template verbatim',()=>{
 for(const [key,hash] of Object.entries(original)){
  const [file,name]=key.split(':');
  const src=readFileSync(new URL('../'+file+'.ts',import.meta.url),'utf8').replace(/\r\n/g,'\n');
  const text=src.match(new RegExp('\\bconst '+name+'\\s*=\\s*`([\\s\\S]*?)`;'))?.[1];
  expect(text,key).toBeDefined();
  expect(createHash('sha256').update(text!).digest('hex'),key).toBe(hash);
 }
});

it('retains the baseline final shore-material insertion when disabled',async()=>{
 const {shoreMaterial}=await import('../shore-light');
 const {TERRAIN_VERT,TERRAIN_FRAG,WATER_VERT,WATER_FRAG}=await import('../shaders');
 const cases=[
  [TERRAIN_VERT,TERRAIN_FRAG,false,'2cacf2d3f189e56f1047a4ffc0c36dab7b1394323ef33bdc4342455490d69810','0a45e8b688867653e892e04ef4131e955f6e4e95bcab82d1d9ba0413b879dd9c'],
  [WATER_VERT,WATER_FRAG,true,'0c0989479eb673585fd8621133cdf4ddf75fef53188f38cae3d1c41ff4cc526c','89d6889008bed28253fe63f5199d6ffdb960c3cc097fd6ae69c3cd8b2aefccaa']
 ] as const;
 for(const [v,f,water,vHash,fHash] of cases){
  const m=shoreMaterial({} as Parameters<typeof shoreMaterial>[0],v,f,water);
  expect(createHash('sha256').update(m.vertexShader).digest('hex')).toBe(vHash);
  expect(createHash('sha256').update(m.fragmentShader).digest('hex')).toBe(fHash);
  m.dispose();
 }
});
