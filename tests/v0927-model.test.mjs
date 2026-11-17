import test from 'node:test';import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createRobotModel,poseRobot} from '../dist/robot-model.js';import {PROFILES,terrainHeight} from '../dist/engine.js';
import {buddyPlatformPose,BUDDY_DECK} from '../dist/buddy-platforms.js';
function model(){const material=new THREE.MeshBasicMaterial(),kit={mat:()=>material,metal:material,dark:material,red:material,blue:material,ink:{outlineTree(){}},hatch:()=>new THREE.Group(),cargo:()=>new THREE.Group(),box:(w,h,d,m,x,y,z,parent)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);parent.add(b);return b;},cylinder:(a,b,h,m,x,y,z,parent)=>{const c=new THREE.Mesh(new THREE.CylinderGeometry(a,b,h),m);c.position.set(x,y,z);parent.add(c);return c;}};const profile=PROFILES.find(p=>p.id==='buddy-lifter');return {m:createRobotModel(profile,'red',kit),profile};}
test('decks, ramps, crossbar and nested rails stay rigid and visible at every deployment and climb pose',()=>{
 const {m,profile}=model();const shapes=[m.buddy.beam,...m.buddy.platforms.flatMap(p=>[p.platform,p.ramp,p.housing,p.middle,p.rail,p.column])],ids=shapes.map(p=>p.geometry?.uuid||p.uuid);
 for(const y of [0,.08,.56])for(const fold of [0,.5,1])for(let i=0;i<=100;i++){
  const d=i/100;poseRobot(m,{x:0,y,z:0,heading:0,lift:.48,held:null,climb:y>.2?{feet:[]}:null},profile,{deployment:d,rampFold:fold});
  assert.deepEqual(shapes.map(p=>p.geometry?.uuid||p.uuid),ids);for(const shape of shapes){assert.deepEqual(shape.scale.toArray(),[1,1,1]);assert.equal(shape.visible,true);}
  for(const p of m.buddy.platforms){assert.equal(p.ramp.parent,p.rear);assert.equal(p.platform.isGroup,true);}
 }
});
test('hinged decks and ramps clear carpet and the HAB throughout deployment and lifting',()=>{
 const {m,profile}=model();
 for(const side of [-1,1])for(const y of [.08,.56])for(const fold of [0,.25,.5,.75,1])for(let i=0;i<=100;i++){
  if(y>.2&&fold<1)continue;const d=i/100;poseRobot(m,{x:side*(y>.2?7.51:6.24),y,z:0,pitch:.12,roll:-.08,heading:side*Math.PI/2,lift:.48,held:null},profile,{deployment:d,rampFold:fold});m.group.updateMatrixWorld(true);
  for(const part of m.buddy.platforms)for(const shape of [part.platform,part.ramp]){shape.traverse(mesh=>{if(!mesh.isMesh)return;const a=mesh.geometry.attributes.position;for(let k=0;k<a.count;k++){const v=new THREE.Vector3().fromBufferAttribute(a,k).applyMatrix4(mesh.matrixWorld);assert.ok(v.y>=terrainHeight(v.x,v.z)-.001,`deck/ramp penetrated surface: ${v.y} at ${v.x},${v.z}`);}});}
 }
});
test('nested support tubes retain overlap and never scale to create extra material',()=>{
 const stow=buddyPlatformPose(0,.08),open=buddyPlatformPose(1,.08);assert.equal(stow.angle,Math.PI);assert.equal(open.angle,0);assert.ok(Math.abs(open.x-1.12)<1e-10);
 for(let i=0;i<=100;i++){const p=buddyPlatformPose(i/100,.08),middle=.15+.38*p.reach,rail=.15+.76*p.reach;assert.ok(middle-.25<.40);assert.ok(rail-.25<middle+.25);assert.ok(rail+.25>=p.x-.01);}
});

test('stored ladder leaves and pins fit inside the bumper footprint instead of protruding as wings',()=>{
 const {m,profile}=model();poseRobot(m,{x:0,y:0,z:0,heading:0,lift:.48,held:null},profile,{deployment:0});m.group.updateMatrixWorld(true);
 for(const p of m.buddy.platforms)p.platform.traverse(mesh=>{if(!mesh.isMesh)return;const a=mesh.geometry.attributes.position;for(let k=0;k<a.count;k++){const v=new THREE.Vector3().fromBufferAttribute(a,k).applyMatrix4(mesh.matrixWorld);assert.ok(Math.abs(v.x)<.445&&Math.abs(v.z)<.506);}});
});

test('lateral deployment tubes run below the carrier bumper instead of through the partner bumpers',()=>{
 const {m,profile}=model();poseRobot(m,{x:0,y:0,z:0,heading:0,lift:.48,held:null},profile,{deployment:1});m.group.updateMatrixWorld(true);
 for(const p of m.buddy.platforms)for(const mesh of [p.housing,p.middle,p.rail]){const a=mesh.geometry.attributes.position;for(let k=0;k<a.count;k++){const v=new THREE.Vector3().fromBufferAttribute(a,k).applyMatrix4(mesh.matrixWorld);assert.ok(v.y>.001&&v.y<.026);}}
});
