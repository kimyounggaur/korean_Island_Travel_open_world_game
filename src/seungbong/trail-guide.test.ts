import {describe,it,expect} from 'vitest';
import {trailProjection,projectTrail} from './trail-guide';
import type {LongTrail} from './long-trail';
const points=[{x:0,z:0,y:7},{x:0,z:14,y:7},{x:0,z:50,y:7},{x:40,z:50,y:7},{x:42,z:50,y:7}];
const trail={points,beach:points[3],length:76,maxGrade:0,maxCrossGrade:0,decks:[],groundRuns:[],walkLanes:[],stops:[],reason:null} satisfies LongTrail;
describe('long trail route status',()=>{
  it('anchors progress to F and P, excluding approach and end cap',()=>{
    const m=trailProjection(trail);expect(m.approach).toBe(14);
    expect(projectTrail(m,{x:0,z:7})?.distance).toBe(0);
    expect(projectTrail(m,{x:0,z:14})?.remaining).toBe(76);
    expect(projectTrail(m,{x:0,z:40})?.distance).toBe(26);
    expect(projectTrail(m,{x:30,z:50})?.distance).toBe(66);
    expect(projectTrail(m,{x:41,z:50})?.remaining).toBe(0);
  });
  it('only shows in the corridor and uses projection rather than straight-line distance',()=>{
    const m=trailProjection(trail);expect(projectTrail(m,{x:10,z:10})).toBeNull();
    expect(projectTrail(m,{x:1,z:40})?.returnDistance).toBe(26);
    expect(projectTrail(m,{x:10,z:49})?.remaining).toBe(30);
  });
});
