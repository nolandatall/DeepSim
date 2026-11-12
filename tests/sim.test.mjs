import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createState,tick,collect,place,changeLevel,blocked,validateReplay,snapshot} from '../dist/sim.js';
function advance(state,input,seconds=1){for(let i=0;i<seconds*60;i++)tick(state,input,1/60);}
test('tank ignores lateral translation while swerve can strafe',()=>{
  const tank=createState(),swerve=createState('swerve');
  advance(tank,{strafe:1});advance(swerve,{strafe:1});
  assert.equal(tank.robot.z,-.9);assert.ok(swerve.robot.z < -2);
});
test('wall and cargo ship collisions stop the robot',()=>{
  const s=createState();s.robot.x=-4;s.robot.z=0;s.robot.heading=Math.PI/2;
  advance(s,{forward:1},4);assert.ok(s.robot.x<=-2.99);assert.equal(blocked(s.robot.x,s.robot.z),false);
  s.robot.x=-4;s.robot.heading=-Math.PI/2;advance(s,{forward:1},5);assert.ok(s.robot.x>=-7.75);
});
test('a robot holds one piece; hatch specialist cannot acquire cargo',()=>{
  const s=createState('hatch');s.robot.x=-7.4;s.robot.z=2.85;
  s.selectedPiece='cargo';collect(s);assert.equal(s.robot.held,null);
  s.selectedPiece='hatch';collect(s);assert.equal(s.robot.held,'hatch');
  collect(s);assert.equal(s.robot.held,'hatch');
});
test('placement checks alliance, height, orientation, and hatch retention',()=>{
  const s=createState(),port=s.ports.find(p=>p.id==='red-ship-front--0.37');
  s.robot.x=port.x-0.7;s.robot.z=port.z;s.robot.heading=-Math.PI/2;s.robot.held='hatch';
  place(s);assert.equal(s.score.red,0);assert.equal(port.hatch,false);
  s.robot.heading=Math.PI/2;place(s);assert.equal(port.hatch,true);assert.equal(s.score.red,2);assert.equal(s.robot.held,null);
  s.robot.held='cargo';place(s);assert.equal(port.cargo,true);assert.equal(s.score.red,5);
  s.robot.held='cargo';place(s);assert.equal(s.score.red,5);
});
test('cargo cannot be retained at an uncovered port',()=>{
  const s=createState(),port=s.ports.find(p=>p.id==='red-ship-front--0.37');
  Object.assign(s.robot,{x:port.x-.7,z:port.z,heading:Math.PI/2,held:'cargo'});
  place(s);assert.equal(s.score.red,0);assert.equal(s.robot.held,'cargo');
});
test('archetype reach is enforced and timed drill stops at 150 seconds',()=>{
  const s=createState('swerve');changeLevel(s,3);assert.equal(s.robot.level,1);
  s.mode='match';advance(s,{},151);assert.equal(s.mode,'finished');assert.equal(s.elapsed,150);
});
test('replays validate positions and use canonical geometry',()=>{
  const s=createState();s.ports[0].x=900;
  const data={format:'deepspacesim-replay-v1',frames:[{time:0,state:snapshot(s)}]};
  const result=validateReplay(data);assert.notEqual(result.frames[0].state.ports[0].x,900);
  data.frames[0].state.robot.x=Infinity;assert.throws(()=>validateReplay(data));
});
