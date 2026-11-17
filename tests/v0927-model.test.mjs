import test from 'node:test';import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createRobotModel,poseRobot} from '../dist/robot-model.js';import {PROFILES,terrainHeight} from '../dist/engine.js';
import {buddyPlatformPose,BUDDY_DECK,BUDDY_FRAME,buddyDeckHeight} from '../dist/buddy-platforms.js';
function model(){const material=new THREE.MeshBasicMaterial(),kit={mat:()=>material,metal:material,dark:material,red:material,blue:material,ink:{outlineTree(){}},hatch:()=>new THREE.Group(),cargo:()=>new THREE.Group(),box:(w,h,d,m,x,y,z,parent)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);parent.add(b);return b;},cylinder:(a,b,h,m,x,y,z,parent)=>{const c=new THREE.Mesh(new THREE.CylinderGeometry(a,b,h),m);c.position.set(x,y,z);parent.add(c);return c;}};const profile=PROFILES.find(p=>p.id==='buddy-lifter');return {m:createRobotModel(profile,'red',kit),profile};}
test('two whole rectangular buddy frames remain rigid on fixed side hinges throughout deployment and lift',()=>{
 const {m,profile}=model(),frames=m.buddy.platforms;assert.equal(frames.length,2);
 const ids=frames.map(p=>p.platform.uuid),vertices=frames.map(p=>{const out=[];p.platform.traverse(o=>{if(o.isMesh)out.push(Array.from(o.geometry.attributes.position.array));});return out;});
 for(const y of [0,.08,.56])for(let i=0;i<=100;i++){
  poseRobot(m,{x:0,y,z:0,heading:0,lift:.48,held:null},profile,{deployment:i/100,rampFold:i/100});
  assert.deepEqual(frames.map(p=>p.platform.uuid),ids);
  frames.forEach((p,j)=>{assert.deepEqual(p.platform.position.toArray(),[p.side*BUDDY_FRAME.hingeX,BUDDY_FRAME.y,0]);assert.deepEqual(p.platform.scale.toArray(),[1,1,1]);assert.equal(p.platform.children.every(o=>o.isMesh),true);const actual=[];p.platform.traverse(o=>{if(o.isMesh)actual.push(Array.from(o.geometry.attributes.position.array));});assert.deepEqual(actual,vertices[j]);});
 }
});
test('the two rectangular frames clear the carrier throughout their entire outward hinge sweep',()=>{
 const {m,profile}=model();
 for(const lift of [.24,.48,1.4,2.5])for(let i=0;i<=100;i++){
  poseRobot(m,{x:0,y:0,z:0,heading:0,lift,held:null},profile,{deployment:i/100});m.group.updateMatrixWorld(true);
  for(const p of m.buddy.platforms)p.platform.traverse(mesh=>{if(!mesh.isMesh)return;const a=mesh.geometry.attributes.position;for(let k=0;k<a.count;k++){const v=new THREE.Vector3().fromBufferAttribute(a,k).applyMatrix4(mesh.matrixWorld);assert.ok(p.side*v.x>.324||(p.side*v.x>.31&&Math.abs(v.y-BUDDY_FRAME.y)<.03),`frame entered central chassis: ${v.toArray()}`);assert.ok(!(Math.abs(v.x)<.445&&Math.abs(v.z)<.505&&v.y>.026&&v.y<.171),`frame entered bumper: ${v.toArray()}`);assert.ok(v.y>=.019);}});
 }
});
test('upright frames fold outward without translating, and remain below loaded partner bumpers',()=>{
 const {m,profile}=model();
 for(let i=0;i<=100;i++){
  const d=i/100,pose=buddyPlatformPose(d);assert.ok(pose.angle>=-.111&&pose.angle<=Math.PI/2);assert.equal(pose.hingeX,BUDDY_FRAME.hingeX);
  poseRobot(m,{x:0,y:.08,z:0,heading:0,lift:.48,held:null},profile,{deployment:d});m.group.updateMatrixWorld(true);
  for(const p of m.buddy.platforms)p.platform.traverse(mesh=>{if(!mesh.isMesh)return;const a=mesh.geometry.attributes.position;for(let k=0;k<a.count;k++){const v=new THREE.Vector3().fromBufferAttribute(a,k).applyMatrix4(mesh.matrixWorld);if(d===0)assert.ok(Math.abs(v.x)<.38&&Math.abs(v.z)<.435,`stored frame outside chassis perimeter: ${v.toArray()}`);if(d===1){const angle=p.side*pose.angle,local=v.clone().sub(new THREE.Vector3(p.side*BUDDY_DECK.offset,.08+buddyDeckHeight({robot:{y:.08},buddyRampFold:0}),0)).applyAxisAngle(new THREE.Vector3(0,0,1),-angle);assert.ok(!(Math.abs(local.x)<.445&&Math.abs(local.z)<.505&&local.y>.026&&local.y<.171),`frame penetrates loaded bumper: ${local.toArray()}`);}}});
 }
});
test('frames remain attached to the chassis hinges through heading, pitch and roll changes',()=>{
 const {m,profile}=model();
 for(const heading of [0,.8,Math.PI/2,Math.PI])for(const pitch of [-.12,0,.12])for(const roll of [-.08,0,.08]){
  poseRobot(m,{x:2,y:.3,z:-1,heading,pitch,roll,lift:1.4,held:null},profile,{deployment:.5});m.group.updateMatrixWorld(true);
  for(const p of m.buddy.platforms){const world=p.platform.getWorldPosition(new THREE.Vector3()),expected=new THREE.Vector3(p.side*BUDDY_FRAME.hingeX,BUDDY_FRAME.y,0).applyMatrix4(m.group.matrixWorld);assert.ok(world.distanceTo(expected)<1e-10);}
 }
});
