import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { surfaceHeight } from '../render/coastal-grid';
import {
  MUNGAP_GARDEN, gardenCellCenter, gardenGridIndex, gardenFootprint,
  measureGardenFootprint, rotateGardenPlacement, validateGarden,
  GardenEditHistory, recoverGarden, putAwayGardenItem, mountGardenItem, gardenMountPose, replaceGardenItem,
  type GardenGridPlacement, type SavedGardenItem, validateSavedGarden,
} from './garden';

const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/deokjeok.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength / 2),meta.hmin,meta.hmax));
const ground=(x:number,z:number)=>hf.heightAt(x,z);
const surface=(x:number,z:number)=>surfaceHeight(ground,hf.size,hf.size/(hf.n-1),x,z);
const terrain={ground:surface,waterGround:ground,highWater:4.03};
const flat={ground:()=>6,waterGround:()=>6,highWater:4.03};
const grid=(id:string,c:number,r:number,w=1,d=1,kind='pot',insetCm=0):GardenGridPlacement=>({
  id,c,r,w,d,kind,mode:'grid',rotation:0,insetCm,
});

describe('MG-9: 정원 배치와 지형',()=>{
  it('16×12 격자, 고정 안길 48칸, 두 화단의 원점과 좌표를 대조한다',()=>{
    const g=MUNGAP_GARDEN;
    expect(g.columns*g.rows).toBe(192);
    expect(g.rows*(g.path.lastColumn-g.path.firstColumn+1)).toBe(g.reservedCells);
    expect(g.columns*g.rows-g.reservedCells).toBe(144);
    expect(gardenCellCenter(2,5,4,2)).toEqual({x:-501.5,z:1214.5});
    expect(gardenCellCenter(12,5,4,2)).toEqual({x:-496.5,z:1214.5});
    expect(gardenGridIndex(-502.75,1212.25)).toEqual({c:1,r:1});
    expect(gardenGridIndex(-495,1218)).toBeNull();
  });

  it('빈 땅의 높이 조건 통과 수량(144, 66, 84)을 실제 자료에서 계산한다',()=>{
    const count=(w:number,d:number)=>{
      let possible=0,pass=0;
      for(const offset of [0,10]) for(let c=1+offset;c+w-1<=6+offset;c++)
        for(let r=1;r+d-1<=12;r++) {
          possible++;
          const m=measureGardenFootprint(gardenFootprint(grid('candidate',c,r,w,d),false)!,terrain);
          if(m.rise<=.12)pass++;
        }
      return [possible,pass];
    };
    expect(count(1,1)).toEqual([144,144]);
    expect(count(4,2)).toEqual([66,66]);
    expect(count(2,4)).toEqual([90,84]);
  },30000);

  it('세로 벤치의 0.1399m 높이차 실패, 회전후 가로 0.1028m를 실제 표시 지형에서 재현한다',()=>{
    const vertical=grid('bench',1,1,2,4,'bench');
    const horizontal=rotateGardenPlacement(vertical);
    expect(horizontal).toMatchObject({c:1,r:1,w:4,d:2,rotation:90});
    expect(measureGardenFootprint(gardenFootprint(vertical,false)!,terrain).rise).toBeCloseTo(.1399,3);
    expect(measureGardenFootprint(gardenFootprint(horizontal,false)!,terrain).rise).toBeCloseTo(.1028,3);
    expect(validateGarden([vertical],terrain)).toMatchObject({ok:false,reason:'slope'});
    expect(measureGardenFootprint(gardenFootprint(horizontal,false)!,terrain).rise).toBeLessThan(.12);
  });

  it('자유 배치 5cm, 15도, 통로와 실제 윤곽 여유를 검사한다',()=>{
    const good=grid('a',1,5,1,1,'pot',3);
    const adjacent=grid('b',2,5,1,1,'pot',3);
    expect(validateGarden([good,adjacent],flat)).toEqual({ok:true});
    expect(validateGarden([{...good,insetCm:2},{...adjacent,insetCm:2}],flat)).toMatchObject({ok:false,reason:'overlap'});
    expect(validateGarden([grid('fence',6,6,3,1,'fence')],flat)).toMatchObject({ok:false,reason:'path'});
    const free={id:'free',kind:'pot',mode:'free' as const,xCm:100,zCm:100,widthCm:20,depthCm:25,rotation:15};
    expect(validateGarden([free],flat)).toEqual({ok:true});
    expect(validateGarden([{...free,xCm:101}],flat)).toMatchObject({ok:false,reason:'invalid'});
    expect(validateGarden([{...free,rotation:10}],flat)).toMatchObject({ok:false,reason:'invalid'});
    expect(validateGarden([{...free,xCm:220,widthCm:180}],flat)).toMatchObject({ok:false,reason:'path'});
  });

  it('의자 앞을 막으면 거절하고 탁자 위 꽃병·회수를 같이 검증한다',()=>{
    const bench=grid('bench',3,3,2,1,'bench',0);
    expect(validateGarden([bench],flat)).toEqual({ok:true});
    expect(validateGarden([bench,grid('block',3,5,2,1,'fence')],flat)).toMatchObject({ok:false,reason:'access'});
    const table=grid('table',2,2,3,3,'table',0);
    const child={...grid('vase',3,3),surface:'table' as const,parentId:'table'};
    expect(validateGarden([table,child],flat)).toEqual({ok:true});
    expect(validateGarden([child],flat)).toMatchObject({ok:false,reason:'parent'});
    expect(validateGarden([table,{...child,c:5}],flat)).toMatchObject({ok:false,reason:'parent'});
    expect(putAwayGardenItem([table,child],'table')).toEqual({active:[],stored:[table,child]});
  });

  it('wall and eave attachments are validated against their dedicated mount',()=>{
    const wall:SavedGardenItem={...grid('wall',1,1,3,1,'garden-wall',3),variant:'wood',revision:1};
    const eave:SavedGardenItem={...grid('eave',12,2,2,2,'garden-eave',3),variant:'white',revision:1};
    const unmounted:SavedGardenItem={...grid('dish',1,1,1,1,'wall-plate',3),variant:'teal',revision:1};
    const plate=mountGardenItem<SavedGardenItem>(unmounted,wall)!;
    const chime=mountGardenItem<SavedGardenItem>({...unmounted,id:'chime',kind:'hanging-chime'},eave)!;
    expect(plate).toMatchObject({surface:'wall',parentId:wall.id,mode:'free',rotation:0});
    expect(chime).toMatchObject({surface:'hook',parentId:eave.id});
    expect(mountGardenItem(unmounted,eave)).toBeNull();
    expect(validateGarden([wall,eave,plate,chime],flat)).toEqual({ok:true});
    expect(validateSavedGarden([wall,eave,plate,chime])).toBe(true);
    expect(validateGarden([plate],flat)).toMatchObject({ok:false,reason:'parent'});
    expect(validateGarden([wall,plate,{...plate,id:'duplicate'}],flat)).toMatchObject({ok:false,reason:'parent'});
    expect(validateGarden([wall,{...plate,xCm:plate.xCm+5}],flat)).toMatchObject({ok:false,reason:'parent'});
    expect(validateGarden([wall,unmounted],flat)).toMatchObject({ok:false,reason:'parent'});
    const pose=gardenMountPose(plate,wall)!;expect(pose.yOffset).toBeCloseTo(1.03);
    const rotated=rotateGardenPlacement(wall),moved=replaceGardenItem<SavedGardenItem>([wall,plate],rotated);
    expect(validateSavedGarden(moved)).toBe(true);
    expect(moved[1]).toMatchObject({rotation:90,parentId:wall.id});
    expect(gardenMountPose(moved[1],moved[0])!.x).toBeCloseTo(gardenFootprint(moved[0])!.center.x+.09);
    expect(putAwayGardenItem(moved,'wall').active).toHaveLength(0);
    expect(putAwayGardenItem(moved,'wall').stored).toHaveLength(2);
  });

  it('필수 접근 지점에 대한 대각선 틈 통행을 허용하지 않는다',()=>{
    const walls=[grid('northwall',1,3,6,1,'fence',3),grid('eastwall',6,1,1,2,'fence',3)];
    // 남쪽 벽과 동쪽 벽 사이에 보행 가능한 연결이 없어야 한다.
    expect(validateGarden(walls,{...flat,requiredAccess:[{x:-501.75,z:1212.75}]})).toMatchObject({ok:false,reason:'access'});
  });

  it('최신 30편집만 되돌리며 새 편집은 재실행을 없애고 전체 취소는 원본을 보존한다',()=>{
    const start=[grid('pot',1,1)];
    const history=new GardenEditHistory(start);
    for(let i=1;i<=31;i++) history.edit([{...start[0],color:String(i)}]);
    for(let i=0;i<30;i++) history.undo();
    expect(history.snapshot()[0].color).toBe('1');
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);
    history.redo();
    history.edit([{...start[0],color:'new'}]);
    expect(history.canRedo).toBe(false);
    expect(history.cancel()).toEqual(start);
    expect(history.canUndo).toBe(false);
  });

  it('유효한 배치만 복원하고 무효품목을 별도 원본으로 보존한다',()=>{
    const good=grid('good',3,2), invalid=grid('invalid',7,5);
    expect(recoverGarden([good,invalid],flat)).toEqual({active:[good],unplaced:[invalid]});
  });
});
