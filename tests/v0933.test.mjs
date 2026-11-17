import test from 'node:test';import assert from 'node:assert/strict';import * as THREE from '../dist/vendor/three.module.js';
import {createState,newPiece,tick,targetStatus,place} from '../dist/engine.js';
import {intakeTransferPose} from '../dist/pickup-pose.js';import {firstPersonPose} from '../dist/camera-policy.js';
import {advanceClimb,CLIMB_HANDLING,terrainHeight} from '../dist/hab.js';import {BUDDY_DEPLOY_SECONDS} from '../dist/buddy-platforms.js';
import {createRobotModel,poseRobot} from '../dist/robot-model.js';import {PROFILES} from '../dist/engine.js';
function model(p){const material=new THREE.MeshBasicMaterial(),kit={mat:()=>material,metal:material,dark:material,red:material,blue:material,ink:{outlineTree(){}},hatch:()=>new THREE.Group(),cargo:()=>new THREE.Group(),box:(w,h,d,m,x,y,z,parent)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);parent.add(b);return b;},cylinder:(a,b,h,m,x,y,z,parent)=>{const c=new THREE.Mesh(new THREE.CylinderGeometry(a,b,h),m);c.position.set(x,y,z);parent.add(c);return c;}};return createRobotModel(p,'red',kit);}
test('station and floor transfers arrive continuously at each actual robot grip and orientation',()=>{
 for(const p of PROFILES){const m=model(p);for(const heading of [-Math.PI/2,0,2.2])for(const kind of ['hatch','cargo']){
  const r={x:-4,y:.08,z:1,heading,pitch:.08,roll:-.03,lift:.7,held:null};poseRobot(m,r,p);m.group.updateMatrixWorld(true);const held=kind==='hatch'?m.heldPanel:m.heldCargo,end=held.getWorldPosition(new THREE.Vector3()),q=held.getWorldQuaternion(new THREE.Quaternion());
  for(const floor of [false,true]){const start=new THREE.Vector3(-4.4,floor?.018:.94,1.6),source=new THREE.Quaternion().setFromEuler(new THREE.Euler(floor?-Math.PI/2:0,1.1,0)),options={floorHatch:floor&&kind==='hatch'},last=intakeTransferPose(start,end,source,q,.999,options),done=intakeTransferPose(start,end,source,q,1,options);
   assert.ok(done.position.distanceTo(end)<1e-9);assert.ok(done.quaternion.angleTo(q)<1e-7);assert.ok(last.position.distanceTo(end)<.00002);assert.ok(last.quaternion.angleTo(q)<.0001);
  }
 }}
});
test('robot camera follows the elevator and shows the real held piece at the lower screen edge',()=>{
 for(const lift of [.48,1.19,1.9])for(const heading of [0,1.2,-Math.PI/2]){const r={x:0,z:0,y:.08,lift,heading},pose=firstPersonPose(r),camera=new THREE.PerspectiveCamera(86,16/9,.025,100);camera.position.set(pose.position.x,pose.position.y,pose.position.z);camera.lookAt(new THREE.Vector3(pose.target.x,pose.target.y,pose.target.z));camera.updateMatrixWorld();for(const [height,forward,radius] of [[.025,.44,.1651],[.02,.47,.2413]]){const top=new THREE.Vector3(Math.sin(heading)*forward,r.y+lift+height+radius,Math.cos(heading)*forward).project(camera);assert.ok(Math.abs(top.x)<.2&&top.y>-.95&&top.y<0,`${top.toArray()}`);}}
});
test('solo and buddy lift and traverse are deliberately slower without changing deployment timing',()=>{
 assert.equal(BUDDY_DEPLOY_SECONDS,4);
 for(const buddy of [false,true]){const handling=CLIMB_HANDLING[buddy?'buddy':'solo'],r={x:-6.24,z:0,y:.08,heading:-Math.PI/2},c={buddy,stage:'lift',stageTime:0,time:0,fromY:.08,fromHeading:r.heading,heading:r.heading,targetY:.56,targetX:-7.51,feet:[]};
  for(let i=0;i<120;i++)advanceClimb(r,c,1/60);assert.equal(c.stage,'lift');assert.ok(r.y<.68);for(let i=0;i<Math.ceil(handling.liftSeconds*60);i++)advanceClimb(r,c,1/60);assert.equal(c.stage,'traverse');const x=r.x;advanceClimb(r,c,.1);assert.ok(Math.abs(Math.abs(r.x-x)-handling.traverseSpeed*.1)<1e-8);
 }
});
test('high elevator cargo guidance permits manual ship releases and preserves the selected height',()=>{
 for(const level of [2,3])for(const alliance of ['red','blue']){const s=createState('high-swerve',alliance),side=alliance==='red'?-1:1;s.pieces=[];Object.assign(s.robot,{x:side*1.2,z:1.3,y:0,heading:Math.PI,held:'cargo',level,lift:.48+(level-1)*.71});const status=targetStatus(s);assert.equal(status.manualShip,true);assert.doesNotMatch(status.message,/only|no eligible/i);place(s);assert.equal(s.robot.held,null);assert.equal(s.robot.level,level);assert.equal(s.action,null);assert.ok(s.pieces.some(g=>g.kind==='cargo'&&g.active&&g.y>1));}
});
test('spinning bumper corners push unbraced cargo on both drives and at different tick rates',()=>{
 for(const profile of ['elevator','high-swerve'])for(const hz of [30,60,120])for(const turn of [-1,1]){const s=createState(profile);Object.assign(s.robot,{x:-4.5,z:0,y:0,heading:turn*.25});const g=newPiece('cargo',-3.93,turn*.40);s.pieces=[g];for(let i=0;i<hz;i++)tick(s,{turn},1/hz);assert.ok(Math.hypot(g.x+3.93,g.z-turn*.4)>.18);assert.ok(Math.hypot(g.vx,g.vz)<5);assert.ok(Math.hypot(s.robot.x+4.5,s.robot.z)<.025);for(let i=0;i<hz*5;i++)tick(s,{},1/hz);assert.ok(Math.hypot(g.vx,g.vz)<.03);assert.ok(g.y>=terrainHeight(g.x,g.z));}
});

test('station hatches stay in their original plane instead of flipping through the mechanism',()=>{
 const start=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2),end=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-Math.PI/2);
 for(let i=0;i<=100;i++){const pose=intakeTransferPose(new THREE.Vector3(),new THREE.Vector3(1,0,0),start,end,i/100,{twoSided:true}),normal=new THREE.Vector3(0,0,1).applyQuaternion(pose.quaternion);assert.ok(Math.abs(normal.x)>.99999);}
});
