import test from 'node:test';
import assert from 'node:assert/strict';
import {bumperContact,resolveRobotContacts,robotMass,robotInertia,stepImpactRotation} from '../dist/robot-contacts.js';
import {createState,tick,snapshot,validateReplay,PROFILES,deployBuddies,startClimb} from '../dist/engine.js';
import {buddyBonus} from '../dist/buddy.js';
const body=(x,z=0,massKg=64)=>({x,z,y:0,heading:0,massKg,vx:0,vz:0,omega:0,impactOmega:0});
const advance=(s,n,input={})=>{for(let i=0;i<n*60;i++)tick(s,input);};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const angularMomentum=r=>r.z*robotMass(r)*r.vx-r.x*robotMass(r)*r.vz+robotInertia(r)*(r.omega+r.impactOmega);
const kinetic=r=>.5*robotMass(r)*(r.vx*r.vx+r.vz*r.vz)+.5*robotInertia(r)*(r.omega+r.impactOmega)**2;
test('head-on bumper hits produce translation without artificial torque',()=>{
 const a=body(0),b=body(.88);a.vx=2;resolveRobotContacts([a,b]);assert.ok(b.vx>0);assert.ok(Math.abs(a.impactOmega)<1e-10);assert.ok(Math.abs(b.impactOmega)<1e-10);assert.equal(bumperContact(a,b),null);
});
test('off-center impacts generate mirrored torque, conserve momentum and dissipate energy',()=>{
 for(const sign of [-1,1]){
  const a=body(0,sign*.4,74),b=body(.88,0,68);a.vx=2;
  const px=robotMass(a)*a.vx,pz=0,beforeL=angularMomentum(a)+angularMomentum(b),energy=kinetic(a)+kinetic(b);
  resolveRobotContacts([a,b]);assert.ok(sign*b.impactOmega>.1);assert.ok(sign*a.impactOmega>.1);
  assert.ok(Math.abs(robotMass(a)*a.vx+robotMass(b)*b.vx-px)<1e-8);assert.ok(Math.abs(robotMass(a)*a.vz+robotMass(b)*b.vz-pz)<1e-8);
  assert.ok(Math.abs(angularMomentum(a)+angularMomentum(b)-beforeL)<1e-8);assert.ok(kinetic(a)+kinetic(b)<energy);
 }
});
test('higher mass gives higher yaw inertia and less angular response at the same offset',()=>{
 const hit=mass=>{const a=body(0,.4,74),b=body(.88,0,mass);a.vx=2;resolveRobotContacts([a,b]);return b.impactOmega;};
 assert.ok(hit(40)>hit(80));assert.equal(robotInertia(body(0,0,80)),robotInertia(body(0,0,40))*2);
});
test('rotating bumper contact transfers force instead of blocking steering at contact',()=>{
 const s=createState('high-swerve');s.pieces=[];Object.assign(s.robot,{x:4,z:1.8,y:0,heading:0});s.partners=[{...body(4.9,1.8,68),stage:'idle',id:'partner-0'}];
 let spun=false;for(let i=0;i<90;i++){tick(s,{turn:1});if(Math.abs(s.partners[0].impactOmega)>.02)spun=true;const c=bumperContact(s.robot,s.partners[0]);assert.ok(!c||c.depth<.003);}
 assert.ok(spun);assert.ok(Math.abs(s.robot.heading)>.2);assert.ok(Math.abs(s.partners[0].heading)>.03);
});
test('impact spin persists through drive-controller updates, then stops under friction',()=>{
 for(const id of ['elevator','high-swerve']){
  const s=createState(id);s.pieces=[];Object.assign(s.robot,{x:4,z:1.8,y:0,heading:0,impactOmega:1.5});advance(s,.2);
  assert.ok(s.robot.heading>.04&&s.robot.heading<.15);assert.ok(s.robot.impactOmega>0&&s.robot.impactOmega<.2);assert.equal(s.robot.omega,0);advance(s,3);assert.equal(s.robot.impactOmega,0);
 }
 const r=body(0);r.impactOmega=2;stepImpactRotation(r,1/60,()=>false);assert.equal(r.heading,0);assert.equal(r.impactOmega,0);
});
test('yaw integration is independent of frame rate and replay preserves angular state',()=>{
 const outcomes=[];for(const hz of [30,60,120]){const r=body(0);r.impactOmega=1.5;for(let i=0;i<hz;i++)stepImpactRotation(r,1/hz);outcomes.push(r.heading);}assert.ok(Math.max(...outcomes)-Math.min(...outcomes)<1e-10);
 const s=createState('buddy-lifter');s.robot.impactOmega=1.25;s.partners[0].impactOmega=-.75;
 const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:0,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.robot.impactOmega,1.25);assert.equal(clean.partners[0].impactOmega,-.75);
});
test('supported partners are heavier and continue to board and earn supported climb points',()=>{
 const s=createState('buddy-lifter');s.pieces=[];assert.deepEqual(s.partners.map(p=>p.massKg),[64,68]);assert.equal(s.massKg,74);
 Object.assign(s.robot,{x:-6.24,z:0,y:.08,heading:-Math.PI/2});deployBuddies(s);advance(s,9);assert.ok(s.partners.every(p=>p.loaded));startClimb(s);advance(s,10);assert.equal(buddyBonus(s),24);
});
test('default drive speed is 20 percent lower and align tuning is slower with identical turning',()=>{
 const old={elevator:[3.3,2.3,1.45,1],hatch:[4,2.7,1.65,.75],swerve:[3.7,2.5,1.6,.8],'mid-swerve':[3.9,2.7,1.7,.85],'high-swerve':[3.7,2.5,1.5,1.1],'ground-tank':[3.2,2.4,1.4,1.15],'ground-swerve':[3.5,2.6,1.55,.95],'buddy-lifter':[3,2.4,1.35,1.3]};
 for(const p of PROFILES.filter(p=>old[p.id])){const [speed,turn,turnScale,align]=old[p.id];assert.ok(Math.abs(p.speed-speed*.8)<1e-10);assert.equal(p.turn,turn);assert.equal(p.handling.turnScale,turnScale);assert.ok(p.handling.alignTimeScale>=align*1.23);assert.ok(p.handling.alignTimeScale<=align*(p.drive==='swerve'?1.48:1.28));
  const s=createState(p.id);s.pieces=[];s.partners=[];Object.assign(s.robot,{x:3.5,z:2,y:0,heading:Math.PI/2});advance(s,.6,{turn:1});assert.ok(Math.abs(s.robot.omega-p.turn*p.handling.turnScale)<1e-9);
 }
});
test('collision spin does not survive the stopped field-reset phase',()=>{
 const s=createState('buddy-lifter','red',1,'match');s.elapsed=14.99;s.robot.impactOmega=1;s.partners[0].impactOmega=2;tick(s);assert.equal(s.phase,'field-reset');assert.equal(s.robot.impactOmega,0);assert.equal(s.partners[0].impactOmega,0);
});

