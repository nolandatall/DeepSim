import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,createRoomMatch,drop,place,profileFor,robotBlocked,tick,tickRoomMatch} from '../dist/engine.js';
import {judgeMatch} from '../dist/match-rules.js';
import {packRoomPieces,unpackRoomPieces} from '../dist/room-pieces.js';

function room(...alliances){
  const {drivers}=createRoomMatch(alliances.map((alliance,i)=>({id:String(i),alliance,profileId:'high-swerve'})),{matchType:'qualification'});
  for(const s of drivers){s.elapsed=125;s.phase='endgame';s.matchTime=122;s.transitionDone=true;Object.assign(s.robot,{y:0,z:2,heading:0});}
  return drivers;
}

test('G11 charges the opponent for each powered shot at the defense line, but not a drop',()=>{
  for(const [alliance,sign,opponent] of [['red',1,'blue'],['blue',-1,'red']]){
    const s=createState('high-swerve',alliance,undefined,'match',{preload:'cargo'});
    s.phase='teleop';s.elapsed=50;
    // Bumpers break the plane before the robot center reaches it.
    Object.assign(s.robot,{x:0,z:1.4,heading:sign*Math.PI/2});
    assert.match(place(s),/G11/);
    assert.equal(s.flights.length,1);
    assert.equal(s.rules.points[opponent],3);
    s.robot.held='cargo';drop(s);
    assert.equal(s.rules.points[opponent],3);
    s.robot.held='cargo';place(s);
    assert.equal(s.rules.points[opponent],6);
  }
});

test('G13 gives three foul points and awards L3 on protected contact in the final 30 seconds',()=>{
  const drivers=room('red','blue'),[a,b]=drivers;
  // The blue bumpers are entirely behind the blue HAB line.
  Object.assign(a.robot,{x:5.62,z:3,heading:Math.PI/2});
  Object.assign(b.robot,{x:6.48,z:3,heading:-Math.PI/2});
  tickRoomMatch(drivers,{});
  assert.equal(a.rules.latest.rule,'G13');
  assert.equal(a.rules.points.blue,3);
  assert.ok(a.rules.habAwards[b.playerId]);
  a.elapsed=158;
  tickRoomMatch(drivers,{});
  assert.equal(b.breakdown.hab,12);
  assert.equal(b.score.blue,15);
});

test('G13 uses the entire bumper footprint and only grants climb credit in endgame',()=>{
  for(const [victimX,when,points] of [[6.10,125,0],[6.48,100,3]]){
    const drivers=room('red','blue'),[a,b]=drivers;
    a.elapsed=when;
    Object.assign(a.robot,{x:victimX-.86,z:3,heading:Math.PI/2});
    Object.assign(b.robot,{x:victimX,z:3,heading:-Math.PI/2});
    tickRoomMatch(drivers,{});
    assert.equal(a.rules.points.blue,points);
    assert.equal(a.rules.habAwards[b.playerId],undefined);
  }
});

test('G13 charges once for sustained contact and rearms after real separation',()=>{
  const drivers=room('red','blue'),[a,b]=drivers;
  Object.assign(a.robot,{x:5.60,z:3,heading:Math.PI/2});
  Object.assign(b.robot,{x:6.52,z:3,heading:-Math.PI/2});
  const step=contacts=>judgeMatch(drivers,drivers.map(s=>({...s.robot})),{},contacts,profileFor,robotBlocked,1/60);
  const contacts=[[0,1,{depth:.02}]];
  step(contacts);
  a.robot.x-=.10;
  a.elapsed+=.4;
  step([]);
  a.robot.x+=.10;
  step(contacts);
  assert.equal(a.rules.points.blue,3);
  a.robot.x-=.5;
  step([]);
  a.robot.x+=.5;
  step(contacts);
  assert.equal(a.rules.points.blue,6);
});

test('G16 calls sustained rocket contact only in qualifications and the final twenty seconds',()=>{
  for(const [matchType,elapsed,turn,expected] of [['qualification',133,0,3],['qualification',131,0,0],['playoff',133,0,0],['qualification',133,1,0]]){
    const s=createState('high-swerve','red',undefined,'match',{matchType});
    s.elapsed=elapsed;s.transitionDone=true;s.pieces=[];
    Object.assign(s.robot,{x:2.44,z:2.546,heading:0,y:0,held:null});
    for(let i=0;i<30;i++)tick(s,turn?{strafe:1,referenceHeading:0}:{forward:1,referenceHeading:0});
    assert.equal(s.rules.points.blue,expected);
    assert.equal(!!s.rules.rocketRP.blue,!!expected);
  }
});

test('G9 and G10 use the defense line and share a five-second count',()=>{
  const [a,b]=room('red','red');
  a.robot.x=.01;b.robot.x=1.2;b.robot.placementProgress=.8;
  const drivers=[a,b],step=()=>judgeMatch(drivers,drivers.map(s=>({...s.robot})),{},[],profileFor,robotBlocked,1/60);
  step();
  assert.equal(a.rules.points.blue,3);
  assert.equal(a.rules.latest.also,'G10');
  a.elapsed+=4.99;b.elapsed=a.elapsed;step();
  assert.equal(a.rules.points.blue,3);
  a.elapsed+=.02;b.elapsed=a.elapsed;step();
  assert.equal(a.rules.points.blue,13);
  b.robot.x=-2;step();
  b.robot.x=1.2;b.robot.placementProgress=0;step();
  assert.equal(a.rules.points.blue,16);
});

test('G18 leaves a legal moving bumper push alone and calls a pin after five seconds',()=>{
  const drivers=room('red','blue'),[a,b]=drivers;
  a.robot.x=-1.88;b.robot.x=-1;
  b.robot.z=a.robot.z=2;
  const input={0:{strafe:1,referenceHeading:0}},contact=[[0,1,{depth:.02}]];
  const step=(previous,blocked)=>judgeMatch(drivers,previous,input,contact,profileFor,blocked,1/60);
  step([a.robot,{...b.robot,x:b.robot.x-.015}],()=>false);
  assert.equal(a.ruleFlags.pins,undefined);
  step(drivers.map(s=>({...s.robot})),()=>true);
  a.elapsed+=4.99;b.elapsed=a.elapsed;step(drivers.map(s=>({...s.robot})),()=>true);
  assert.equal(a.rules.points.blue,0);
  a.elapsed+=.02;b.elapsed=a.elapsed;step(drivers.map(s=>({...s.robot})),()=>true);
  assert.equal(a.rules.latest.rule,'G18');
  assert.equal(a.rules.points.blue,3);
});

test('compact room pieces retain stable array positions and shot metadata through JSON',()=>{
  const {pieces}=createState();
  Object.assign(pieces[1],{id:88,active:false,squashX:0,grounded:false,sourceAlliance:'blue',sourceId:'2',pendingScore:true,custom:null,release:{id:5}});
  const field={pieces,score:{red:0,blue:4}};
  const packed=JSON.stringify(packRoomPieces(field));
  assert.ok(packed.length<JSON.stringify(field).length*.65);
  assert.deepEqual(unpackRoomPieces(JSON.parse(packed)),JSON.parse(JSON.stringify(field)));
});
