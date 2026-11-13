import test from 'node:test';
import assert from 'node:assert/strict';
import {createLiveView} from '../dist/live-view.js';
import {createFramePacer} from '../dist/frame-pacing.js';
import {createVisualChangeTracker} from '../dist/visual-change.js';
import {createCargoInstances} from '../dist/cargo-instances.js';
import {createIllustratedMaterials} from '../dist/ink.js';
import {createState,tick,snapshot,newPiece} from '../dist/engine.js';
import {normalizeSettings,loadSettings} from '../dist/settings-core.js';
import * as THREE from '../dist/vendor/three.module.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('high-refresh rendering produces distinct intermediate poses without changing physics speed',()=>{
 let end;
 for(const fps of [60,90,120,144]){
  const s=createState('swerve'),live=createLiveView();s.pieces=[];Object.assign(s.robot,{x:3,z:1.7,y:0,heading:Math.PI/2});let accumulator=0,previous=3,changes=0,ticks=0;live.reset(s);
  for(let frame=0;frame<fps;frame++){
   accumulator+=1/fps;while(accumulator>=1/60-1e-12){live.capture(s);tick(s,{forward:1,referenceHeading:Math.PI/2});accumulator-=1/60;ticks++;}
   const view=live.sample(s,accumulator*60);if(view.robot.x>previous+1e-8)changes++;previous=view.robot.x;
  }
  assert.equal(ticks,60);if(end)near(s.robot.x,end);end=s.robot.x;assert.ok(changes>=fps-2,`${fps}: ${changes} distinct moving frames`);
 }
});
test('live interpolation leaves engine state untouched and keeps scoring, ownership, teleport and climb-stage changes authoritative',()=>{
 const s=createState(),live=createLiveView();s.pieces=[newPiece('cargo',3,2)];Object.assign(s.robot,{x:3,z:1,y:0,heading:Math.PI-.02});live.capture(s);s.robot.x=3.1;s.robot.heading=-Math.PI+.02;s.pieces[0].x=3.2;
 const original=snapshot(s),v=live.sample(s,.5);near(v.robot.x,3.05);near(Math.abs(v.robot.heading),Math.PI);near(v.pieces[0].x,3.1);assert.deepEqual(snapshot(s),original);
 live.capture(s);s.robot.held='cargo';s.pieces[0].active=false;s.score.red+=3;const held=live.sample(s,.1);assert.equal(held.robot.held,'cargo');assert.equal(held.pieces[0].active,false);assert.equal(held.score.red,s.score.red);
 s.assist={type:'station',stage:'transfer',time:1,stageTime:.1};live.capture(s);s.assist.time=1.2;s.assist.stageTime=.3;near(live.sample(s,.5).assist.stageTime,.2);assert.equal(s.assist.stageTime,.3);s.assist.stage='approach';near(live.sample(s,.5).assist.stageTime,.3);
 live.capture(s);s.robot.x=-6;near(live.sample(s,.5).robot.x,-6);const different=createState();near(live.sample(different,.5).robot.x,different.robot.x);
});
test('frame caps preserve their intended cadence with faster displays and small callback jitter',()=>{
 for(const [refresh,cap] of [[120,90],[144,120],[144,60],[120,120],[60,120],[120,0]]){
  const p=createFramePacer();let draws=0;for(let i=0;i<refresh*10;i++){const now=i*1000/refresh+(i%2?.15:-.15);p.observe(now);if(p.due(now,cap))draws++;}
  assert.ok(Math.abs(draws-Math.min(refresh,cap||refresh)*10)<=2,`${refresh}/${cap}: ${draws}`);assert.ok(Math.abs(p.refreshHz()-refresh)<6);
 }
});
test('change tracking notices port, pickup, climb, camera and replay changes and sleeps on unchanged frames',()=>{
 const s=createState(),changed=createVisualChangeTracker(),check=()=>changed(s,'game','follow',0,1280,720);assert.ok(check());assert.equal(check(),false);
 s.ports[0].hatch=!s.ports[0].hatch;assert.ok(check());assert.equal(check(),false);s.pieces[0].x+=.02;assert.ok(check());s.robot.climb={stage:'retract',feet:[{y:.56}]};assert.ok(check());s.robot.climb.feet[0].y+=.1;assert.ok(check());assert.equal(check(),false);assert.ok(changed(s,'game','stable',1,1280,720));
});
test('loose cargo share two instanced draws while retaining individual poses, squash, visibility and pool growth',()=>{
 const scene=new THREE.Scene(),geometry=new THREE.SphereGeometry(.165,16,12),material=new THREE.MeshBasicMaterial(),outline=new THREE.MeshBasicMaterial({side:THREE.BackSide}),pool=createCargoInstances(scene,geometry,material,outline);
 const objects=Array.from({length:65},(_,i)=>{const o=new THREE.Object3D();o.userData.kind='cargo';o.position.set(i*.5,.2,2);o.rotation.y=i*.1;o.scale.z=i%2?.86:1;return o;});objects[3].visible=false;pool.update(objects);assert.equal(pool.meshes().length,2);for(const mesh of pool.meshes()){assert.equal(mesh.count,64);const matrix=new THREE.Matrix4();mesh.getMatrixAt(1,matrix);objects[1].updateMatrix();for(let i=0;i<16;i++)assert.ok(Math.abs(matrix.elements[i]-objects[1].matrix.elements[i])<1e-6);}
 for(let i=0;i<100;i++){const o=new THREE.Object3D();o.userData.kind='cargo';objects.push(o);}pool.update(objects);assert.ok(pool.meshes()[0].instanceMatrix.count>=164);assert.equal(scene.children.length,2);pool.update([]);assert.ok(pool.meshes().every(m=>!m.visible&&m.count===0));
});
test('shared illustrated materials join batches without conflating different sidedness or transparency',()=>{
 const ink=createIllustratedMaterials();assert.equal(ink.material('#ffffff'),ink.material('#ffffff'));assert.notEqual(ink.material('#ffffff'),ink.material('#ffffff',{side:THREE.DoubleSide}));assert.notEqual(ink.material('#ffffff'),ink.material('#ffffff',{transparent:true,opacity:.5}));
});
test('display refresh is the fresh-install default while saved FPS caps and key bindings are preserved',()=>{
 assert.equal(normalizeSettings().fpsCap,0);const data={fpsCap:60,keys:{KeyE:'ShiftLeft',ShiftLeft:'KeyE'}};const settings=loadSettings({getItem:()=>JSON.stringify(data)});assert.equal(settings.fpsCap,60);assert.equal(settings.keys.KeyE,'ShiftLeft');assert.equal(normalizeSettings({fpsCap:120}).fpsCap,120);
});
