import test from 'node:test';
import assert from 'node:assert/strict';
import {PROFILES,createState,tick,changeLevel,place,portAnchor,snapshot,validateReplay,habLevel} from '../dist/engine.js';
import {handlingDefaults,createHandlingPresets} from '../dist/handling-presets.js';
import {oppositeRocketPort} from '../dist/rocket-routing.js';

test('every archetype has distinct handling defaults and faster default turning',()=>{
 assert.equal(PROFILES.length,9);
 for(const key of ['speedScale','turnScale','alignTimeScale','acceleration'])assert.equal(new Set(PROFILES.map(p=>handlingDefaults(p)[key])).size,PROFILES.length,key);
 for(const p of PROFILES){
  const s=createState(p.id),defaults=handlingDefaults(p);assert.deepEqual(Object.fromEntries(Object.keys(defaults).map(k=>[k,s[k]])),defaults);
  Object.assign(s.robot,{x:4,z:1.5,y:0});s.pieces=[];for(let i=0;i<60;i++)tick(s,{turn:1});
  assert.ok(Math.abs(s.robot.omega)>p.turn*1.15,'all profiles turn faster than the previous default');assert.ok(Math.abs(s.robot.omega-p.turn*defaults.turnScale)<1e-10);
 }
});

test('custom handling remains independent per archetype and can restore that robots defaults',()=>{
 const presets=createHandlingPresets(PROFILES),tank=presets.get('elevator'),mid=presets.get('mid-swerve');
 presets.set('elevator',{speedScale:.9,turnScale:1.9,alignTimeScale:1.5,acceleration:16.8});assert.deepEqual(presets.get('mid-swerve'),mid);assert.equal(presets.get('elevator').turnScale,1.9);
 const copy=presets.get('elevator');copy.turnScale=.75;assert.equal(presets.get('elevator').turnScale,1.9);assert.deepEqual(presets.reset('elevator'),tank);assert.deepEqual(presets.get('elevator'),tank);
 const overridden=createState('high-swerve','red',1.1,'sandbox',{turnScale:1.8,alignTimeScale:.5,acceleration:16.8});assert.equal(overridden.speedScale,1.1);assert.equal(overridden.turnScale,1.8);assert.equal(overridden.alignTimeScale,.5);assert.equal(overridden.acceleration,16.8);
});

test('new L2 and L3 swerve archetypes score both pieces at their upper rocket levels on both alliances',()=>{
 for(const id of ['mid-swerve','high-swerve'])for(const alliance of ['red','blue'])for(const kind of ['hatch','cargo']){
  const profile=PROFILES.find(p=>p.id===id);assert.equal(profile.drive,'swerve');
  for(let level=2;level<=profile.maxLevel;level++){
   const s=createState(id,alliance,undefined,'sandbox',{shotSeed:1});s.pieces=[];changeLevel(s,level);
   const p=s.ports.find(p=>p.alliance===alliance&&p.structure==='rocket'&&p.level===level),a=portAnchor(p,kind);
   if(kind==='cargo'){p.hatch=true;oppositeRocketPort(s.ports,p).hatch=true;}
   Object.assign(s.robot,{x:a.x+a.nx*.91,z:a.z+a.nz*.91,y:0,heading:Math.atan2(-a.nx,-a.nz),held:kind,lift:a.y});
   place(s);assert.ok(s.assist);for(let i=0;i<600&&(s.assist||s.flights.length);i++)tick(s);
   assert.equal(s.score[alliance],kind==='hatch'?2:3,`${id}/${alliance}/${kind}/L${level}`);assert.equal(s.robot.held,null);assert.equal(s.assist,null);
  }
 }
 const mid=createState('mid-swerve');changeLevel(mid,3);assert.equal(mid.robot.level,2);
});

test('new robot identities and tuned handling survive replay validation',()=>{
 for(const id of ['mid-swerve','high-swerve']){
  const s=createState(id),clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:0,state:snapshot(s)}]}).frames[0].state;
  assert.equal(clean.profileId,id);for(const key of ['speedScale','turnScale','alignTimeScale','acceleration'])assert.equal(clean[key],s[key]);
 }
});

test('faster archetype defaults cannot lift the chassis onto L3 by pressing against its riser',()=>{
 for(const p of PROFILES)for(const side of [-1,1]){
  const s=createState(p.id,side<0?'red':'blue');s.pieces=[];Object.assign(s.robot,{x:side*6.1,z:0,y:.08,heading:side*Math.PI/2});
  for(let i=0;i<150;i++){tick(s,{forward:1,referenceHeading:s.robot.heading});assert.ok(s.robot.y<.18,`${p.id}/${side}`);}
  assert.notEqual(habLevel(s),3);
 }
});
