import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,tick,deployBuddies,startClimb,snapshot,validateReplay,PROFILES} from '../dist/engine.js';
import {bumperContact,resolveRobotContacts} from '../dist/robot-contacts.js';
import {BUDDY_DECK,supportedPartner} from '../dist/buddy-platforms.js';
import {buddyBonus} from '../dist/buddy.js';
import {createHandlingPresets,normalizeHandling} from '../dist/handling-presets.js';
const advance=(s,n,input={})=>{for(let i=0;i<n*60;i++)tick(s,input);};
const body=(x,massKg=60,heading=0)=>({x,z:0,y:0,heading,massKg,vx:0,vz:0});
function loader(alliance='red'){
 const s=createState('buddy-lifter',alliance);s.pieces=[];Object.assign(s.robot,{x:(alliance==='red'?-1:1)*6.24,z:0,y:.08,heading:(alliance==='red'?-1:1)*Math.PI/2,held:null});return s;
}
test('bumper separation and collision impulse are mass weighted and conserve linear momentum',()=>{
 const a=body(0,80),b=body(.85,40);a.vx=2;const before=80*a.vx+40*b.vx;
 resolveRobotContacts([a,b]);assert.equal(bumperContact(a,b),null);assert.ok(Math.abs(a.x)*2<b.x-.85+1e-5);
 assert.ok(Math.abs(80*a.vx+40*b.vx-before)<1e-8);assert.ok(b.vx>a.vx);
 const light=body(0,40),heavy=body(.85,80);light.vx=2;resolveRobotContacts([light,heavy]);assert.ok(heavy.vx<b.vx);
});
test('rotated bumper contacts slide with friction and cannot push a pinned robot through a wall',()=>{
 const a=body(0,80,.3),b=body(.8,40,-.2);a.vx=2;a.vz=1;
 resolveRobotContacts([a,b],{canMove:(r,x)=>r!==b||x<=.8});assert.equal(b.x,.8);assert.equal(bumperContact(a,b),null);assert.ok(a.vx<2);assert.ok(Math.abs(a.vz-b.vz)<1);
 const elevated={...b,y:.6};assert.equal(bumperContact(a,elevated),null);
});
test('all field partner bodies collide during diagonal driving, regardless of archetype',()=>{
 const s=createState('high-swerve');s.pieces=[];Object.assign(s.robot,{x:3.7,z:2.0,y:0,heading:0,held:null});
 s.partners=[{...body(4.5,80),id:'partner-0',z:2.3,stage:'idle'}];
 for(let i=0;i<240;i++){tick(s,{forward:1,strafe:1,referenceHeading:0});const c=bumperContact(s.robot,s.partners[0]);assert.ok(!c||c.depth<.002);}
 assert.ok(Math.hypot(s.partners[0].x-4.5,s.partners[0].z-2.3)>.05);
});
test('boarding moves actual existing robots gradually up the rendered decks on both alliances',()=>{
 for(const alliance of ['red','blue']){
  const s=loader(alliance),identities=s.partners.slice();deployBuddies(s);let previous=snapshot(s.partners),loaded=false;
  for(let frame=0;frame<600;frame++){
   tick(s);for(let i=0;i<2;i++){const b=s.partners[i];assert.equal(b,identities[i]);assert.ok(Math.hypot(b.x-previous[i].x,b.z-previous[i].z)<.025);if(b.loaded){assert.ok(supportedPartner(s,b,i));assert.equal(b.y,s.robot.y+BUDDY_DECK.height);}}
   previous=snapshot(s.partners);if(s.partners.every(b=>b.loaded)){loaded=true;break;}
  }
  assert.ok(loaded);startClimb(s);assert.ok(s.robot.climb?.buddy);advance(s,10);assert.equal(buddyBonus(s),24);
  for(let i=0;i<2;i++)assert.ok(supportedPartner(s,s.partners[i],i));
  const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;assert.equal(buddyBonus(clean),24);assert.equal(clean.massKg,74);assert.equal(clean.partners[0].massKg,49);
 }
});
test('blocked boarding cannot mark a partner loaded or begin a group climb',()=>{
 const s=loader();s.partners[0].x=-1.8;s.partners[0].z=0;deployBuddies(s);advance(s,12);assert.equal(s.partners[0].loaded,false);assert.match(startClimb(s),/wait for both/);assert.equal(s.robot.climb,null);
});
test('manual driving unloads via ramps before the host moves or retracts its platforms',()=>{
 const s=loader();deployBuddies(s);advance(s,6);assert.ok(s.partners.every(b=>b.loaded));const x=s.robot.x,positions=snapshot(s.partners);
 tick(s,{forward:1});assert.equal(s.robot.x,x);assert.ok(s.buddyUnloading);assert.equal(s.buddyDeployment,1);
 assert.ok(Math.abs(s.partners[0].x-positions[0].x)<.02);advance(s,5);assert.equal(s.buddyUnloading,false);assert.ok(s.partners.every(b=>!b.loaded&&b.y<.1));advance(s,1,{forward:-1});assert.notEqual(s.robot.x,x);assert.equal(s.buddyDeployment,0);
});
test('a loaded flag alone never grants buddy support points',()=>{
 const s=loader();s.robot.x=-7.51;s.robot.y=.56;s.buddyRaised=true;s.buddyDeployment=1;
 for(const p of s.partners)Object.assign(p,{loaded:true,exited:true,y:.62});assert.equal(buddyBonus(s),0);
});
test('weight defaults vary by robot, custom mass is bounded, and archetype presets persist independently',()=>{
 const presets=createHandlingPresets(PROFILES);assert.equal(new Set(PROFILES.map(p=>presets.get(p.id).massKg)).size,8);
 presets.set('elevator',{massKg:80});presets.set('hatch',{massKg:40});const restored=createHandlingPresets(PROFILES,presets.snapshot());assert.equal(restored.get('elevator').massKg,80);assert.equal(restored.get('hatch').massKg,40);
 assert.equal(normalizeHandling(PROFILES[0],{massKg:999}).massKg,85);assert.equal(normalizeHandling(PROFILES[0],{massKg:NaN}).massKg,61);
 const s=createState('elevator','red',1,'sandbox',{massKg:80});assert.equal(s.massKg,80);
});

test('manual rotation remains free without contact and stops before turning into an adjacent chassis',()=>{
 const free=createState('high-swerve');free.pieces=[];Object.assign(free.robot,{x:4,z:2,y:0,heading:0});advance(free,1,{turn:1});assert.ok(Math.abs(free.robot.heading)>1);
 const s=createState('high-swerve');s.pieces=[];Object.assign(s.robot,{x:4,z:2,y:0,heading:0});s.partners=[{...body(4.9,80),id:'partner-0',z:2,stage:'idle'}];
 for(let i=0;i<120;i++){tick(s,{turn:1});assert.ok(!bumperContact(s.robot,s.partners[0]));}assert.ok(s.robot.heading<.1);
});
