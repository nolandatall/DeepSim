import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,tick,PROFILES} from '../dist/engine.js';
import {legalStart} from '../dist/starts.js';
import {snapStartDrop} from '../dist/start-picker.js';
import {undersideSupport} from '../dist/hab.js';

test('L1 starts whose bumper bevel reaches L2 or L3 are rejected and drag-snap to a safe footprint',()=>{
 for(const p of PROFILES)for(const alliance of ['red','blue'])for(const z of p.buddyCapacity?[0]:[-1.1,-.5,0,.5,1.1]){
  const side=alliance==='red'?-1:1,pose={x:side*6.5,z,heading:-side*Math.PI/2};assert.equal(legalStart(p,alliance,pose,1),false);
  const snapped=snapStartDrop(p,alliance,pose);assert.ok(snapped);assert.equal(snapped.level,1);assert.ok(legalStart(p,alliance,snapped,1));
  const s=createState(p.id,alliance,undefined,'match',{startingLevel:1,startPose:snapped});assert.ok(Math.abs(undersideSupport(s.robot)-.08)<1e-8);tick(s);assert.equal(s.robot.y,.08);
 }
});
test('L3 Swerve can drive off every snapped L1 lane during Sandstorm without rising onto a higher HAB deck',()=>{
 for(const alliance of ['red','blue'])for(const z of [-1.1,-.5,0,.5,1.1]){
  const p=PROFILES.find(p=>p.id==='high-swerve'),side=alliance==='red'?-1:1,heading=-side*Math.PI/2,pose=snapStartDrop(p,alliance,{x:side*6.505,z,heading});
  const s=createState(p.id,alliance,undefined,'match',{startingLevel:1,startPose:pose});s.pieces=[];
  for(let i=0;i<120;i++){tick(s,{forward:1,referenceHeading:heading});assert.ok(s.robot.y<.15,`unexpected elevated start ${s.robot.y}`);}
  assert.ok(side*s.robot.x<5.8);assert.equal(s.breakdown.sandstorm,3);assert.equal(s.sandstormAwarded,true);
 }
});
test('old unsafe start coordinates fall back safely, while supported L2 starts retain their height and exit bonus',()=>{
 for(const alliance of ['red','blue']){const side=alliance==='red'?-1:1,heading=-side*Math.PI/2;
  const old=createState('high-swerve',alliance,undefined,'match',{startingLevel:1,startPose:{x:side*6.5,z:0,heading}});tick(old);assert.equal(old.robot.y,.08);assert.equal(old.startingLevel,1);
  const s=createState('elevator',alliance,undefined,'match',{startingLevel:2});s.pieces=[];assert.equal(s.robot.y,.23);assert.ok(Math.abs(undersideSupport(s.robot)-.23)<1e-8);
  for(let i=0;i<800&&!s.sandstormAwarded;i++)tick(s,{forward:1,referenceHeading:heading});assert.equal(s.breakdown.sandstorm,6);
 }
});
