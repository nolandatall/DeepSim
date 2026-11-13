import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,PROFILES,tick,collect} from '../dist/engine.js';
import {LOADING_STATIONS,loadingStationOverlap,STATION_APPROACH_X} from '../dist/loading-stations.js';
const setup=(profile,station,offset=0)=>{
 const s=createState(profile.id,station.side<0?'red':'blue');s.pieces=[];
 Object.assign(s.robot,{x:station.side*6.8,z:station.z+offset,y:0,heading:station.side*Math.PI/2,held:null,vx:0,vz:0,driveVelocity:0,omega:0});return s;
};
const safeTick=(s,input={})=>{tick(s,input);assert.ok(loadingStationOverlap(s.robot.x,s.robot.z,s.robot.heading)<1e-8,`overlap at ${JSON.stringify({profile:s.profileId,x:s.robot.x,z:s.robot.z,heading:s.robot.heading})}`);};
test('all archetypes stop before every feeder shelf and can reverse away',()=>{
 for(const p of PROFILES)for(const station of LOADING_STATIONS){
  const s=setup(p,station);const input={forward:1,referenceHeading:station.side*Math.PI/2};
  for(let i=0;i<180;i++)safeTick(s,input);
  const stopped=Math.abs(s.robot.x);assert.ok(stopped<7.291&&stopped>7.1);
  for(let i=0;i<90;i++)safeTick(s,{...input,forward:-1});assert.ok(Math.abs(s.robot.x)<stopped-.5);
 }
});
test('angled approaches and manual turns cannot sweep bumpers or intakes through feeder frames',()=>{
 for(const id of ['elevator','high-swerve'])for(const station of LOADING_STATIONS)for(const offset of [-.5,.5]){
  const s=setup(PROFILES.find(p=>p.id===id),station,offset);s.robot.heading+=offset*.5;
  for(let i=0;i<150;i++)safeTick(s,{forward:1,referenceHeading:s.robot.heading});
  for(const turn of [-1,1])for(let i=0;i<120;i++)safeTick(s,{turn});
 }
});
test('both feeder pieces remain reachable after driving against the boundary, including assisted turning',()=>{
 for(const p of PROFILES)for(const station of LOADING_STATIONS)for(const kind of p.hatchOnly?['hatch']:['hatch','cargo']){
  const s=setup(p,station);s.selectedPiece=kind;
  for(let i=0;i<150;i++)safeTick(s,{forward:1,referenceHeading:s.robot.heading});
  assert.match(collect(s),/Aligning/);for(let i=0;i<600&&!s.robot.held;i++)safeTick(s);
  assert.equal(s.robot.held,kind,`${p.id} ${station.side} ${station.z} ${kind}`);assert.ok(Math.abs(Math.abs(s.robot.x)-STATION_APPROACH_X)<.06);
 }
 // Previously saved or interrupted states inside the station can back out.
 for(const station of LOADING_STATIONS){const s=setup(PROFILES[0],station);s.robot.x=station.side*7.55;s.selectedPiece='hatch';assert.ok(loadingStationOverlap(s.robot.x,s.robot.z,s.robot.heading)>0);collect(s);for(let i=0;i<600&&!s.robot.held;i++)tick(s);assert.equal(s.robot.held,'hatch');assert.equal(loadingStationOverlap(s.robot.x,s.robot.z,s.robot.heading),0);}
});

test('tank feeder assist backs off to make turning room after an angled contact',()=>{
 for(const p of PROFILES.filter(p=>p.drive==='tank'))for(const station of LOADING_STATIONS)for(const angle of [-.25,.25]){
  const s=setup(p,station);s.robot.heading+=angle;s.selectedPiece='hatch';
  for(let i=0;i<180;i++)safeTick(s,{forward:1});
  assert.match(collect(s),/Aligning/);for(let i=0;i<600&&!s.robot.held;i++)safeTick(s);assert.equal(s.robot.held,'hatch',`${p.id} ${station.side} ${station.z} ${angle}`);
 }
});
