import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createMemoryRoomStore,createRoomAPI} from '../multiplayer-room.mjs';
import {createRoomMatch,tickRoomMatch,newPiece,predictRoomDrive} from '../dist/engine.js';
import {createMultiplayerView} from '../dist/multiplayer-view.js';
import {shipCargoRest} from '../dist/ship-layout.js';
import {bumperContact} from '../dist/robot-contacts.js';

function endpoints(store=createMemoryRoomStore()){
  let now=0;
  const handle=createRoomAPI(store,{clock:()=>now,randomHex:size=>randomBytes(size).toString('hex')});
  async function post(body){
    const response=await handle(new Request('http://localhost/api/multiplayer',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
    }));
    return {status:response.status,...await response.json()};
  }
  return {post,from:(seat,type,body={})=>post({code:seat.code,token:seat.token,type,...body}),
    step:ms=>{now+=ms;},read:code=>store.read(code,now)};
}

test('the host can start an uneven match with open slots and no ready requirement',async()=>{
  const {post,from,step}=endpoints();
  const host=await post({type:'create',profileId:'elevator'});
  const guest=await post({type:'join',code:host.code});
  const teammate=await post({type:'join',code:host.code,profileId:'swerve'});
  assert.equal(guest.alliance,'blue');
  assert.equal(teammate.alliance,'red');
  assert.equal((await from(guest,'start')).status,409);
  const start=await from(host,'start');
  assert.equal(start.countdown,3);
  assert.equal(start.state.remoteRobots.length,2);
  assert.equal(start.roster.filter(p=>p.alliance==='red').length,2);
  assert.equal((await post({type:'join',code:host.code})).status,409);
  assert.equal((await from(guest,'sync',{seq:1,actions:['drop']})).state.robot.held,'hatch');
  step(3100);
  assert.equal((await from(guest,'sync',{token:'fake',seq:1})).status,401);
  await from(guest,'sync',{seq:1,actions:['level-2','drop'],input:{forward:1,referenceHeading:-Math.PI/2},score:{blue:99}});
  step(200);
  const blueView=await from(guest,'sync',{seq:1,actions:['level-3']});
  const redView=await from(host,'sync',{seq:2});
  assert.equal(blueView.state.robot.level,2);
  assert.equal(blueView.state.robot.held,null);
  assert.ok(blueView.state.robot.x<start.state.remoteRobots.find(r=>r.id===guest.seatId).x-.03);
  assert.equal(redView.state.robot.held,'hatch');
  assert.deepEqual(redView.state.score,blueView.state.score);
  assert.equal(blueView.state.score.blue,0);
  assert.equal(redView.state.elapsed,blueView.state.elapsed);
  assert.deepEqual(redView.state.pieces,blueView.state.pieces);
  assert.equal(redView.state.remoteRobots.find(r=>r.id===guest.seatId).lift,blueView.state.robot.lift);
  await from(guest,'leave');
  step(200);
  const stillPlaying=await from(host,'sync',{seq:3});
  assert.equal(stillPlaying.stage,'match');
  assert.equal(stillPlaying.roster.find(p=>p.id===guest.seatId).connected,false);
});

test('concurrent joins fill exactly six nonoverlapping starts and enforce the per-alliance cap',async()=>{
  const {post,from}=endpoints();
  const host=await post({type:'create'});
  const guests=await Promise.all(Array.from({length:5},()=>post({type:'join',code:host.code})));
  assert.ok(guests.every(guest=>guest.status===200));
  assert.equal(new Set(guests.map(guest=>guest.seatId)).size,5);
  assert.equal((await post({type:'join',code:host.code})).status,409);
  assert.equal((await from(host,'configure',{alliance:'blue',profileId:'swerve'})).status,409);
  const start=await from(host,'start');
  assert.equal(start.roster.filter(p=>p.alliance==='red').length,3);
  assert.equal(start.roster.filter(p=>p.alliance==='blue').length,3);
  const robots=[start.state.robot,...start.state.remoteRobots];
  assert.equal(robots.length,6);
  for(let i=0;i<robots.length;i++)for(let j=i+1;j<robots.length;j++)assert.equal(bumperContact(robots[i],robots[j]),null);
});

