import test from 'node:test';import assert from 'node:assert/strict';import * as THREE from '../dist/vendor/three.module.js';
import {createState,deployBuddies,tick,startClimb,finishPractice,validateReplay,snapshot} from '../dist/engine.js';import {terrainHeight} from '../dist/hab.js';
import {BUDDY_FRAME,buddyFramePose,buddyFrameSegments,buddySupportPose} from '../dist/buddy-platforms.js';
const run=(s,t)=>{for(let i=0;i<t*60;i++)tick(s);};
function setup(profile,alliance){const s=createState(profile,alliance),side=alliance==='red'?-1:1;s.pieces=[];Object.assign(s.robot,{x:side*6.24,z:0,y:.08,heading:side*Math.PI/2});return s;}
test('low hinges deploy a visibly rearward-down ramp whose rear edge contacts the HAB approach',()=>{
 assert.ok(BUDDY_FRAME.y<.026);
 for(const alliance of ['red','blue']){const s=setup('buddy-lifter',alliance);for(let i=0;i<10;i++)tick(s);for(const side of [-1,1]){const p=buddyFramePose(s.robot,side);assert.ok(p.pitch<-.20&&p.pitch>-.45);const segments=buddyFrameSegments(s.robot,1),rear=segments[side<0?2:6];for(const point of rear){const gap=point.y-terrainHeight(point.x,point.z);assert.ok(gap>=BUDDY_FRAME.tube/2-.001);assert.ok(gap<.025);}}}
});
test('real frame bars stay below partner undersides through boarding, leveling and lifting on both drives and alliances',()=>{
 for(const profile of ['buddy-lifter','swerve-buddy'])for(const alliance of ['red','blue']){
  const s=setup(profile,alliance);deployBuddies(s);let loaded=false,leveling=false;
  for(let frame=0;frame<1500;frame++){
   const before=s.partners.map(b=>b.y);tick(s);if(frame===600){assert.ok(s.partners.every(b=>b.loaded));startClimb(s);}
   const segments=buddyFrameSegments(s.robot,s.buddyDeployment,s.buddyRampFold||0);
   for(let i=0;i<s.partners.length;i++){const b=s.partners[i];assert.ok(Math.abs(b.y-before[i])<.035,`vertical jump ${b.y-before[i]}`);loaded||=b.loaded;leveling||=b.loaded&&s.buddyRampFold>0&&s.buddyRampFold<1;
    const matrix=new THREE.Matrix4().compose(new THREE.Vector3(b.x,b.y,b.z),new THREE.Quaternion().setFromEuler(new THREE.Euler(b.pitch||0,b.heading,b.roll||0,'YXZ')),new THREE.Vector3(1,1,1)).invert();
    for(const [a,c] of segments)for(let j=0;j<=24;j++){const t=j/24,v=new THREE.Vector3(a.x+(c.x-a.x)*t,a.y+(c.y-a.y)*t,a.z+(c.z-a.z)*t).applyMatrix4(matrix);if(Math.abs(v.x)<.43&&Math.abs(v.z)<.49)assert.ok(v.y+BUDDY_FRAME.tube*.72<.012,`bar inside partner at ${profile} ${alliance} frame ${frame}: ${v.toArray()}`);}
   }
  }
  assert.ok(loaded&&leveling);assert.ok(s.buddyRaised);finishPractice(s);assert.equal(s.breakdown.buddy,24);const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.buddyRaised,true);
 }
});
