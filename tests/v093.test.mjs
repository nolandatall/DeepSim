import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,startClimb,tick,habLevel} from '../dist/engine.js';

test('L2 climbs pressed against the L3 riser back away and finish on an outer L2 deck',()=>{
  for(const profile of ['elevator','swerve','hatch'])for(const alliance of ['red','blue'])for(const z of [-.25,0,.25])for(const reverse of [false,true]){
    const s=createState(profile,alliance),side=alliance==='red'?-1:1;
    s.pieces=[];s.climbTarget=2;
    Object.assign(s.robot,{x:side*6.49,z,y:.08,heading:side*Math.PI/2+(reverse?Math.PI:0)});
    startClimb(s);assert.ok(s.assist?.clearanceGoal);
    for(let i=0;i<1100&&(s.assist||s.robot.climb);i++){
      tick(s);
      assert.ok(s.robot.y<=.350001,'L2 sequence must never reach L3 height');
      if(s.assist)assert.ok(s.robot.y<.18,'alignment cannot lift onto a riser');
    }
    assert.equal(s.assist,null);assert.equal(s.robot.climb,null);
    assert.equal(habLevel(s),2,`${profile}/${alliance}/${z}/${reverse}`);
    assert.ok(Math.abs(s.robot.z)>1.07);assert.equal(s.robot.y,.23);
    assert.deepEqual(s.events.filter(e=>e.type==='climb-complete').map(e=>e.level),[2]);
  }
});

test('canceling L2 alignment while pressed against L3 cannot grant access to L3',()=>{
  for(const alliance of ['red','blue'])for(const profile of ['elevator','swerve']){
    const s=createState(profile,alliance),side=alliance==='red'?-1:1;
    s.pieces=[];s.climbTarget=2;
    Object.assign(s.robot,{x:side*6.1,z:0,y:.08,heading:side*Math.PI/2});
    for(let i=0;i<100;i++)tick(s,{forward:1,referenceHeading:s.robot.heading});
    assert.ok(Math.abs(s.robot.x)>6.4);assert.ok(s.robot.y<.18);
    startClimb(s);
    for(let i=0;i<10;i++)tick(s);
    tick(s,{forward:1,referenceHeading:s.robot.heading});
    assert.equal(s.assist,null);assert.equal(s.robot.climb,null);
    for(let i=0;i<120;i++)tick(s,{forward:1,referenceHeading:s.robot.heading});
    assert.ok(s.robot.y<.18);assert.notEqual(habLevel(s),3);
    assert.equal(s.events.filter(e=>e.type==='climb-complete').length,0);
  }
});

test('Tank centers on the ramp before turning into an L3 climb in a match',()=>{
  for(const alliance of ['red','blue'])for(const z of [-.7,.7])for(const [x,sideways] of [[5.5,false],[6.35,true],[6.49,false]]){
    const s=createState('elevator',alliance,undefined,'match'),side=alliance==='red'?-1:1;
    s.pieces=[];s.elapsed=124;s.phase='endgame';s.transitionDone=true;s.exitedHab=true;
    Object.assign(s.robot,{x:side*x,z,y:x>6.2?.08:0,heading:sideways?0:side*Math.PI/2});
    startClimb(s);
    for(let i=0;i<1250&&(s.assist||s.robot.climb);i++)tick(s);
    assert.equal(habLevel(s),3,alliance+' '+x+' '+z);
  }
});