test('a host can start alone and change alliances before launch',async()=>{
  const {post,from}=endpoints();
  const host=await post({type:'create'});
  const moved=await from(host,'configure',{alliance:'blue',profileId:'swerve'});
  assert.equal(moved.host,true);
  assert.equal(moved.alliance,'blue');
  const start=await from(host,'start');
  assert.equal(start.state.profileId,'swerve');
  assert.deepEqual(start.state.remoteRobots,[]);
});

test('server-side input expires while the remaining drivers can keep the match going',async()=>{
  const {post,from,step}=endpoints();
  const host=await post({type:'create'});
  const guest=await post({type:'join',code:host.code});
  await from(host,'start');
  step(3300);
  await from(guest,'sync',{seq:1,input:{forward:1,referenceHeading:-Math.PI/2}});
  step(200);
  const moving=(await from(host,'sync',{seq:1})).state.remoteRobots[0];
  assert.ok(moving.vx<-.5);
  for(let index=0;index<12;index++){
    step(110);
    await from(host,'sync',{seq:index+2});
  }
  assert.equal((await from(host,'sync',{seq:16})).state.remoteRobots[0].vx,0);
});

test('retried control commands are acknowledged once even when a response is lost',async()=>{
  const {post,from,step}=endpoints();
  const host=await post({type:'create'});
  await from(host,'start');
  const commands=[{id:1,action:'piece-toggle'}];
  step(3100);
  assert.equal((await from(host,'sync',{seq:1,commands})).actionAck,1);
  step(100);
  const first=await from(host,'sync',{seq:2,commands});
  step(100);
  const later=await from(host,'sync',{seq:3,commands});
  assert.equal(first.state.selectedPiece,'cargo');
  assert.equal(later.state.selectedPiece,'cargo');
  const missed=(await from(host,'sync',{seq:4,commands:[{id:3,action:'level-3'}]}));
  assert.equal(missed.actionAck,1);
  assert.equal((await from(host,'sync',{seq:5,commands:[{id:2,action:'level-2'},{id:3,action:'level-3'}]})).actionAck,3);
});

test('storage contention returns a committed snapshot and leaves unaccepted commands pending',async()=>{
  const store=createMemoryRoomStore();
  const {write}=store;
  let busy=false,attempts=0;
  store.write=(...args)=>{attempts++;return busy?false:write(...args);};
  const {post,from,step}=endpoints(store);
  const host=await post({type:'create'});
  await from(host,'start');
  step(3100);
  busy=true;attempts=0;
  const commands=[{id:1,action:'level-2'}];
  const waiting=await from(host,'sync',{seq:1,commands});
  assert.equal(waiting.status,200);
  assert.equal(waiting.actionAck,0);
  assert.equal(waiting.state.robot.level,1);
  assert.equal(attempts,2);
  busy=false;
  assert.equal((await from(host,'sync',{seq:2,commands})).actionAck,1);
  step(100);
  assert.equal((await from(host,'sync',{seq:3,commands})).state.robot.level,2);
});

test('local steering responds during a snapshot gap, brakes on release and leaves authority untouched',()=>{
  const {drivers:[server]}=createRoomMatch([{id:'1',alliance:'red',profileId:'high-swerve'}]);
  const state={...server,elapsed:23,phase:'teleop',remoteRobots:[]};
  Object.assign(state.robot,{x:-4,z:2,y:0,vx:0,vz:0});
  const view=createMultiplayerView();
  view.receive(state,0);
  for(let now=0;now<200;now+=10)view.sample(now,{forward:1,referenceHeading:Math.PI/2},true);
  const moving=view.sample(200,{},true).robot.x;
  assert.ok(moving>state.robot.x+.13);
  for(let now=210;now<=440;now+=10)view.sample(now,{},true);
  const stopped=view.sample(440,{},true).robot.x;
  assert.ok(stopped>moving);
  assert.equal(view.sample(470,{},true).robot.x,stopped);
  assert.equal(state.robot.x,-4);
  assert.deepEqual(state.score,{red:0,blue:0});
  view.receive({...state,elapsed:23.5,phase:'field-reset'},500,{rtt:200,age:50});
  assert.equal(view.sample(550,{forward:1},true).phase,'field-reset');
  view.reset();
  view.receive(state,1000);
  assert.equal(view.sample(1000,{},false).robot.x,-4);
});

