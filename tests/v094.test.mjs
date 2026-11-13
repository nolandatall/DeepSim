import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createState,place,collect,tick,newPiece,portAnchor,snapshot,validateReplay,habLevel} from '../dist/engine.js';
import {terrainHeight,bodyContacts} from '../dist/hab.js';
import {oppositeRocketPort} from '../dist/rocket-routing.js';
import {fieldMarkings} from '../dist/field-markings.js';
import {createRocket} from '../dist/rocket-model.js';
import {launchShipCargo} from '../dist/ship-shots.js';
const advance=(s,n=240,input={})=>{for(let i=0;i<n;i++)tick(s,input);};
function aim(s,p,kind='cargo',distance=.91){const a=portAnchor(p,kind);Object.assign(s.robot,{x:a.x+a.nx*distance,z:a.z+a.nz*distance,y:0,heading:Math.atan2(-a.nx,-a.nz),held:kind,lift:a.y});}

test('uncovered rocket levels accept cargo attempts and release through either chosen face for zero points',()=>{
 for(const alliance of ['red','blue'])for(const level of [1,2,3])for(const seed of [1,11000]){
  const s=createState('elevator',alliance,1,'sandbox',{shotSeed:seed});s.pieces=[];
  const p=s.ports.find(p=>p.alliance===alliance&&p.structure==='rocket'&&p.level===level&&p.nx<0),other=oppositeRocketPort(s.ports,p);p.hatch=other.hatch=false;
  aim(s,p);s.robot.level=level;place(s);assert.ok(s.assist);advance(s);
  const route=s.events.find(e=>e.type==='cargo-route');assert.equal(route.destinationPortId,seed===1?p.id:other.id);
  assert.equal(s.score[alliance],0);assert.equal(s.scored.cargo,0);assert.ok(!p.cargo&&!other.cargo);assert.ok(s.pieces.some(g=>g.active&&g.kind==='cargo'));
 }
});

test('floor pickups cancel when backing or strafing out of reach, during lowering and transfer',()=>{
 for(const kind of ['cargo','hatch'])for(const stage of ['lower','transfer'])for(const input of [{forward:-1},{strafe:1}]){
  const s=createState('ground-swerve');s.selectedPiece=kind;Object.assign(s.robot,{x:4,z:1,y:0,heading:0});s.pieces=[newPiece(kind,4,1.7)];collect(s);assert.ok(s.action);
  if(stage==='transfer'){for(let i=0;i<120&&s.action?.stage!=='transfer';i++)tick(s);assert.equal(s.action?.stage,'transfer');}
  advance(s,75,{...input,referenceHeading:0});assert.equal(s.action,null);assert.equal(s.robot.held,null);assert.ok(s.pieces[0].active);assert.ok(Math.hypot(s.pieces[0].x-4,s.pieces[0].z-1.7)<1,'piece stays near pickup instead of following robot');
 }
});

test('missing or deactivated pickup pieces cannot produce held cargo',()=>{
 const s=createState('ground-swerve');s.selectedPiece='cargo';Object.assign(s.robot,{x:4,z:1,y:0,heading:0});s.pieces=[newPiece('cargo',4,1.7)];collect(s);s.pieces[0].active=false;advance(s);assert.equal(s.robot.held,null);assert.equal(s.action,null);
});

test('L1 side ramps rise smoothly, support tilted robots and count as L1 on both alliances',()=>{
 for(const side of [-1,1])for(const lane of [-1,1]){
  assert.equal(terrainHeight(side*6.5,lane*1.915),0);assert.ok(Math.abs(terrainHeight(side*6.5,lane*1.77)-.04)<1e-10);assert.equal(terrainHeight(side*6.5,lane*1.625),.08);
  const s=createState('elevator',side<0?'red':'blue');s.pieces=[];Object.assign(s.robot,{x:side*6.5,z:lane*2.5,y:0,heading:lane<0?0:Math.PI});let tilted=false;
  for(let i=0;i<180&&Math.abs(s.robot.z)>1.10;i++){tick(s,{forward:1});tilted||=Math.abs(s.robot.pitch)>.04;for(const q of bodyContacts(s.robot))assert.ok(q.y>=terrainHeight(q.x,q.z)-1e-7);}
  advance(s,40);assert.ok(tilted);assert.equal(habLevel(s),1);
 }
});

test('field markings have all 32 white alignment lines and four full-width alliance-colored lines',()=>{
 const m=fieldMarkings(createState().ports),white=m.filter(m=>m.type==='alignment'),colored=m.filter(m=>m.type==='alliance');assert.equal(white.length,32);assert.ok(white.every(m=>m.length===.4572&&m.width===.0508));assert.equal(colored.length,4);assert.deepEqual(colored.map(m=>m.x).sort((a,b)=>a-b),[-5.8,-.23,.23,5.8]);assert.ok(colored.every(m=>m.length===8.23));
});

