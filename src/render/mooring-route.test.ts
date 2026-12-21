// @ts-nocheck
import {test} from 'vitest';
import assert from 'node:assert/strict';
import { A007, loadedCleatLocal, planRopeRoute, bezier, deckDistance, localToWorld, applyAffine } from './mooring-route';
import { sites, rigidBoat } from './mooring-route-frames.mjs';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const gapTolerance=1e-7;

test('exact LOD0 cleat mapping and ring geometry at static mooring',()=>{
  for(const site of sites)for(const side of [-1,1]) {
    const pose=rigidBoat(site,side,3.80,0,true);
    const route=planRopeRoute(site,side,pose,'tight');
    assert.ok(route);
    assert.ok(distance(route.anchorWorld,localToWorld(site,side,{x:2.30801919,y:3.80+.907-5.1,z:-1.51}))<1e-8);
    assert.ok(distance(route.ringWorld,localToWorld(site,side,{x:1.07,y:.30,z:-1.15}))<1e-8);
    assert.equal(route.segments.length,4);
    assert.ok(route.loopsVisible);
    assert.ok(A007.RING_CENTER_RADIUS*Math.cos(Math.PI/20)-A007.ROPE_RADIUS>A007.MAX_NECK_RADIUS);
  }
});

test('sampled dynamic clearance with exact pose endpoint and continuous piecewise cubic',()=>{
  let min=Infinity,n=0;
  for(const site of sites)for(const side of [-1,1])for(const height of [1.20,2.30,3.80,4.03,4.65])
  for(const slack of ['tight',null,'generous'])for(let phase=0;phase<24;phase++){
    const m=rigidBoat(site,side,height,phase*.63),r=planRopeRoute(site,side,m,slack);
    assert.ok(r);
    assert.equal(r.loopsVisible,!!slack);
    n++;
    for(let i=0;i<r.segments.length;i++){
      const c=r.segments[i];
      if(i>0)assert.ok(distance(c[0],r.segments[i-1][3])<gapTolerance);
      for(let j=0;j<=100;j++){
        const at=bezier(c,j/100);
        min=Math.min(min,deckDistance(at));
        assert.ok(deckDistance(at)>=A007.ROPE_RADIUS+.019-gapTolerance);
      }
    }
    assert.ok(distance(localToWorld(site,side,r.segments.at(-1)[3]),applyAffine(m,loadedCleatLocal(side)))<1e-7);
  }
  console.log(n+' render-pose cases; conservative deck clearance (mm): '+((min-A007.ROPE_RADIUS)*1000).toFixed(3));
});

test('invalid intermediate state or release yields no route and never hides a valid route due to slack null',()=>{
  const site=sites[0],m=rigidBoat(site,1,3.8,0,true);
  assert.equal(planRopeRoute(null,1,m,null),null);
  assert.equal(planRopeRoute(site,null,m,null),null);
  assert.equal(planRopeRoute(site,0,m,null),null);
  assert.equal(planRopeRoute(site,1,null,null),null);
  const bad=m.slice();bad[13]=NaN;
  assert.equal(planRopeRoute(site,1,bad,null),null);
  const bad2=m.slice();bad2[0]=Infinity;
  assert.equal(planRopeRoute(site,1,bad2,null),null);
  const relocated=m.slice();relocated[12]+=500;
  assert.equal(planRopeRoute(site,1,relocated,null),null);
  assert.ok(planRopeRoute(site,1,m,null));
  assert.equal(planRopeRoute(site,1,m,null).loopsVisible,false);
});
