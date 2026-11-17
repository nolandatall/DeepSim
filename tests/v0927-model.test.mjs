import test from 'node:test';import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createRobotModel,poseRobot} from '../dist/robot-model.js';import {PROFILES,terrainHeight} from '../dist/engine.js';
import {buddyPlatformPose,BUDDY_DECK,BUDDY_FRAME,buddyDeckHeight,buddyFramePose,buddySupportPose} from '../dist/buddy-platforms.js';
function model(){const material=new THREE.MeshBasicMaterial(),kit={mat:()=>material,metal:material,dark:material,red:material,blue:material,ink:{outlineTree(){}},hatch:()=>new THREE.Group(),cargo:()=>new THREE.Group(),box:(w,h,d,m,x,y,z,parent)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);parent.add(b);return b;},cylinder:(a,b,h,m,x,y,z,parent)=>{const c=new THREE.Mesh(new THREE.CylinderGeometry(a,b,h),m);c.position.set(x,y,z);parent.add(c);return c;}};const profile=PROFILES.find(p=>p.id==='buddy-lifter');return {m:createRobotModel(profile,'red',kit),profile};}
test('two whole rectangular buddy frames remain rigid on fixed side hinges throughout deployment and lift',()=>{
 const {m,profile}=model(),frames=m.buddy.platforms;assert.equal(frames.length,2);
 const ids=frames.map(p=>p.platform.uuid),vertices=frames.map(p=>{const out=[];p.platform.traverse(o=>{if(o.isMesh)out.push(Array.from(o.geometry.attributes.position.array));});return out;});
 for(const y of [0,.08,.56])for(let i=0;i<=100;i++){
  poseRobot(m,{x:0,y,z:0,heading:0,lift:.48,held:null},profile,{deployment:i/100,rampFold:i/100});
  assert.deepEqual(frames.map(p=>p.platform.uuid),ids);
  frames.forEach((p,j)=>{assert.deepEqual(p.platform.position.toArray(),[p.side*BUDDY_FRAME.hingeX,BUDDY_FRAME.y,BUDDY_FRAME.z]);assert.deepEqual(p.platform.scale.toArray(),[1,1,1]);assert.equal(p.platform.children.every(o=>o.isMesh),true);const actual=[];p.platform.traverse(o=>{if(o.isMesh)actual.push(Array.from(o.geometry.attributes.position.array));});assert.deepEqual(actual,vertices[j]);});
 }
});
test('low frames clear the segmented carrier bumpers throughout their whole hinge sweep',()=>{
 const {m,profile}=model(),tri=new THREE.Triangle(),v=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
 for(let i=0;i<=100;i+=2){poseRobot(m,{x:-6.24,y:.08,z:0,heading:-Math.PI/2,lift:.48,held:null},profile,{deployment:i/100});m.group.updateMatrixWorld(true);
  for(const p of m.buddy.platforms){const inverse=p.platform.matrixWorld.clone().invert(),f=BUDDY_FRAME,boxes=[];
   for(const x of [0,p.side*f.width])boxes.push(new THREE.Box3(new THREE.Vector3(x-f.tube/2,-f.tube/2,-f.length/2),new THREE.Vector3(x+f.tube/2,f.tube/2,f.length/2)));
   for(const z of [-f.length/2,f.length/2])boxes.push(new THREE.Box3(new THREE.Vector3(Math.min(0,p.side*f.width),-f.tube/2,z-f.tube/2),new THREE.Vector3(Math.max(0,p.side*f.width),f.tube/2,z+f.tube/2)));
   m.bumper.traverse(mesh=>{if(!mesh.isMesh)return;const pos=mesh.geometry.attributes.position,index=mesh.geometry.index,transform=inverse.clone().multiply(mesh.matrixWorld),count=index?index.count:pos.count;for(let k=0;k<count;k+=3){for(let j=0;j<3;j++)v[j].fromBufferAttribute(pos,index?index.getX(k+j):k+j).applyMatrix4(transform);tri.set(...v);for(const box of boxes)assert.equal(box.intersectsTriangle(tri),false,`frame/bumper overlap at ${(i/100).toFixed(2)}`);}});
  }
 }
});
test('upright frames fold outward without translating, and remain below loaded partner bumpers',()=>{
 const {m,profile}=model();
 for(let i=0;i<=100;i++){
  const d=i/100,pose=buddyPlatformPose(d);assert.ok(pose.angle>=-.111&&pose.angle<=Math.PI/2);assert.equal(pose.hingeX,BUDDY_FRAME.hingeX);
  poseRobot(m,{x:0,y:.08,z:0,heading:0,lift:.48,held:null},profile,{deployment:d});m.group.updateMatrixWorld(true);
  for(const p of m.buddy.platforms)p.platform.traverse(mesh=>{if(!mesh.isMesh)return;const a=mesh.geometry.attributes.position;for(let k=0;k<a.count;k++){const v=new THREE.Vector3().fromBufferAttribute(a,k).applyMatrix4(mesh.matrixWorld);if(d===0)assert.ok(Math.abs(v.x)<.38&&Math.abs(v.z)<.435,`stored frame outside chassis perimeter: ${v.toArray()}`);if(d===1){assert.ok(v.y>=terrainHeight(v.x,v.z)-.001);}}});
 }
});
test('frames remain attached to the chassis hinges through heading, pitch and roll changes',()=>{
 const {m,profile}=model();
 for(const heading of [0,.8,Math.PI/2,Math.PI])for(const pitch of [-.12,0,.12])for(const roll of [-.08,0,.08]){
  poseRobot(m,{x:2,y:.3,z:-1,heading,pitch,roll,lift:1.4,held:null},profile,{deployment:.5});m.group.updateMatrixWorld(true);
  for(const p of m.buddy.platforms){const world=p.platform.getWorldPosition(new THREE.Vector3()),expected=new THREE.Vector3(p.side*BUDDY_FRAME.hingeX,BUDDY_FRAME.y,BUDDY_FRAME.z).applyMatrix4(m.group.matrixWorld);assert.ok(world.distanceTo(expected)<1e-10);}
 }
});