test('buddy deployment takes four seconds and loaded crawling stays below 0.35 m/s',()=>{
 const s=createState('buddy-lifter');s.pieces=[];Object.assign(s.robot,{x:-6.24,z:0,y:.08,heading:-Math.PI/2});deployBuddies(s);advance(s,1);assert.ok(s.buddyDeployment>.24&&s.buddyDeployment<.26);assert.ok(s.partners.every(p=>!p.loaded));advance(s,8);assert.ok(s.partners.every(p=>p.loaded));
 const x=s.robot.x;advance(s,.5,{forward:-1});assert.ok(s.robot.x>x+.02);assert.ok(s.robot.x-x<=.35*.5+.001);assert.ok(Math.hypot(s.robot.vx,s.robot.vz)<=.35+.001);assert.ok(s.partners.every(p=>p.loaded));assert.equal(s.buddyUnloading,false);assert.equal(robotMass(s.robot),206);
});
test('boarding ramps fold before powered lifting, remain present, and round-trip through replay',()=>{
 const s=createState('buddy-lifter');s.pieces=[];Object.assign(s.robot,{x:-6.24,z:0,y:.08,heading:-Math.PI/2});deployBuddies(s);advance(s,9);startClimb(s);advance(s,.5);assert.equal(s.robot.climb.stage,'prepare');assert.ok(s.buddyRampFold>.4&&s.buddyRampFold<.6);advance(s,1);assert.equal(s.buddyRampFold,1);
 const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.buddyRampFold,1);advance(s,10);assert.equal(s.buddyRampFold,1);assert.equal(buddyBonus(s),24);
});
