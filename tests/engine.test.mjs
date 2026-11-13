import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createState,tick,collect,place,drop,changeLevel,startClimb,deployBuddies,habLevel,newPiece,phaseAt,validateReplay,snapshot,targetStatus,portAnchor,validPort,wrap} from '../dist/engine.js';
import {DriverInput} from '../dist/input.js';
function advance(s,input={},seconds=1){for(let i=0;i<Math.ceil(seconds*60);i++)tick(s,input,1/60);}
test('simultaneous driver keys remain independent of piece switching',()=>{
  const i=new DriverInput();i.down('KeyW');i.down('KeyA');i.down('KeyJ');i.down('KeyK');let v=i.sample();
  assert.ok(Math.abs(v.forward-Math.SQRT1_2)<1e-9);assert.ok(Math.abs(v.strafe-Math.SQRT1_2)<1e-9);assert.equal(v.turn,1);
  i.up('KeyW');v=i.sample();assert.equal(v.forward,0);assert.equal(v.strafe,1);assert.equal(v.turn,1);
  i.down('KeyL');assert.equal(i.sample().turn,0);i.clear();assert.deepEqual(i.sample(),{forward:0,strafe:0,turn:0});
});
test('swerve translation stays field oriented during diagonal rotation',()=>{
  const a=createState('swerve'),b=createState('swerve');for(const s of [a,b])Object.assign(s.robot,{x:-4.6,z:1.3,y:0});
  advance(a,{forward:1,strafe:1,turn:1},.3);advance(b,{forward:1,strafe:1},.3);
  assert.ok(Math.abs(a.robot.x-b.robot.x)<1e-9);assert.ok(Math.abs(a.robot.z-b.robot.z)<1e-9);
  assert.ok(Math.hypot(a.robot.vx,a.robot.vz)<=3.7);assert.notEqual(a.robot.heading,b.robot.heading);
});
test('tank ignores strafe and physical barriers stop travel',()=>{
  const s=createState();Object.assign(s.robot,{x:-4,z:0,y:0,heading:Math.PI/2});advance(s,{strafe:1});assert.equal(s.robot.x,-4);
  advance(s,{forward:1},4);assert.ok(s.robot.x<=-3.10);s.robot.heading=-Math.PI/2;advance(s,{forward:1},5);assert.ok(s.robot.x>=-7.81);
});
test('match has Sandstorm, frozen three-second reset, teleop, endgame, and finish',()=>{
  const s=createState('elevator','red',1,'match');s.elapsed=14.99;tick(s,{forward:1},1/60);assert.equal(s.phase,'field-reset');
  const x=s.robot.x,z=s.robot.z;advance(s,{forward:1,turn:1},2.5);assert.equal(s.robot.x,x);assert.equal(s.robot.z,z);assert.equal(s.robot.vx,0);assert.equal(s.matchTime,15);
  s.elapsed=18.1;tick(s);assert.equal(s.phase,'teleop');s.elapsed=123.1;tick(s);assert.equal(s.phase,'endgame');s.elapsed=152.99;tick(s);assert.equal(s.mode,'finished');assert.equal(s.matchTime,150);
  const score=s.score.red;advance(s,{},2);assert.equal(s.score.red,score);
});
test('sandbox has no timer and permits repeat scoring at the same bay',()=>{
  const s=createState(),p=s.ports.find(p=>p.id==='red-ship-front--0.37');
  Object.assign(s.robot,{x:p.x-.91,z:p.z,y:0,heading:Math.PI/2,held:'hatch',lift:.48});
  place(s);assert.equal(s.score.red,0);advance(s,{},2);assert.equal(s.score.red,2);assert.equal(p.hatch,true);
  s.robot.held='hatch';place(s);advance(s,{},2);assert.equal(s.score.red,4);
  s.elapsed=1000;tick(s);assert.equal(s.mode,'sandbox');assert.equal(phaseAt(s),'sandbox');
});
test('cargo travels before being retained and scoring is not immediate',()=>{
  const s=createState(),p=s.ports.find(p=>p.id==='red-ship-front--0.37');p.hatch=true;
  Object.assign(s.robot,{x:p.x-.91,z:p.z,y:0,heading:Math.PI/2,held:'cargo',lift:1.12});
  place(s);advance(s,{},.32);assert.equal(s.score.red,0);assert.ok(s.flights.length>0);advance(s,{},1);assert.equal(s.score.red,3);assert.equal(p.cargo,true);
});
test('uncovered ship cargo spills after Sandstorm and the score reconciles',()=>{
  const s=createState('elevator','red',1,'match'),p=s.ports.find(p=>p.id==='red-ship-front--0.37');
  p.cargo=true;s.score.red+=3;s.breakdown.pieces=3;s.scored.cargo=1;s.elapsed=14.99;tick(s);
  assert.equal(p.cargo,false);assert.equal(s.score.red,12);assert.equal(s.breakdown.pieces,0);assert.equal(s.scored.cargo,0);assert.equal(s.events.at(-1).type,'cargo-spill');
});
test('tank assist can complete an angled approach without strafing',()=>{
  const s=createState();Object.assign(s.robot,{x:-3.85,z:-1.12,y:0,heading:Math.PI/2,held:'hatch'});
  place(s);advance(s,{},8);assert.equal(s.score.red,2);assert.equal(s.robot.held,null);assert.equal(s.assist,null);
});
test('out-of-reach release misses, leaves a physical piece, and gives no score',()=>{
  const s=createState();s.robot.held='hatch';const before=s.pieces.filter(p=>p.active).length;place(s);
  assert.equal(s.robot.held,null);assert.equal(s.score.red,0);assert.equal(s.pieces.filter(p=>p.active).length,before+1);assert.equal(s.pieces.at(-1).kind,'hatch');
});
test('station assist aligns and animates either piece before acquisition',()=>{
  for(const kind of ['hatch','cargo']){const s=createState();Object.assign(s.robot,{x:-7.14,z:-2.85,y:0,heading:-Math.PI/2});s.selectedPiece=kind;
    collect(s);assert.equal(s.robot.held,null);assert.equal(s.assist.type,'station');advance(s,{},3);assert.equal(s.robot.held,kind);assert.equal(s.assist,null);
  }
});
test('only ground-intake archetypes can collect flat panels',()=>{
  for(const id of ['elevator','ground-tank','ground-swerve']){
    const s=createState(id);Object.assign(s.robot,{x:4,z:1,y:0,heading:0});s.pieces=[newPiece('hatch',4,1.65)];collect(s);advance(s,{},.2);assert.equal(s.robot.held,null);advance(s,{},2);
    assert.equal(s.robot.held,id==='elevator'?null:'hatch');
  }
});
test('empty elevators move gradually to selected levels and back down',()=>{
  const s=createState();changeLevel(s,3);assert.equal(s.robot.lift,.48);assert.equal(s.robot.held,null);
  tick(s);assert.ok(s.robot.lift>.48&&s.robot.lift<.49);advance(s,{},.4);assert.ok(s.robot.lift>.5&&s.robot.lift<1);
  advance(s,{},4);assert.ok(Math.abs(s.robot.lift-1.90)<.001);assert.equal(s.robot.liftVelocity,0);
  changeLevel(s,1);advance(s,{},.4);assert.ok(s.robot.lift<1.90&&s.robot.lift>.48);advance(s,{},4);assert.ok(Math.abs(s.robot.lift-.48)<.001);
});
test('tank and swerve accelerate and brake rather than snapping to speed',()=>{
  for(const id of ['elevator','swerve']){
    const s=createState(id);Object.assign(s.robot,{x:-4.5,z:1.3,y:0});tick(s,{forward:1});const start=Math.hypot(s.robot.vx,s.robot.vz);assert.ok(start>0&&start<.17);
    advance(s,{forward:1},.25);const mid=Math.hypot(s.robot.vx,s.robot.vz);assert.ok(mid>start&&mid<2.7);
    advance(s,{forward:1},.5);const fast=Math.hypot(s.robot.vx,s.robot.vz);assert.ok(fast>mid&&fast<=3.71);
    tick(s,{});const braking=Math.hypot(s.robot.vx,s.robot.vz);assert.ok(braking>0&&braking<fast);advance(s,{},1);assert.ok(Math.hypot(s.robot.vx,s.robot.vz)<.001);
  }
});
test('turning and acceleration settings change handling without affecting the selected drive speed',()=>{
  const slow=createState('swerve','red',1,'sandbox',{turnScale:.75,acceleration:2.4});
  const quick=createState('swerve','red',1,'sandbox',{turnScale:2,acceleration:8.64});
  for(const s of [slow,quick])Object.assign(s.robot,{x:4,z:0,y:0});
  advance(slow,{forward:1,turn:1},.3);advance(quick,{forward:1,turn:1},.3);
  assert.ok(quick.robot.omega>slow.robot.omega);assert.ok(Math.hypot(quick.robot.vx,quick.robot.vz)>Math.hypot(slow.robot.vx,slow.robot.vz));assert.equal(quick.speedScale,slow.speedScale);
});
test('field reset freezes an elevator in mid-travel',()=>{
  const s=createState('elevator','red',1,'match');changeLevel(s,3);advance(s,{},.5);s.elapsed=14.99;tick(s);
  const lift=s.robot.lift;advance(s,{},2);assert.equal(s.robot.lift,lift);assert.equal(s.robot.liftVelocity,0);
});
test('robot bumpers push cargo and momentum decays on the carpet',()=>{
  const s=createState();Object.assign(s.robot,{x:4,z:0,y:0,heading:Math.PI/2});s.pieces=[newPiece('cargo',4.72,0)];
  advance(s,{forward:1},.45);const g=s.pieces[0];assert.ok(g.x>4.9);assert.ok(g.vx>0);s.robot.x=-4;
  const speed=Math.abs(g.vx);advance(s,{},1);assert.ok(Math.abs(g.vx)<speed);
});
test('higher HAB decks require the supported climb sequence',()=>{
  const s=createState();Object.assign(s.robot,{x:-6.25,z:0,y:.08,heading:-Math.PI/2,driveVelocity:1.5,vx:-1.5,omega:.5});s.climbTarget=3;
  startClimb(s);assert.ok(s.robot.climb);assert.equal(s.robot.driveVelocity,0);assert.equal(s.robot.omega,0);advance(s,{},2);assert.equal(s.robot.climb.stage,'traverse');assert.equal(habLevel(s),0);advance(s,{},7);assert.equal(habLevel(s),3);assert.equal(s.robot.x,-7.51);
  s.mode='match';s.elapsed=152.99;tick(s);assert.equal(s.breakdown.hab,12);assert.equal(s.mode,'finished');
});
test('reach restrictions and replay validation remain enforced',()=>{
  const s=createState('ground-swerve');changeLevel(s,3);assert.equal(s.robot.level,1);s.ports[0].x=900;
  const data={format:'deepspacesim-replay-v2',frames:[{time:0,state:snapshot(s)}]};assert.notEqual(validateReplay(data).frames[0].state.ports[0].x,900);
  data.frames[0].state.robot.x=Infinity;assert.throws(()=>validateReplay(data));
});
test('cargo ship hatch anchors stay at their single physical height',()=>{
  const s=createState(),ship=s.ports.find(p=>p.structure==='ship');
  assert.equal(portAnchor({...ship,level:2},'hatch').y,.48);
  assert.equal(validPort({...ship,level:2}),false);
  assert.equal(validPort({...ship,level:3}),false);
});
test('upper rocket targets are not highlighted over the ship or station',()=>{
  const s=createState();s.robot.held='hatch';changeLevel(s,2);
  for(const pose of [{x:-3.53,z:-.37},{x:-7.14,z:-2.85}]){
    Object.assign(s.robot,pose);const target=targetStatus(s);assert.equal(target.highlight,false);assert.equal(target.ready,false);
  }
  Object.assign(s.robot,{x:-3.6,z:-2.67,y:0});const target=targetStatus(s);
  assert.equal(target.highlight,true);assert.equal(target.port.structure,'rocket');assert.equal(target.port.level,2);assert.equal(target.anchor.y,1.19);
  s.robot.held=null;assert.equal(targetStatus(s).highlight,false);
});
test('too-close tank scoring reverses without the old 360-degree turn',()=>{
  const s=createState();Object.assign(s.robot,{x:-3.2,z:-.37,y:0,heading:Math.PI/2,held:'hatch'});
  place(s);let angle=0,reversed=false;
  for(let i=0;i<600&&s.assist;i++){const before=s.robot.heading;tick(s);angle+=Math.abs(wrap(s.robot.heading-before));reversed||=s.robot.driveVelocity<-.01;}
  assert.equal(s.score.red,2);assert.ok(reversed);assert.ok(angle<.01);assert.equal(s.assist,null);
});
test('scoring from varied headings completes without a full spin',()=>{
  for(const id of ['elevator','swerve'])for(const x of [-3.2,-3.53,-3.9])for(let i=0;i<8;i++){
    const s=createState(id);Object.assign(s.robot,{x,z:-.37,y:0,heading:-Math.PI+i*Math.PI/4,held:'hatch'});
    place(s);let angle=0;
    for(let frame=0;frame<600&&s.assist;frame++){const before=s.robot.heading;tick(s);angle+=Math.abs(wrap(s.robot.heading-before));}
    assert.equal(s.score.red,2,`${id}, x=${x}, heading=${i}`);assert.ok(angle<Math.PI*1.1,`${id} rotated ${angle} radians`);
  }
});
test('station alignment can back out without spinning or using scoring height',()=>{
  const s=createState();Object.assign(s.robot,{x:-7.55,z:-2.85,y:0,heading:-Math.PI/2,level:2,lift:1.19});
  collect(s);let angle=0,reversed=false;
  for(let i=0;i<600&&s.assist;i++){const before=s.robot.heading;tick(s);angle+=Math.abs(wrap(s.robot.heading-before));reversed||=s.robot.driveVelocity<-.01;}
  assert.equal(s.robot.held,'hatch');assert.ok(reversed);assert.ok(angle<.01);assert.ok(Math.abs(s.robot.lift-.48)<.03);
});
test('both alliances can back into hatch and cargo poses at ships and rockets',()=>{
  for(const alliance of ['red','blue'])for(const id of ['elevator','swerve'])for(const kind of ['hatch','cargo'])for(const structure of ['ship','rocket']){
    const s=createState(id,alliance);if(kind==='cargo')for(const p of s.ports)p.hatch=true;
    const p=s.ports.find(p=>p.alliance===alliance&&p.structure===structure&&p.level===1),a=portAnchor(p,kind);
    Object.assign(s.robot,{x:a.x+a.nx*.55,z:a.z+a.nz*.55,y:0,heading:Math.atan2(-a.nx,-a.nz),held:kind});
    assert.equal(targetStatus(s).ready,true);place(s);let angle=0;
    for(let i=0;i<600&&(s.assist||s.flights.length);i++){const before=s.robot.heading;tick(s);angle+=Math.abs(wrap(s.robot.heading-before));}
    assert.equal(s.score[alliance],kind==='hatch'?2:3,`${alliance}/${id}/${kind}/${structure}`);assert.ok(angle<.02);
  }
});