test('rocket scoring apertures belong to three flat panels with actual cutouts',()=>{
 const scene=new THREE.Scene(),material=new THREE.MeshBasicMaterial(),box=(w,h,d,m,x,y,z,parent=scene)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);parent.add(o);return o;};
 createRocket(-1,-3.55,{scene,box,mat:()=>material,metal:material,dark:material,cream:material,red:material,blue:material});const panels=[];scene.traverse(o=>{if(o.name==='rocket-flat-panel')panels.push(o);});assert.equal(panels.length,3);
 for(const p of panels){assert.equal(p.geometry.parameters.shapes.holes.length,3);const a=p.geometry.attributes.position;for(let i=0;i<a.count;i++)assert.ok(a.getZ(i)>=-1e-6&&a.getZ(i)<=.016001);}
});

test('cargo-ship shots enter all eight bays on both alliances without translating or turning the robot',()=>{
 for(const alliance of ['red','blue'])for(const id of createState().ports.filter(p=>p.alliance===alliance&&p.structure==='ship').map(p=>p.id)){
  const s=createState('elevator',alliance);s.pieces=[];const p=s.ports.find(p=>p.id===id);p.hatch=true;aim(s,p);const pose=[s.robot.x,s.robot.z,s.robot.heading];place(s);assert.equal(s.assist,null);assert.equal(s.flights[0].physics,'ship');
  advance(s);assert.equal(p.cargo,true,id);assert.equal(s.score[alliance],3,id);assert.ok([s.robot.x,s.robot.z,s.robot.heading].every((v,i)=>Math.abs(v-pose[i])<1e-10));
 }
});

test('cargo-ship shot aim and momentum determine flight, and a shot facing away misses',()=>{
 const s=createState();s.pieces=[];const p=s.ports.find(p=>p.id==='red-ship-front--0.37');p.hatch=true;aim(s,p);s.robot.heading+=Math.PI;place(s);assert.equal(s.assist,null);const f=s.flights[0];assert.ok(f.vx<0);advance(s);assert.equal(s.score.red,0);assert.equal(p.cargo,false);assert.equal(s.notice,'Not scored');assert.ok(s.pieces.some(g=>g.kind==='cargo'&&g.active));
 const r={x:4,z:2,y:0,lift:1.04,heading:0,vx:2,vz:1},shot=launchShipCargo(r,p.id);assert.equal(shot.vx,1.3);assert.equal(shot.vz,2.45);
});

test('cargo-ship shot raises the intake gradually while driving stays under manual control',()=>{
 const s=createState('swerve');s.pieces=[];const p=s.ports.find(p=>p.id==='red-ship-front--0.37');p.hatch=true;aim(s,p);s.robot.lift=.48;place(s);assert.equal(s.action.type,'shoot');assert.equal(s.flights.length,0);const z=s.robot.z;
 for(let i=0;i<120&&!s.flights.length;i++)tick(s,{strafe:1,referenceHeading:Math.PI/2});assert.ok(s.flights.length);assert.ok(s.robot.lift>.99);assert.notEqual(s.robot.z,z);assert.equal(s.assist,null);assert.ok(Math.abs(s.flights[0].z-s.robot.z)<.1);advance(s);assert.equal(s.score.red,0);
});

test('cargo-ship shots without a hatch roll out after Sandstorm, while flight metadata survives replay',()=>{
 const s=createState();s.pieces=[];const p=s.ports.find(p=>p.id==='red-ship-front--0.37');p.hatch=false;aim(s,p);place(s);const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:0,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.flights[0].physics,'ship');advance(s);assert.equal(s.score.red,0);assert.equal(p.cargo,false);assert.equal(s.notice,'Not scored');assert.ok(s.pieces.some(g=>g.active));
});

test('rolling cargo loses speed and spin to carpet friction and comes to rest',()=>{
 const s=createState();Object.assign(s.robot,{x:-7,z:0});const g=newPiece('cargo',4,2);g.vx=1;g.wz=-1/.1651;s.pieces=[g];let previous=2;
 for(let i=0;i<240;i++){tick(s);const speed=Math.hypot(g.vx,g.vz);assert.ok(speed<=previous+1e-8);previous=speed;}assert.ok(Math.hypot(g.vx,g.vz)<.001);assert.ok(Math.abs(g.wz)<.01);assert.ok(g.x<5.2);
});
