import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe,it,expect,vi } from 'vitest';
import { SEUNGBONG_ASSETS } from './assets';
import { FOCUS_GRAPHIC,graphicMarkup } from './asset-graphics';
import { PRODUCTION_MODELS } from '../render/seungbong-production-catalog';

describe('승봉도 제작 자료 72종',()=>{
  it('55 GLB, 9 SVG, 8 음향 참조를 한 개씩 매핑한다',()=>{
    const assets=Object.entries(SEUNGBONG_ASSETS);
    expect(assets.map(([id])=>id)).toEqual(Array.from({length:72},(_,i)=>'SB'+String(i+1).padStart(2,'0')));
    const models=assets.filter(([,a])=>a.kind==='glb');
    const svg=assets.filter(([,a])=>a.kind==='svg');
    const references=assets.filter(([,a])=>a.kind==='audio-runtime-reference');
    expect(models).toHaveLength(55);expect(svg).toHaveLength(9);expect(references).toHaveLength(8);
    expect(Object.fromEntries(models.map(([id,a])=>[id,a.file]))).toEqual(PRODUCTION_MODELS);
    expect(new Set(Object.values(FOCUS_GRAPHIC)).size).toBe(7);
    expect(references.every(([,a])=>a.path===null)).toBe(true);
    expect(assets.filter(([,a])=>a.path!==null).length).toBe(64);
  });
  it('배포 대상 64개 파일은 제작 원본의 크기와 SHA-256을 유지한다',()=>{
    for(const [id,a] of Object.entries(SEUNGBONG_ASSETS)){
      if(a.path===null)continue;
      const bytes=readFileSync(resolve('public',a.path));
      expect(bytes.byteLength,id).toBe(a.bytes);
      expect(createHash('sha256').update(bytes).digest('hex'),id).toBe(a.sha256);
    }
  });
  it('필요할 때 같은 graphic 요청을 공유하고 파일 누락 시 원래 표현으로 돌아간다',async()=>{
    const data=readFileSync(resolve('public',SEUNGBONG_ASSETS.SB53.path),'utf8');
    const fetcher=vi.fn(async(url:string)=>url.endsWith(SEUNGBONG_ASSETS.SB53.file)?
      new Response(data,{status:200}):new Response('',{status:404}));
    vi.stubGlobal('fetch',fetcher);
    try{
      const p=graphicMarkup('SB53'),q=graphicMarkup('SB53');
      expect(p).toBe(q);expect(await p).toBe(data);expect(fetcher).toHaveBeenCalledTimes(1);
      expect(await graphicMarkup('SB60')).toBeNull();
      expect(fetcher).toHaveBeenCalledTimes(2);
    }finally{vi.unstubAllGlobals();}
  });
});