test('camera-relative swerve follows the view at every robot orientation',()=>{
  for(const camera of [0,.7,Math.PI,-2])for(const heading of [0,1,2,-2]){
    const s=createState('swerve');Object.assign(s.robot,{x:4.2,z:0,y:0,heading});
    advance(s,{forward:1,referenceHeading:camera},.2);
    assert.ok(Math.abs(Math.atan2(s.robot.vx,s.robot.vz)-camera)<1e-8);
  }
  const s=createState('swerve');Object.assign(s.robot,{x:4,z:0,y:0});advance(s,{forward:1,strafe:1,turn:1,referenceHeading:0},.2);
  assert.ok(s.robot.vx>0&&s.robot.vz>0&&s.robot.omega>0);assert.ok(Math.hypot(s.robot.vx,s.robot.vz)<=s.acceleration*.201);
});

test('HAB body and all four feet stay above their support surface throughout climbs',async()=>{
  const {supportHeight,terrainHeight}=await import('../dist/hab.js');
  for(const alliance of ['red','blue'])for(const level of [2,3]){
    const s=createState('elevator',alliance),side=alliance==='red'?-1:1;
    Object.assign(s.robot,{x:side*6.25,z:level===3?0:1.12,y:.08,heading:side*Math.PI/2});s.climbTarget=level;startClimb(s);assert.ok(s.robot.climb);
    for(let i=0;i<720&&s.robot.climb;i++){
      tick(s);const r=s.robot;assert.ok(r.y>=supportHeight(r.x,r.z,r.heading)-.001);
      for(const f of r.climb?.feet||[]){const x=r.x+f.x*Math.cos(r.heading)+f.z*Math.sin(r.heading),z=r.z-f.x*Math.sin(r.heading)+f.z*Math.cos(r.heading);assert.ok(f.y-.014>=terrainHeight(x,z)-.001);}
    }
    assert.equal(s.robot.climb,null);assert.equal(habLevel(s),level);
  }
});

