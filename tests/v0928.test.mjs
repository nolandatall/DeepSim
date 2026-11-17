import test from 'node:test';import assert from 'node:assert/strict';
import {createState,tick,deployBuddies,startClimb,changeLevel,habLevel,PROFILES} from '../dist/engine.js';
import {stepImpactRotation} from '../dist/robot-contacts.js';
const run=(s,n,input={})=>{for(let i=0;i<n*60;i++)tick(s,input);};
test('driver heading resistance prevents the carrier from sharing the passive robots spin',()=>{
 const driver={heading:0,impactOmega:2},passive={heading:0,impactOmega:2};for(let i=0;i<60;i++){stepImpactRotation(driver,1/60,()=>true,{driven:true});stepImpactRotation(passive,1/60);}assert.ok(driver.heading<passive.heading*.5);assert.ok(driver.heading>0);assert.equal(driver.impactOmega,0);
});
test('unpowered partners settle promptly after a push while remaining solid pushable bodies',()=>{
 const s=createState('buddy-lifter');s.pieces=[];Object.assign(s.partners[0],{x:-4,z:2,y:0,vx:2,vz:0,stage:'idle'});const before=s.partners[0].x;run(s,1);assert.ok(s.partners[0].x-before<.3);assert.equal(s.partners[0].vx,0);
});
test('L2 Swerve Buddy has shared two-robot climbing and cannot select L3 scoring',()=>{
 const p=PROFILES.find(p=>p.id==='swerve-buddy');assert.equal(p.drive,'swerve');assert.equal(p.maxLevel,2);assert.equal(p.buddyCapacity,2);
 for(const alliance of ['red','blue']){const s=createState(p.id,alliance);s.pieces=[];changeLevel(s,3);assert.equal(s.robot.level,2);const sign=alliance==='red'?-1:1;Object.assign(s.robot,{x:sign*6.24,z:0,y:.08,heading:sign*Math.PI/2});deployBuddies(s);run(s,10);assert.ok(s.partners.every(b=>b.loaded));startClimb(s);run(s,10);assert.equal(habLevel(s),3);}
});
