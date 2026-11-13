import test from 'node:test';
import assert from 'node:assert/strict';
import {startDragPreview} from '../dist/start-picker.js';
import {defaultStart,legalStart} from '../dist/starts.js';
import {footprint} from '../dist/hab.js';
import {PROFILES} from '../dist/engine.js';

test('off-map drag previews keep every rotated bumper corner inside the HAB on both alliances',()=>{
 for(const p of PROFILES)for(const alliance of ['red','blue'])for(const heading of [0,Math.PI/4,Math.PI/2,Math.PI*3/4,Math.PI,-Math.PI/2,-Math.PI/4])for(const [x,z] of [[-100,-100],[-100,100],[100,-100],[100,100]]){
  const preview=startDragPreview(p,alliance,{x,z,heading}),side=alliance==='red'?-1:1;assert.equal(preview.valid,false);
  for(const q of footprint(preview.pose.x,preview.pose.z,heading)){assert.ok(side*q.x>=5.8+.024&&side*q.x<=8.23-.024);assert.ok(Math.abs(q.z)<=1.625-.024);}
 }
});

test('preview bounds do not legalize invalid drops or alter valid placements',()=>{
 for(const p of PROFILES)for(const alliance of ['red','blue']){
  const start=defaultStart(p,alliance),preview=startDragPreview(p,alliance,start);assert.equal(preview.valid,true);assert.deepEqual(preview.pose,start);assert.ok(legalStart(p,alliance,preview.pose,preview.pose.level));
  const unsupported={...defaultStart(PROFILES[0],alliance,2),z:0};assert.equal(startDragPreview(p,alliance,unsupported).valid,false);
  const bad=startDragPreview(p,alliance,{x:NaN,z:Infinity,heading:NaN});assert.equal(bad.valid,false);assert.ok(['x','z','heading'].every(k=>Number.isFinite(bad.pose[k])));
 }
 const high=PROFILES.find(p=>p.id==='high-swerve'),l2=defaultStart(PROFILES[0],'red',2);assert.equal(startDragPreview(high,'red',l2).valid,false);
});
