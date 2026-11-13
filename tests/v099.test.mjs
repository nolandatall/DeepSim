import test from 'node:test';
import assert from 'node:assert/strict';
import {createStableFollowCamera} from '../dist/camera-policy.js';
import {createState,newPiece,tick} from '../dist/engine.js';

test('Stable follow faces the wall of the current half for either alliance and ignores robot rotation',()=>{
 for(const alliance of ['red','blue'])for(const x of [-6,-2,2,6]){
  const s=createState('swerve',alliance),camera=createStableFollowCamera();Object.assign(s.robot,{x,z:1,y:0,heading:0});
  const pose=camera.pose(s);assert.equal(pose.facing,x<0?'red':'blue');assert.equal(Math.sign(pose.target.x-pose.position.x),Math.sign(x));
  for(const heading of [1,2,3,-1]){s.robot.heading=heading;assert.deepEqual(camera.pose(s),pose);}
 }
});

test('Stable follow crosses midfield with a smooth constant-distance orbit and no center chatter',()=>{
 const s=createState(),camera=createStableFollowCamera();Object.assign(s.robot,{x:-1,z:0,y:0});let previous=camera.pose(s);
 for(const x of [-.1,.1,-.2,.2]){s.robot.x=x;assert.equal(camera.pose(s).facing,'red');}
 s.robot.x=.31;previous=camera.pose(s);assert.equal(previous.facing,'blue');assert.ok(previous.turning);assert.ok(previous.position.x>s.robot.x,'first frame must not snap to the opposite end');
 for(let i=0;i<90;i++){const next=camera.pose(s);assert.ok(Math.abs(Math.hypot(next.position.x-s.robot.x,next.position.z-s.robot.z)-Math.hypot(4.05,1.89))<1e-10);assert.ok(Math.hypot(next.position.x-previous.position.x,next.position.z-previous.position.z)<2.1);previous=next;}
 assert.equal(previous.turning,false);assert.ok(previous.target.x>previous.position.x);
 for(const x of [.1,-.1,.2,-.2]){s.robot.x=x;assert.equal(camera.pose(s).facing,'blue');}
 s.robot.x=-.31;assert.equal(camera.pose(s).facing,'red');
});

test('carpet friction stops vertical-axis cargo spin even with zero linear velocity',()=>{
 const s=createState();Object.assign(s.robot,{x:-6,z:0});const g=newPiece('cargo',4,2);g.wy=24;s.pieces=[g];let previous=24;
 for(let i=0;i<180;i++){tick(s);assert.ok(Math.abs(g.wy)<=previous);previous=Math.abs(g.wy);}
 assert.equal(g.wy,0);assert.equal(g.vx,0);assert.equal(g.vz,0);const angle=g.ry;for(let i=0;i<120;i++)tick(s);assert.equal(g.ry,angle);
});

test('cargo with mixed rolling and vertical spin settles without continuing visual rotation',()=>{
 const s=createState();Object.assign(s.robot,{x:-6,z:0});const g=newPiece('cargo',4,2);Object.assign(g,{vx:.8,vz:.2,wx:1.2,wy:-18,wz:-4.8});s.pieces=[g];
 for(let i=0;i<360;i++)tick(s);assert.ok(Math.hypot(g.vx,g.vz)<1e-8);assert.ok(Math.hypot(g.wx,g.wy,g.wz)<1e-8);const rotation=[g.rx,g.ry,g.rz];
 for(let i=0;i<60;i++)tick(s);assert.deepEqual([g.rx,g.ry,g.rz],rotation);
});
