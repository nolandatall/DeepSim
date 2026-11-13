import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,tick} from '../dist/engine.js';

test('Sandstorm L2 starts crawl for tank and swerve on both alliances, then regain normal speed',()=>{
  for(const alliance of ['red','blue'])for(const profile of ['elevator','swerve']){
    const s=createState(profile,alliance,1,'match',{startingLevel:2,preload:'none'});
    const initialX=s.robot.x;
    const input={forward:1,referenceHeading:s.robot.heading};
    for(let i=0;i<60;i++){
      tick(s,input);
      assert.ok(Math.hypot(s.robot.vx,s.robot.vz)<=.450001,'slow L2 descent speed cap');
    }
    assert.ok(Math.abs(s.robot.x-initialX)<.46,'still descending after one second');
    assert.equal(s.l2StartDescent,true);
    assert.equal(s.breakdown.sandstorm,0);
    let regained=false;
    for(let i=0;i<300&&!s.sandstormAwarded;i++){
      tick(s,input);
      if(!s.l2StartDescent&&Math.hypot(s.robot.vx,s.robot.vz)>.6)regained=true;
    }
    assert.ok(regained,'normal driving resumes after descent');
    assert.equal(s.breakdown.sandstorm,6);
    assert.equal(s.l2StartDescent,false);
  }
});

test('L2 crawl normalizes diagonal driving and does not restrict L1, sandbox, or teleop',()=>{
  const slow=createState('swerve','red',1,'match',{startingLevel:2});
  for(let i=0;i<20;i++){tick(slow,{forward:1,strafe:1,referenceHeading:slow.robot.heading});assert.ok(Math.hypot(slow.robot.vx,slow.robot.vz)<=.450001);}
  const l1=createState('elevator','red',1,'match');
  const sandbox=createState('elevator','red',1,'sandbox',{startingLevel:2});
  const teleop=createState('elevator','red',1,'match',{startingLevel:2});teleop.elapsed=18;teleop.phase='teleop';
  for(const s of [l1,sandbox,teleop]){
    for(let i=0;i<20;i++)tick(s,{forward:1});
    assert.ok(Math.hypot(s.robot.vx,s.robot.vz)>.9);
  }
});

test('default turning is slightly faster while explicit handling choices remain effective',()=>{
  const normal=createState(),precise=createState('elevator','red',1,'sandbox',{turnScale:1});
  assert.equal(normal.turnScale,1.45);assert.equal(precise.turnScale,1);
  for(const s of [normal,precise])Object.assign(s.robot,{x:-4,z:0,y:0});
  for(let i=0;i<45;i++){tick(normal,{turn:1});tick(precise,{turn:1});}
  assert.ok(Math.abs(normal.robot.omega)>Math.abs(precise.robot.omega));
  assert.ok(Math.abs(normal.robot.omega)<Math.abs(precise.robot.omega)*1.5);
});
