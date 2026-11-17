import test from 'node:test';import assert from 'node:assert/strict';import {createState,deployBuddies,tick,startClimb} from '../dist/engine.js';
const run=(s,n)=>{for(let i=0;i<n*60;i++)tick(s);};
test('ramp deployment pauses for a robot in either wing and resumes when it clears the sweep',()=>{
 const s=createState('buddy-lifter');s.pieces=[];Object.assign(s.robot,{x:-6.24,z:0,y:.08,heading:-Math.PI/2});Object.assign(s.partners[0],{x:-6.24,z:1.12,y:.08});deployBuddies(s);run(s,6);assert.equal(s.buddyObstructed,true);assert.ok(s.buddyDeployment<.99);assert.equal(s.partners[0].loaded,false);assert.match(startClimb(s),/wait for both/);s.partners[0].x=-4.95;s.partners[0].z=-1.12;run(s,10);assert.equal(s.buddyObstructed,false);assert.ok(s.partners.every(b=>b.loaded));
});

test('extended empty ladders cannot be driven through the taller HAB decks',()=>{
 const s=createState('buddy-lifter');s.pieces=[];Object.assign(s.robot,{x:-6.24,z:0,y:.08,heading:-Math.PI/2});s.buddyDeployment=1;s.buddyArmed=true;s.partners=[];for(let i=0;i<180;i++)tick(s,{forward:1});assert.ok(s.robot.x> -6.50);assert.ok(s.robot.y<.18);
});
