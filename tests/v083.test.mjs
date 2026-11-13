import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createState,tick,cycleClimbMode,habLevel,snapshot,validateReplay} from '../dist/engine.js';
import {bodyContacts,terrainHeight,undersideSupport} from '../dist/hab.js';
const top=(id,alliance,mode)=>{const s=createState(id,alliance,1,mode);s.pieces=[];s.elapsed=125;s.exitedHab=true;const side=alliance==='red'?-1:1;Object.assign(s.robot,{x:side*7.51,z:0,y:.56,heading:-side*Math.PI/2,held:null});return s;};

test('match L3 edge guard contains tank and swerve chassis during translation and rotation',()=>{
  for(const alliance of ['red','blue'])for(const id of ['elevator','swerve']){
    const s=top(id,alliance,'match'),side=alliance==='red'?-1:1;
    for(const input of [{forward:1},{forward:-1},{strafe:1},{strafe:-1},{turn:1},{turn:-1},{forward:1,strafe:1,turn:1}]){
      for(let i=0;i<90;i++){tick(s,{...input,referenceHeading:-side*Math.PI/2});assert.equal(habLevel(s),3);assert.ok(s.robot.y>=.56-1e-9);}
    }
  }
});
test('sandbox L3 drive-off is slower, remains controllable, clears the HAB, and records in replays',()=>{
  for(const alliance of ['red','blue'])for(const id of ['elevator','swerve']){
    const s=top(id,alliance,'sandbox'),side=alliance==='red'?-1:1;let fallingFrames=0,minVy=0,tilted=false;
    for(let i=0;i<300;i++){tick(s,{forward:1,referenceHeading:-side*Math.PI/2});if(s.robot.y>.10&&s.robot.vy<0){fallingFrames++;minVy=Math.min(minVy,s.robot.vy);}tilted||=Math.abs(s.robot.pitch)>.1;assert.ok(s.robot.y>=undersideSupport(s.robot)-1e-8);}
    assert.ok(fallingFrames>=25);assert.ok(minVy>=-.65-1e-8);assert.ok(tilted);assert.ok(Math.abs(s.robot.x)<5.31);assert.equal(s.robot.y,0);
    const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.robot.y,0);
  }
});
test('tilted underside stays clear of HAB risers between the old nine sample points',()=>{
  let covered=0;
  for(const side of [-1,1])for(const heading of [0,.3,.8,Math.PI/2,2.4])for(const x of [6.6,6.8,6.95,7.1,7.35])for(const z of [0,.46,.60,.75,1.2]){
    const r={x:side*x,z,heading,pitch:.48,roll:-.32,y:0};r.y=undersideSupport(r);
    // Sample the actual rectangular underside densely, independently of patch clipping.
    for(let u=0;u<=16;u++)for(let v=0;v<=16;v++){
      const hw=-.444+u*.888/16,hl=-.504+v*1.008/16;
      const q=bodyContacts(r,hw,hl)[8];assert.ok(q.y>=terrainHeight(q.x,q.z)-1e-8);
    }
    const old=Math.max(0,...bodyContacts(r).map(q=>terrainHeight(q.x,q.z)-q.offsetY));if(r.y>old+.01)covered++;
  }
  assert.ok(covered>10);
});
test('C climb-mode cycling respects supported levels, active climbs, field reset, and buddy loading',()=>{
  const s=createState('elevator');assert.equal(s.climbTarget,3);cycleClimbMode(s);assert.equal(s.climbTarget,2);cycleClimbMode(s);assert.equal(s.climbTarget,3);
  for(const id of ['hatch','ground-tank']){const limited=createState(id);cycleClimbMode(limited);assert.equal(limited.climbTarget,2);}
  for(const lock of [s=>s.robot.climb={},s=>s.assist={type:'climb'},s=>s.phase='field-reset',s=>s.buddyArmed=true,s=>s.buddyRaised=true]){const state=createState();lock(state);cycleClimbMode(state);assert.equal(state.climbTarget,3);}
  for(const level of [2,3]){s.climbTarget=level;const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:0,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.climbTarget,level);}
});
