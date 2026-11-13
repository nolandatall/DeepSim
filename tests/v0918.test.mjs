import test from 'node:test';import assert from 'node:assert/strict';
import {createScoringCamera,createStableFollowCamera,advanceCameraFade} from '../dist/camera-policy.js';
import {createState,place,tick,portAnchor} from '../dist/engine.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const base=s=>createStableFollowCamera().pose(s),yaw=(pose,r)=>Math.atan2(pose.position.x-r.x,pose.position.z-r.z);
function setup(structure='rocket'){const s=createState('high-swerve');s.pieces=[];const p=s.ports.find(p=>p.structure===structure&&p.alliance==='red'&&(structure==='ship'?p.nz<0:p.nx<0)&&p.level===1);p.hatch=false;const a=portAnchor(p);Object.assign(s.robot,{x:a.x+a.nx*.91,z:a.z+a.nz*.91,y:0,lift:a.y,level:1,heading:Math.atan2(-a.nx,-a.nz),held:'hatch'});return {s,p};}
function settle(c,s,n=90){let out;for(let i=0;i<n;i++)out=c.adjust(s,base(s));return out;}

test('one controller handles real Space alignment at rocket and cargo ship, holding its view after scoring',()=>{
 for(const structure of ['rocket','ship']){const {s,p}=setup(structure),c=createScoringCamera();place(s);assert.ok(s.assist);let pose;for(let i=0;i<150;i++){tick(s);pose=c.adjust(s,base(s));}assert.equal(s.assist,null);assert.equal(pose.scoringTarget.portId,p.id);assert.equal(pose.scoringTarget.phase,'held');const before=yaw(pose,s.robot);for(let i=0;i<120;i++){tick(s);pose=c.adjust(s,base(s));near(yaw(pose,s.robot),before);}}
});
test('the requested adjustment finishes in about 0.7 seconds at different rendering rates and stays within 30 degrees',()=>{
 for(const hz of [30,60,120,144]){const {s,p}=setup(),c=createScoringCamera(),b=base(s);s.assist={portId:p.id,kind:'hatch'};let previous=yaw(b,s.robot),pose;for(let i=0;i<Math.ceil(.7*hz)+1;i++){pose=c.adjust(s,b,1/hz);const next=yaw(pose,s.robot);assert.ok(Math.abs(wrap(next-yaw(b,s.robot)))<=Math.PI/6+1e-8);assert.ok(Math.abs(wrap(next-previous))<.10);previous=next;}assert.equal(pose.scoringTarget.phase,'held');const bearing=p=>Math.atan2(p.target.x-p.position.x,p.target.z-p.position.z);assert.ok(Math.abs(wrap(bearing(pose)-bearing(b)))<=Math.PI/6+1e-8);}
});
test('a scoring view waits for clear distance plus a delay before returning, then cannot rearm from proximity',()=>{
 const {s,p}=setup(),c=createScoringCamera();s.assist={portId:p.id,kind:'hatch'};settle(c,s);s.assist=null;
 const a=portAnchor(p);s.robot.x=a.x-2.41;s.robot.z=a.z;for(let i=0;i<5;i++)assert.equal(c.adjust(s,base(s),.1).scoringTarget.phase,'held');
 s.robot.x=a.x-2.39;assert.equal(c.adjust(s,base(s),.1).scoringTarget.phase,'held');s.robot.x=a.x-2.6;for(let i=0;i<5;i++)assert.equal(c.adjust(s,base(s),.1).scoringTarget.phase,'held');
 assert.equal(c.adjust(s,base(s),.1).scoringTarget.phase,'leaving');const out=settle(c,s);assert.equal(out.scoringTarget,null);assert.deepEqual(out.position,base(s).position);
 s.robot.x=a.x-.8;s.robot.z=a.z+.6;assert.equal(settle(c,s).scoringTarget,null);
});
test('passing scoring areas, switching selected pieces and changing elevator levels never request camera movement',()=>{
 const s=createState(),c=createScoringCamera(),stable=createStableFollowCamera();for(const [x,z] of [[-6,0],[-3.7,-2.5],[-3.5,-2.7],[-1.4,-1.62],[-2,-2],[-3.8,-1.1],[-6,0]]){Object.assign(s.robot,{x,z,y:0});for(const kind of ['hatch','cargo']){s.selectedPiece=kind;const b=stable.pose(s);const out=c.adjust(s,b);assert.equal(out.scoringTarget,null);assert.deepEqual(out.position,b.position);}}
});
test('station intake and climb assistance never request the scoring camera',()=>{
 const {s}=setup(),c=createScoringCamera();for(const assist of [{type:'station',kind:'hatch',stationZ:-2.85},{type:'climb',goal:{x:-7.5,z:0}},{type:'buddy',goal:{x:-6,z:0}}]){s.assist=assist;assert.equal(c.adjust(s,base(s)).scoringTarget,null);}
});
test('a new explicit scoring request can replace a held target without a transition jump',()=>{
 const {s,p}=setup(),c=createScoringCamera();s.assist={portId:p.id,kind:'hatch'};const held=settle(c,s),next=s.ports.find(q=>q.structure==='ship'&&q.alliance==='red'&&q.nz<0);s.assist={portId:next.id,kind:'hatch'};const first=c.adjust(s,base(s));assert.ok(Math.abs(wrap(yaw(first,s.robot)-yaw(held,s.robot)))<.005);const out=settle(c,s);assert.equal(out.scoringTarget.portId,next.id);assert.ok(Math.abs(wrap(yaw(out,s.robot)-yaw(held,s.robot)))<=Math.PI/6+1e-8);assert.equal(out.rocketView,null);
});
test('manual ship cargo shooting also supplies explicit scoring intent',()=>{
 const {s,p}=setup('ship'),c=createScoringCamera();s.selectedPiece='cargo';s.robot.held='cargo';s.robot.lift=1.04;p.hatch=true;place(s);assert.equal(s.assist,null);assert.ok(s.flights.length);const pose=c.adjust(s,base(s));assert.equal(pose.scoringTarget.portId,p.id);assert.equal(pose.scoringTarget.kind,'cargo');
});
test('obstruction fades ease in, hold through edge flicker, and ease back out',()=>{
 const state={},first=advanceCameraFade(state,true,1/60);assert.ok(first.opacity<1&&first.opacity>.22);for(let i=0;i<60;i++)advanceCameraFade(state,true,1/60);near(state.fade,.22);for(let i=0;i<10;i++)near(advanceCameraFade(state,false,1/60).opacity,.22);advanceCameraFade(state,true,1/60);for(let i=0;i<10;i++)near(advanceCameraFade(state,false,1/60).opacity,.22);for(let i=0;i<90;i++)advanceCameraFade(state,false,1/60);assert.equal(state.fade,1);
});
test('rewinding a replay discards a stale held scoring view',()=>{
 const {s,p}=setup(),c=createScoringCamera();s.elapsed=40;s.assist={portId:p.id,kind:'hatch'};settle(c,s);s.elapsed=2;s.assist=null;assert.equal(c.adjust(s,base(s)).scoringTarget,null);
});

test('Follow mode cannot chase robot turning while a scoring view is held',()=>{
 const {s,p}=setup(),c=createScoringCamera(),follow=()=>{const r=s.robot;return {position:{x:r.x-Math.sin(r.heading)*3.6,y:2.7,z:r.z-Math.cos(r.heading)*3.6},target:{x:r.x+Math.sin(r.heading)*.8,y:.45,z:r.z+Math.cos(r.heading)*.8}};};
 s.assist={portId:p.id,kind:'hatch'};let pose;for(let i=0;i<90;i++)pose=c.adjust(s,follow());s.assist=null;const locked=yaw(pose,s.robot),bearing=p=>Math.atan2(p.target.x-p.position.x,p.target.z-p.position.z),lockedBearing=bearing(pose);
 for(const h of [0,1,-1,Math.PI,-2]){s.robot.heading=h;pose=c.adjust(s,follow());near(yaw(pose,s.robot),locked);near(bearing(pose),lockedBearing);}
});
