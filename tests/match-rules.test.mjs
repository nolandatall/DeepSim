import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,createRoomMatch,drop,place,profileFor,robotBlocked,tick,tickRoomMatch} from '../dist/engine.js';
import {judgeMatch} from '../dist/match-rules.js';
import {groundPose} from '../dist/hab.js';
import {pinProgress} from '../dist/pin-timing.js';
import {createPinRings} from '../dist/pin-rings.js';
import {resultBreakdown} from '../dist/match-results.js';
import {Scene} from '../dist/vendor/three.module.js';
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

test('G13 includes the HAB ramp when tilted bumper faces meet at different chassis heights',()=>{
  for(const [victimX,expected] of [[6.315,3],[6.295,0]]){
    const drivers=room('red','blue'),[a,b]=drivers;
    Object.assign(b.robot,{x:victimX,z:0,y:.25,pitch:-.125,heading:Math.PI/2});
    Object.assign(a.robot,{x:victimX-1.02,z:0,heading:Math.PI/2});
    const poses=drivers.map(s=>({...s.robot}));
    judgeMatch(drivers,poses,{},[],profileFor,robotBlocked,1/60);
    assert.equal(a.rules.points.blue,0);
    judgeMatch(drivers,poses,{0:{forward:1,referenceHeading:Math.PI/2}},[],profileFor,robotBlocked,1/60);
    assert.equal(a.rules.points.blue,expected);
    assert.equal(!!a.rules.habAwards[b.playerId],!!expected);
  }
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

test('only the driver trapping an opposing robot against a HAB riser gets a pin count',()=>{
  for(const alliance of ['red','blue']){
    const opponent=alliance==='red'?'blue':'red',side=opponent==='red'?-1:1;
    const drivers=room(alliance,opponent),[pusher,victim]=drivers;
    Object.assign(pusher.robot,{x:side*5.64,z:0,heading:0,held:null});
    Object.assign(victim.robot,{x:side*6.54,z:0,heading:0,held:null});
    for(let i=0;i<30;i++)for(const {robot} of drivers)groundPose(robot,1/60);
    const inputs={0:{strafe:side,referenceHeading:0},1:{strafe:-side,referenceHeading:0}};
    // Both drivers press into almost touching bumpers at the ramp edge.
    judgeMatch(drivers,drivers.map(s=>({...s.robot})),inputs,[],profileFor,robotBlocked,1/60);
    assert.deepEqual(pusher.rules.pins.map(pin=>[pin.pinner,pin.target]),[[pusher.playerId,victim.playerId]]);
    assert.deepEqual(pusher.rules.points,{[alliance]:0,[opponent]:3});
    for(let i=0;i<301;i++)tickRoomMatch(drivers,inputs);
    assert.equal(pusher.rules.latest.rule,'G18');
    assert.equal(pusher.rules.latest.team,alliance);
    assert.deepEqual(pusher.rules.points,{[alliance]:0,[opponent]:6});
  }
});

test('opposing drive inputs alone cannot start a pin in open space',()=>{
  const drivers=room('red','blue'),[a,b]=drivers;
  a.robot.x=-1.88;b.robot.x=-1;
  const input={0:{strafe:1,referenceHeading:0},1:{strafe:-1,referenceHeading:0}};
  judgeMatch(drivers,drivers.map(s=>({...s.robot})),input,[[0,1,{depth:.02}]],profileFor,robotBlocked,1/60);
  assert.deepEqual(a.rules.pins,[]);
});

test('a prolonged pin gives the opponent foul points while both alliances keep their playoff scores',()=>{
  const drivers=room('red','blue'),[a,b]=drivers;
  for(const driver of drivers)driver.matchType='playoff';
  a.score.red=8;
  Object.assign(a.robot,{x:-1.88,z:2});
  Object.assign(b.robot,{x:-1,z:2});
  for(const elapsed of [125,130,135,140,145]){
    a.elapsed=b.elapsed=elapsed;
    judgeMatch(drivers,drivers.map(s=>({...s.robot})),{0:{strafe:1,referenceHeading:0}},
      [[0,1,{depth:.01}]],profileFor,()=>true,1/60);
  }
  assert.equal(a.rules.calls,4);
  assert.equal(a.rules.points.blue,12);
  assert.equal(a.rules.latest.points,3);
  assert.equal(a.rules.cards,undefined);

  // A room saved before the update can still contain a card in its ledger.
  a.rules.cards={red:'red'};
  a.elapsed=158;
  tickRoomMatch(drivers,{});
  assert.equal(a.phase,'finished');
  assert.equal(resultBreakdown(a).total,8);
  assert.equal(resultBreakdown(b).total,12);
});

test('the pin countdown pauses for short retreats and resumes with only the remaining contact time',()=>{
  const drivers=room('red','blue'),[a,b]=drivers;
  const contacts=[[0,1,{depth:.01}]],input={0:{strafe:1,referenceHeading:0}};
  Object.assign(a.robot,{x:-1.88,z:2});
  Object.assign(b.robot,{x:-1,z:2});
  const step=(seconds,touching)=>{a.elapsed+=seconds;b.elapsed=a.elapsed;
    judgeMatch(drivers,drivers.map(s=>({...s.robot})),input,touching?contacts:[],profileFor,()=>true,1/60);};
  step(0,true);
  const pin=a.rules.pins[0];
  assert.equal(pin.target,b.playerId);
  assert.equal(pinProgress(pin,pin.start+2.49).color,0xffd374);
  assert.equal(pinProgress(pin,pin.start+2.5).color,0xff4c59);
  assert.ok(pinProgress(pin,pin.start+5).progress<1);
  step(2,true);
  a.robot.x=b.robot.x-2.70;
  step(0,false);
  step(8,false);
  assert.equal(a.rules.pins[0].releasedAt,undefined);
  assert.equal(a.rules.points.blue,0);
  const paused=pinProgress(a.rules.pins[0],a.elapsed+1);
  assert.deepEqual(paused,{progress:.4,color:0xffd374});
  a.robot.x=-1.88;
  step(0,true);
  assert.deepEqual(pinProgress(a.rules.pins[0],a.elapsed),paused);
  assert.equal(a.rules.pins[0].pausedAt,undefined);
  step(2.99,true);
  assert.equal(a.rules.points.blue,0);
  step(.01,true);
  assert.equal(a.rules.latest.rule,'G18');
  assert.equal(pinProgress(a.rules.pins[0],a.elapsed).progress,1);
});

test('the blue reset starts at a six-foot bumper gap and an early re-pin still fouls',()=>{
  const drivers=room('red','blue'),[a,b]=drivers;
  const contacts=[[0,1,{depth:.01}]],input={0:{strafe:1,referenceHeading:0}};
  Object.assign(a.robot,{x:-1.88,z:2});
  Object.assign(b.robot,{x:-1,z:2});
  const step=(seconds,touching)=>{a.elapsed+=seconds;b.elapsed=a.elapsed;
    judgeMatch(drivers,drivers.map(s=>({...s.robot})),input,touching?contacts:[],profileFor,()=>true,1/60);};
  step(0,true);
  step(2,true);
  a.robot.x=b.robot.x-2.70;
  step(0,false);
  assert.deepEqual(pinProgress(a.rules.pins[0],a.elapsed),{progress:.4,color:0xffd374});
  a.robot.x=b.robot.x-2.73;
  step(.1,false);
  const releasedAt=a.rules.pins[0].releasedAt;
  assert.equal(releasedAt,a.elapsed);
  assert.deepEqual(pinProgress(a.rules.pins[0],releasedAt+1.5),{progress:.5,color:0x78d9ff});
  a.robot.x=-1.88;
  step(2.99,true);
  assert.equal(a.rules.points.blue,3);
  assert.equal(a.rules.pins[0].releasedAt,undefined);
  assert.equal(pinProgress(a.rules.pins[0],a.elapsed).progress,0);
  a.robot.x=b.robot.x-2.73;
  step(.1,false);
  a.robot.x=-1.88;
  step(3,true);
  assert.equal(a.rules.points.blue,3);
});

test('G18 ends a pin without a foul when the opponent follows a real retreat',()=>{
  const drivers=room('red','blue'),[a,b]=drivers;
  Object.assign(a.robot,{x:-1.88,z:2});
  Object.assign(b.robot,{x:-1,z:2});
  judgeMatch(drivers,drivers.map(s=>({...s.robot})),{0:{strafe:1,referenceHeading:0}},
    [[0,1,{depth:.01}]],profileFor,()=>true,1/60);
  const previous=drivers.map(s=>({...s.robot}));
  a.robot.x-=.02;b.robot.x-=.01;a.elapsed+=1;b.elapsed=a.elapsed;
  judgeMatch(drivers,previous,{0:{strafe:-1,referenceHeading:0},1:{strafe:-1,referenceHeading:0}},
    [],profileFor,()=>true,1/60);
  assert.deepEqual(a.rules.pins,[]);
  assert.equal(a.rules.points.blue,0);
});

test('drivers on both sides can see the countdown and foul ring over field geometry',()=>{
  const [a,b,teammate]=room('red','blue','blue'),scene=new Scene(),draw=createPinRings(scene);
  Object.assign(b.robot,{x:-1,z:2.5});
  const pin={target:b.playerId,pinner:a.playerId,start:a.elapsed-.5,fouled:false};
  a.rules.pins=[pin];
  for(const driver of [a,b,teammate]){
    driver.remoteRobots=[a,b,teammate].filter(peer=>peer!==driver).map(peer=>({...peer.robot,id:peer.playerId}));
    draw(driver,'game');
    const [group]=scene.children;
    assert.equal(group.visible,true);
    assert.equal(group.position.x,b.robot.x);
    assert.equal(group.position.z,b.robot.z);
  }
  const [group]=scene.children,arc=group.children[1],partial=arc.geometry.drawRange.count;
  assert.ok(group.children.every(mesh=>mesh.material.depthTest===false));
  assert.ok(partial>0&&partial<arc.geometry.index.count);
  assert.equal(arc.material.color.getHex(),0xffd374);
  pin.start=a.elapsed-5;
  pin.lastFoulAt=a.elapsed;
  pin.foulContactSeconds=5;
  draw(a,'game');
  assert.equal(arc.geometry.drawRange.count,arc.geometry.index.count);
  assert.equal(arc.material.color.getHex(),0xff4c59);
  pin.pausedAt=a.elapsed;
  a.pinTime=a.elapsed+1.49;
  draw(a,'game');
  assert.equal(arc.geometry.drawRange.count,arc.geometry.index.count);
  a.pinTime=a.elapsed+1.5;
  draw(a,'game');
  assert.equal(arc.geometry.drawRange.count,0);
  delete pin.pausedAt;
  a.pinTime=a.elapsed+3.25;
  draw(a,'game');
  assert.equal(arc.geometry.drawRange.count,arc.geometry.index.count/2);
  a.rules.pins=[];
  draw(a,'game');
  assert.equal(group.visible,false);
});

test('compact room pieces retain stable array positions and shot metadata through JSON',()=>{
  const {pieces}=createState();
  Object.assign(pieces[1],{id:88,active:false,squashX:0,grounded:false,sourceAlliance:'blue',sourceId:'2',pendingScore:true,custom:null,release:{id:5}});
  const field={pieces,score:{red:0,blue:4}};
  const packed=JSON.stringify(packRoomPieces(field));
  assert.ok(packed.length<JSON.stringify(field).length*.65);
  assert.deepEqual(unpackRoomPieces(JSON.parse(packed)),JSON.parse(JSON.stringify(field)));
});

test('G16 counts a Tank pressing against a rocket from the side despite collision clearance',()=>{
  const [s]=room('red');
  s.profileId='elevator';s.matchTime=134;s.elapsed=137;
  Object.assign(s.robot,{x:1.407,z:3.55,y:0,heading:Math.PI/2});
  for(let i=0;i<40;i++){
    judgeMatch([s],[{...s.robot}],{[s.playerId]:{forward:1}},[],profileFor,robotBlocked,1/60);
  }
  assert.equal(s.rules.points.blue,3);
  assert.equal(s.rules.latest.rule,'G16');
});