test('two practice allies board, rise, replay, and receive supported HAB points',()=>{
  for(const alliance of ['red','blue']){
    const s=createState('buddy-lifter',alliance),side=alliance==='red'?-1:1;
    Object.assign(s.robot,{x:side*6.25,z:0,y:.08,heading:side*Math.PI/2});
    assert.match(deployBuddies(s),/deploying/);advance(s,{},4);assert.equal(s.partners.filter(p=>p.loaded).length,2);
    startClimb(s);assert.equal(s.robot.climb.buddy,true);advance(s,{},10);assert.equal(habLevel(s),3);assert.equal(s.buddyRaised,true);
    assert.ok(s.partners.every(p=>p.y>=.60));
    const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;
    assert.equal(clean.partners.length,2);assert.equal(clean.buddyRaised,true);assert.equal(clean.driveFrame,'camera');
    s.mode='match';s.elapsed=152.99;tick(s);assert.equal(s.breakdown.hab,12);assert.equal(s.breakdown.buddy,24);
  }
});

test('practice allies exit during Sandstorm and stop during field reset',()=>{
  const s=createState('buddy-lifter','red',1,'match');advance(s,{},4);assert.ok(s.partners.every(p=>p.exited));assert.equal(s.breakdown.sandstorm,6);
  s.elapsed=14.99;tick(s);const pose=snapshot(s.partners);advance(s,{},2);assert.deepEqual(s.partners,pose);
});

test('swerve alignment translates directly while rotating toward the port',()=>{
  const s=createState('swerve');Object.assign(s.robot,{x:-3.9,z:-.37,y:0,heading:0,held:'hatch'});place(s);
  const x=s.robot.x,h=s.robot.heading;advance(s,{},.1);assert.ok(s.robot.x>x);assert.ok(s.robot.heading>h);advance(s,{},3);assert.equal(s.score.red,2);
});
