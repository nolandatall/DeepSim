import test from 'node:test';
import assert from 'node:assert/strict';
import {startDragPreview} from '../dist/start-picker.js';
import {defaultStart,legalStart} from '../dist/starts.js';
import {PROFILES} from '../dist/engine.js';

test('an off-map drag leaves the robot at its most recent legal start',()=>{
 for(const p of PROFILES)for(const alliance of ['red','blue']){
  const start=defaultStart(p,alliance,1,0),side=alliance==='red'?-1:1;
  const moved=startDragPreview(p,alliance,{...start,x:side*6.4,z:.14},start);
  assert.equal(moved.blocked,false);assert.notDeepEqual(moved.pose,start);
  for(const [x,z] of [[-100,-100],[-100,100],[100,-100],[100,100]]){
   const blocked=startDragPreview(p,alliance,{x,z,heading:start.heading},moved.pose);
   assert.equal(blocked.blocked,true);assert.equal(blocked.pose,moved.pose);
   assert.ok(legalStart(p,alliance,blocked.pose,blocked.pose.level));
  }
 }
});

test('L3 and unsupported L2 stay blocked during dragging, and a valid drop keeps its pose',()=>{
 for(const p of PROFILES)for(const alliance of ['red','blue']){
  const start=defaultStart(p,alliance),preview=startDragPreview(p,alliance,start,start);
  assert.equal(preview.blocked,false);assert.deepEqual(preview.pose,start);
  const elevated=defaultStart(PROFILES[0],alliance,2);
  for(const target of [{...elevated,z:.6},{...elevated,z:0},{x:NaN,z:Infinity,heading:NaN}]){
   assert.deepEqual(startDragPreview(p,alliance,target,start),{pose:start,blocked:true});
  }
  assert.deepEqual(startDragPreview(p,alliance,elevated,start),p.hab2Drop?{pose:elevated,blocked:false}:{pose:start,blocked:true});
 }
});
