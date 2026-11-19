import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,newPiece,tick,PROFILES,collect,robotBlocked} from '../dist/engine.js';
import {cargoCompressionAlong,updateGamePieces} from '../dist/cargo-physics.js';
import {LOADING_STATIONS,STATION_COLLIDERS} from '../dist/loading-stations.js';
import {robotCargoBoxes,robotCargoFrame,sphereBoxContact} from '../dist/robot-colliders.js';
import {FONT_OPTIONS,applyFont} from '../dist/font-options.js';
import {normalizeSettings,loadSettings} from '../dist/settings-core.js';
const R=.1651;
function clearRobot(s,g){
 const frame=robotCargoFrame(s.robot),p=PROFILES.find(p=>p.id===s.profileId);
 for(const [index,box] of robotCargoBoxes(s.robot,p).entries()){
  const hit=sphereBoxContact(frame.point(g),box,R);
  if(!hit)continue;
  const normal=frame.normal(hit.nx,hit.ny,hit.nz);
  const deformation=index===0&&Math.abs(normal.y)<=.45?cargoCompressionAlong(g,normal):0;
  assert.ok(hit.depth-deformation<.001,`${s.profileId} cargo overlaps robot ${JSON.stringify(hit)} at ${JSON.stringify(g)}`);
 }
}
function clearStations(g){for(const b of STATION_COLLIDERS){const hit=sphereBoxContact(g,b,R);assert.ok(!hit||hit.depth<.001);}}

test('loose cargo rebounds clear of all four loading stations, including legacy cargo in the rear pocket',()=>{
 for(const st of LOADING_STATIONS)for(const height of [R,.48,.94])for(const inside of [false,true]){
  const s=createState();Object.assign(s.robot,{x:0,z:2});const g=newPiece('cargo',st.side*(inside?8.04:7.45),st.z,height);g.vx=st.side*5;s.pieces=[g];
  for(let i=0;i<120;i++){tick(s);clearStations(g);assert.ok(Math.abs(g.x)<=8.23-R-.009+1e-7);}
  assert.ok(st.side*g.x<7.9-R+.001);
 }
});
test('robot pressure against station and rocket keeps cargo out of chassis and elevator on every archetype',()=>{
 for(const p of PROFILES)for(const side of [-1,1])for(const fixture of ['station','rocket']){
  const s=createState(p.id,side<0?'red':'blue'),g=newPiece('cargo',side*(fixture==='station'?7.7:2.44),fixture==='station'?-2.85:-2.82);
  Object.assign(s.robot,{x:g.x-(fixture==='station'?side*.65:0),z:g.z+(fixture==='rocket'?.65:0),y:0,heading:fixture==='station'?side*Math.PI/2:Math.PI,held:null});s.pieces=[g];
  for(let i=0;i<150;i++){tick(s,{forward:1,referenceHeading:s.robot.heading});clearStations(g);clearRobot(s,g);}
  assert.ok(Number.isFinite(s.robot.x)&&Number.isFinite(g.y));
 }
});
test('cargo collides with the elevator back and moving intake at low and high heights, with robot tilt',()=>{
 for(const lift of [.48,1.19,1.90])for(const heading of [0,.7,Math.PI])for(const tilt of [0,.16]){
  const s=createState('high-swerve');Object.assign(s.robot,{x:4,z:0,y:0,heading,lift,pitch:tilt,roll:-tilt,held:null,vx:0,vz:0});
  const frame=robotCargoFrame(s.robot),local={x:0,y:lift,z:-.11},world=frame.normal(local.x,local.y,local.z),g=newPiece('cargo',4+world.x,world.z,world.y);s.pieces=[g];
  for(let i=0;i<20;i++)updateGamePieces(s,1/60,PROFILES.find(p=>p.id===s.profileId));clearRobot(s,g);
 }
});
test('an intentional floor intake still collects cargo despite the added manipulator collision surfaces',()=>{
 for(const p of PROFILES.filter(p=>p.floorCargo)){
  const s=createState(p.id);Object.assign(s.robot,{x:4,z:1,y:0,heading:0,held:null});s.selectedPiece='cargo';s.pieces=[newPiece('cargo',4,1.64)];collect(s);
  for(let i=0;i<180&&!s.robot.held;i++)tick(s);assert.equal(s.robot.held,'cargo',p.id);
 }
});
test('font choices normalize, persist through existing settings, and use only the approved family list',()=>{
 for(const f of FONT_OPTIONS){const prefs=normalizeSettings({font:f.id,fpsCap:120});assert.equal(prefs.font,f.id);const stored=loadSettings({getItem:()=>JSON.stringify(prefs)});assert.equal(stored.font,f.id);assert.equal(stored.fpsCap,120);
  const values={},root={style:{setProperty:(k,v)=>values[k]=v},dataset:{}};applyFont(f.id,root);assert.equal(values['--ui-font'],f.family);assert.equal(root.dataset.font,f.id);
 }
 assert.equal(normalizeSettings({font:'injected-family'}).font,'orbitron');assert.equal(normalizeSettings().font,'orbitron');
});

test('a cluster squeezed against a rocket neither enters the robot nor pushes it into a structure',()=>{
 const s=createState('high-swerve');Object.assign(s.robot,{x:-2.44,z:-2.12,heading:Math.PI,y:0,held:null});s.pieces=[newPiece('cargo',-2.44,-2.82),newPiece('cargo',-2.11,-2.88),newPiece('cargo',-2.77,-2.88)];
 for(let i=0;i<240;i++){tick(s,{forward:1,turn:Math.sin(i/20)*.2,referenceHeading:s.robot.heading});assert.equal(robotBlocked(s.robot.x,s.robot.z,s.robot.heading),false);for(const g of s.pieces){clearRobot(s,g);assert.ok([g.x,g.y,g.z,g.vx,g.vy,g.vz].every(Number.isFinite));}}
});
test('cargo colliding with practice partners stays finite without partner velocity or lift fields',()=>{
 const s=createState('buddy-lifter','red',1,'match');const p=s.partners[0];s.pieces=[newPiece('cargo',p.x+.5,p.z,p.y+.17)];s.pieces[0].vx=-1;
 for(let i=0;i<180;i++){tick(s);assert.ok(s.pieces.every(g=>[g.x,g.y,g.z,g.vx,g.vy,g.vz].every(Number.isFinite)));}
});
