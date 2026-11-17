import test from 'node:test';import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createState,place,tick,portAnchor,PROFILES,snapshot,validateReplay} from '../dist/engine.js';
import {buddySweepBlocked} from '../dist/buddy-platforms.js';
import {createRobotModel,poseRobot,poseHatchPlacement} from '../dist/robot-model.js';
import {createLiveView} from '../dist/live-view.js';import {createReplaySampler} from '../dist/replay-playback.js';
function model(profile){const material=new THREE.MeshBasicMaterial(),kit={mat:()=>material,metal:material,dark:material,red:material,blue:material,ink:{outlineTree(){}},hatch:()=>new THREE.Group(),cargo:()=>new THREE.Group(),box:(w,h,d,m,x,y,z,parent)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);parent.add(b);return b;},cylinder:(a,b,h,m,x,y,z,parent)=>{const c=new THREE.Mesh(new THREE.CylinderGeometry(a,b,h),m);c.position.set(x,y,z);parent.add(c);return c;}};return createRobotModel(profile,'red',kit);}
test('buddy side-frame sweep detects a raised bar hitting a robot before the frame reaches the floor',()=>{
 const s=createState('buddy-lifter');Object.assign(s.robot,{x:0,y:0,z:0,heading:0});s.partners=[{x:1.13,y:0,z:0,heading:0,stage:'idle'}];s.buddyDeployment=.35;assert.ok(buddySweepBlocked(s,.36));s.buddyDeployment=.36;assert.ok(buddySweepBlocked(s,.35));s.partners[0].z=2;assert.equal(buddySweepBlocked(s,.36),false);
});
test('hatch mechanism reaches the exact mounted plane continuously at every scoring height and face',()=>{
 for(const profile of PROFILES){const m=model(profile);for(const alliance of ['red','blue']){const s=createState(profile.id,alliance);for(const port of s.ports.filter(p=>p.alliance===alliance&&(p.structure==='ship'||p.level<=profile.maxLevel))){
  const a=portAnchor(port),r={...s.robot,x:a.x+a.nx*.91,y:0,z:a.z+a.nz*.91,heading:Math.atan2(-a.nx,-a.nz)+.025,lift:a.y,held:'hatch',pitch:.01,roll:-.01};let last=null;
  for(let i=0;i<=32;i++){poseRobot(m,r,profile);poseHatchPlacement(m,a,i/32);const point=m.heldPanel.getWorldPosition(new THREE.Vector3());if(last)assert.ok(point.distanceTo(last)<.025);last=point;}
  assert.ok(last.distanceTo(new THREE.Vector3(a.x+a.nx*.025,a.y,a.z+a.nz*.025))<1e-9,`${profile.id} ${port.id}`);
  assert.ok(m.tool.position.z>.35&&m.tool.position.z<.5);assert.deepEqual(m.tool.scale.toArray(),[1,1,1]);
 }}}
});
test('a hatch remains held until its placing stroke is complete, then the tool retracts and replay preserves the motion',()=>{
 const s=createState('high-swerve');s.shotSeed=1;const port=s.ports.find(p=>p.alliance==='red'&&p.structure==='rocket'&&p.level===2),a=portAnchor(port);Object.assign(s.robot,{x:a.x+a.nx*.91,z:a.z+a.nz*.91,y:0,heading:Math.atan2(-a.nx,-a.nz),level:2,lift:a.y,held:'hatch'});place(s);let reached=false,frames=[];
 for(let i=0;i<360&&s.robot.held;i++){tick(s);if(s.robot.held&&s.robot.placementProgress>=.999){reached=true;assert.equal(port.hatch,false);frames.push({time:s.elapsed,state:snapshot(s)});}}
 assert.equal(reached,true);assert.equal(port.hatch,true);assert.equal(s.robot.held,null);assert.equal(s.robot.placementProgress,1);frames.push({time:s.elapsed,state:snapshot(s)});const replay=validateReplay({format:'deepspacesim-replay-v2',frames});assert.equal(replay.frames.at(-1).state.robot.placementPortId,port.id);
 const live=createLiveView();live.capture(s);tick(s);const v=live.sample(s,.5);assert.ok(v.robot.placementProgress>s.robot.placementProgress&&v.robot.placementProgress<1);
 const sample=createReplaySampler(replay);assert.ok(sample(0,replay.frames[0].time).robot.placementProgress>=.999);for(let i=0;i<30;i++)tick(s);assert.equal(s.robot.placementProgress,0);assert.equal(s.robot.placementPortId,undefined);
});
