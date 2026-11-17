import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,startClimb,tick,habLevel,finishPractice,snapshot,validateReplay,frozen} from '../dist/engine.js';
import {BUDDY_DECK,buddyDeckHeight,buddyWorld,deckSlot,buddySupportPose} from '../dist/buddy-platforms.js';
import {feetFor} from '../dist/hab.js';
import {resultBreakdown} from '../dist/match-results.js';
const advance=(s,seconds,input={})=>{for(let i=0;i<Math.ceil(seconds*60);i++)tick(s,input);};
function climbing(alliance,target=3,profile='elevator'){
 const side=alliance==='red'?-1:1,s=createState(profile,alliance);s.pieces=[];s.climbTarget=target;
 Object.assign(s.robot,{x:side*6.25,z:target===3?0:1.12,y:.08,heading:side*Math.PI/2,held:null});startClimb(s);return s;
}
test('HAB level is established by bumper height and support before climb retraction completes',()=>{
 for(const alliance of ['red','blue'])for(const target of [2,3])for(const profile of ['elevator','high-swerve']){
  const s=climbing(alliance,target,profile);let found=false;
  for(let i=0;i<600&&s.robot.climb;i++){tick(s);if(habLevel(s)===target){assert.ok(s.robot.climb);assert.notEqual(s.robot.climb.stage,'retract');const final=snapshot(s);finishPractice(final);assert.equal(final.breakdown.hab,target===3?12:6);found=true;break;}}
  assert.ok(found,`${alliance} ${profile} L${target}`);
 }
});
test('floating robots and support below the claimed HAB level cannot earn that level',()=>{
 for(const alliance of ['red','blue']){
  const side=alliance==='red'?-1:1,s=createState('elevator',alliance);s.pieces=[];
  Object.assign(s.robot,{x:side*7.51,z:0,y:.68,heading:side*Math.PI/2});assert.equal(habLevel(s),0,'height alone is not support');
  Object.assign(s.robot,{x:side*7.1,z:0,y:.68});s.robot.climb={feet:feetFor(s.robot)};assert.equal(habLevel(s),1,'rear legs on L1 prevent L3');
  s.robot.x=side*7.45;s.robot.climb.feet=feetFor(s.robot);assert.equal(habLevel(s),3,'overhanging bumpers remain above the deck and all contacts are on L3');
  s.robot.climb=null;s.robot.x=-side*7.51;s.robot.y=.56;assert.equal(habLevel(s),0,'opponent HAB does not score');
  s.robot.x=side*7.51;assert.equal(habLevel(s),3);
 }
});
test('the horn disables an active climb, then awards its supported level after five seconds without finishing the animation',()=>{
 for(const alliance of ['red','blue'])for(const target of [2,3]){
  const s=climbing(alliance,target);while(habLevel(s)!==target)tick(s);
  s.mode='match';s.matchType='qualification';s.elapsed=152.99;s.exitedHab=true;
  const pose=snapshot(s.robot),beforeScore=s.score[alliance];tick(s,{forward:1,turn:1});assert.equal(s.phase,'settling');assert.equal(s.mode,'match');assert.ok(frozen(s));assert.equal(s.matchTime,150);
  const stageTime=s.robot.climb.stageTime;advance(s,4.8,{forward:1,turn:1});assert.equal(s.mode,'match');assert.equal(s.robot.climb.stageTime,stageTime);assert.equal(s.robot.x,pose.x);assert.equal(s.robot.y,pose.y);assert.equal(s.robot.heading,pose.heading);
  advance(s,.3,{forward:1});assert.equal(s.mode,'finished');assert.ok(s.robot.climb,'animation is still incomplete');const points=target===3?12:6;assert.equal(s.breakdown.hab,points);assert.equal(s.score[alliance],beforeScore+points);assert.equal(resultBreakdown(s).climbLevel,target);
  const score=s.score[alliance];advance(s,1);assert.equal(s.score[alliance],score);assert.equal(s.elapsed,158);
  const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.habEvaluationAt,158);assert.equal(habLevel(clean),target);assert.equal(clean.breakdown.hab,points);
 }
});
test('a climb started too late cannot gain L3 by continuing its powered animation after the horn',()=>{
 const s=climbing('red');advance(s,2);assert.equal(habLevel(s),1);s.mode='match';s.elapsed=152.99;s.exitedHab=true;const x=s.robot.x;tick(s);advance(s,6,{forward:1});assert.equal(s.mode,'finished');assert.equal(s.robot.x,x);assert.equal(s.breakdown.hab,3);
});
test('stationary HAB scoring still requires a prior full HAB exit and adds points once',()=>{
 for(const exitedHab of [false,true]){const s=createState('elevator','blue',1,'match');s.pieces=[];s.elapsed=152.99;s.exitedHab=exitedHab;Object.assign(s.robot,{x:7.51,z:0,y:.56,heading:Math.PI/2});tick(s);assert.equal(s.mode,'finished');assert.equal(s.elapsed,153);assert.equal(s.breakdown.hab,exitedHab?12:0);}
});
test('supported buddy partners count before retraction and contribute to the docking ranking point',()=>{
 const s=climbing('red',3,'buddy-lifter');s.robot.climb.buddy=true;s.buddyArmed=true;s.buddyDeployment=1;
 s.partners=[0,1].map(i=>({id:`partner-${i}`,...buddyWorld(s.robot,deckSlot(s,i),BUDDY_DECK.z),...buddySupportPose(s,i),supportHostY:s.robot.y,heading:s.robot.heading,loaded:true,exited:true,stage:'loaded'}));
 while(habLevel(s)!==3)tick(s);assert.equal(s.buddyRaised,false);assert.ok(s.robot.climb);s.mode='match';s.matchType='qualification';s.exitedHab=true;s.elapsed=152.99;tick(s);advance(s,5.1);assert.equal(s.breakdown.hab,12);assert.equal(s.breakdown.buddy,24);assert.equal(s.habPoints.red,36);assert.equal(s.rankingPoints.red.docking,1);
});