test('remote robots interpolate across irregular updates and local prediction does not drive through them',()=>{
  const {drivers:[server]}=createRoomMatch([{id:'1',alliance:'red',profileId:'high-swerve'}]);
  Object.assign(server.robot,{x:-4,z:2,y:0,heading:Math.PI/2,vx:0,vz:0});
  const other={...server.robot,id:'2',x:-3,z:2};
  const state={...server,elapsed:30,phase:'teleop',remoteRobots:[other]};
  const command={forward:1,referenceHeading:Math.PI/2};
  for(let i=0;i<40;i++)predictRoomDrive(state,command,1/60);
  assert.ok(state.robot.x<other.x-.98);
  assert.equal(other.x,-3);
  const view=createMultiplayerView();
  view.receive(state,0);
  for(let now=0;now<240;now+=10)view.sample(now,{},false);
  view.receive({...state,elapsed:30.24,remoteRobots:[{...other,x:-2.4}]},240,{rtt:210});
  const at=[];
  for(let now=250;now<=340;now+=10)at.push(view.sample(now,{},false).remoteRobots[0].x);
  assert.ok(at.every((x,i)=>x>-3&&x<-2.4&&(!i||x>at[i-1])));
});

test('alliance scores accumulate from a single field and all team HAB climbs',()=>{
  const match=createRoomMatch([
    {id:'1',alliance:'red',profileId:'elevator'},
    {id:'2',alliance:'red',profileId:'high-swerve'},
    {id:'3',alliance:'blue',profileId:'high-swerve'}
  ]);
  const {drivers,field}=match;
  drivers[0].elapsed=20;
  field.pieces.length=0;
  for(const alliance of ['red','blue']){
    const port=field.ports.find(p=>p.alliance===alliance&&p.structure==='ship'&&p.hatch);
    const rest=shipCargoRest(port);
    field.pieces.push(newPiece('cargo',rest.x,rest.z,rest.y));
  }
  for(let i=0;i<5;i++)tickRoomMatch(drivers,{});
  assert.deepEqual(field.score,{red:3,blue:3});
  for(const driver of drivers){
    const red=driver.alliance==='red';
    driver.exitedHab=true;
    Object.assign(driver.robot,{x:red?-6.40:6.40,y:.08,z:driver.playerId==='2'?1.1:-1.1,heading:red?Math.PI/2:-Math.PI/2});
  }
  drivers[0].elapsed=152.99;
  for(let i=0;i<305;i++)tickRoomMatch(drivers,{});
  assert.ok(drivers.every(driver=>driver.phase==='finished'));
  assert.deepEqual(field.score,{red:9,blue:6});
  assert.deepEqual(field.habPoints,{red:6,blue:3});
});

test('opposing robots collide even without a complete roster',()=>{
  const {drivers:[red,blue]}=createRoomMatch([
    {id:'1',alliance:'red',profileId:'swerve'},
    {id:'2',alliance:'blue',profileId:'swerve'}
  ]);
  red.elapsed=20;
  Object.assign(red.robot,{x:-1,z:2,y:0,heading:Math.PI/2});
  Object.assign(blue.robot,{x:1,z:2,y:0,heading:-Math.PI/2});
  for(let i=0;i<90;i++)tickRoomMatch([red,blue],{
    1:{forward:1,referenceHeading:Math.PI/2},2:{forward:1,referenceHeading:-Math.PI/2}
  });
  assert.ok(red.robot.x>-.7);
  assert.ok(blue.robot.x>.4);
  assert.equal(bumperContact(red.robot,blue.robot),null);
});
