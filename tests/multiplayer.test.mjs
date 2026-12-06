import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createMemoryRoomStore,createRoomAPI} from '../multiplayer-room.mjs';
import {CARGO_RADIUS,createRoomMatch,createState,keepRoomBumpersApart,tick,tickRoomMatch,newPiece,predictRoomDrive,portAnchor,profileFor,robotBlocked,targetStatus,wrap} from '../dist/engine.js';
import {handlingDefaults} from '../dist/handling-presets.js';
import {createMultiplayerView} from '../dist/multiplayer-view.js';
import {createMultiplayerQuality} from '../dist/multiplayer-quality.js';
import {shipCargoRest} from '../dist/ship-layout.js';
import {bumperContact} from '../dist/robot-contacts.js';
import {unpackRoomPorts} from '../dist/room-ports.js';
import {shipBays} from '../dist/ship-presets.js';
import {groundPose} from '../dist/hab.js';

function endpoints(store=createMemoryRoomStore(),randomHex=size=>randomBytes(size).toString('hex')){
  let now=0;
  const handle=createRoomAPI(store,{clock:()=>now,randomHex});
  async function post(body){
    const response=await handle(new Request('http://localhost/api/multiplayer',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
    }));
    return {status:response.status,...await response.json()};
  }
  return {post,from:(seat,type,body={})=>post({code:seat.code,token:seat.token,type,...body}),
    list:async()=>await (await handle(new Request('http://localhost/api/multiplayer?rooms=1'))).json(),
    step:ms=>{now+=ms;},read:code=>store.read(code,now)};
}

test('players can return from Server and Direct results to the same room and keep their seats',async()=>{
  for(const transport of ['server','direct']){
    const {post,from,step}=endpoints(),direct=transport==='direct';
    const host=await post({type:'create',server:true,direct});
    const guest=await post({type:'join',code:host.code,server:true,direct});
    if(direct)await from(guest,'signal',{sdp:'v=0\r\nanswer'});
    const started=await from(host,'start',{useServer:!direct,directPeers:[guest.seatId]});
    assert.equal(started.transport,transport);
    assert.equal((await from(guest,'return-room',{round:0})).status,409);
    step(161_500);
    if(!direct)assert.equal((await from(host,'server-sync')).stage,'finished');
    const reopened=await from(guest,'return-room',{round:0});
    assert.equal(reopened.stage,'lobby');
    assert.equal(reopened.round,1);
    assert.equal(reopened.code,host.code);
    assert.equal(reopened.roster.find(p=>p.id===guest.seatId).connected,true);
    assert.equal(reopened.roster.find(p=>p.id===host.seatId).connected,false);
    const returnedHost=await from(host,'return-room',{round:0});
    assert.equal(returnedHost.roster.find(p=>p.id===host.seatId).connected,true);
    assert.equal(returnedHost.roster.find(p=>p.id===guest.seatId).connected,true);
    const restarted=await from(host,'start',{round:1,useServer:true});
    assert.equal(restarted.stage,'match');
    assert.equal(restarted.roster.length,2);
  }
});

test('side bays default to NULL hatches and alliance members can independently edit them',async()=>{
  for(const connection of ['direct','server']){
    const {post,from}=endpoints();
    const direct=connection==='direct';
    const host=await post({type:'create',server:true,direct});
    const blue=await post({type:'join',code:host.code,server:true,direct});
    const red=await post({type:'join',code:host.code,server:true,direct});
    const sideA='red-ship-0.63--0.708',sideB='red-ship-1.42-0.708',front='red-ship-front-0.37';
    for(const alliance of ['red','blue'])for(const bay of shipBays(alliance)){
      assert.equal(host.shipPresets[bay.id],bay.front?'cargo':'hatch');
    }
    assert.equal((await from(blue,'ship-presets',{changes:{[sideA]:'cargo'}})).status,400);
    assert.equal((await from(red,'ship-presets',{changes:{[front]:'hatch'}})).status,400);
    const edits=await Promise.all([
      from(host,'ship-presets',{changes:{[sideA]:'cargo'}}),
      from(red,'ship-presets',{changes:{[sideB]:'cargo'}})
    ]);
    assert.ok(edits.every(edit=>edit.status===200));
    const synced=await from(red,'sync');
    assert.equal(synced.shipPresets[sideA],'cargo');
    assert.equal(synced.shipPresets[sideB],'cargo');
    if(direct)for(const guest of [blue,red])await from(guest,'signal',{sdp:'v=0\r\nanswer'});
    const started=await from(host,'start',{useServer:!direct,directPeers:[blue.seatId,red.seatId]});
    assert.equal(started.transport,connection);
    const ports=direct?createRoomMatch(started.roster,{...started.options,shipPresets:started.shipPresets}).field.ports:started.state.ports;
    for(const alliance of ['red','blue'])for(const bay of shipBays(alliance)){
      const port=ports.find(p=>p.id===bay.id),hasCargo=bay.front||[sideA,sideB].includes(bay.id);
      assert.equal(port.nullHatch,!hasCargo);
      assert.equal(port.cargo,hasCargo);
    }
    assert.equal((await from(red,'ship-presets',{changes:{[sideA]:'hatch'}})).status,409);
  }
});

test('each driver selects their own starting piece for Server and Direct matches',async()=>{
  for(const direct of [false,true]){
    const {post,from}=endpoints();
    const host=await post({type:'create',server:true,direct,options:{preload:'none'}});
    const guest=await post({type:'join',code:host.code,server:true,direct});
    const hatch=await post({type:'join',code:host.code,profileId:'hatch',server:true,direct});
    assert.equal(host.roster[0].preload,'hatch');
    assert.equal(host.options.preload,undefined);
    await from(guest,'ready',{ready:true});
    const configured=await Promise.all([
      from(host,'preload',{preload:'cargo'}),from(guest,'preload',{preload:'none'})
    ]);
    assert.ok(configured.every(reply=>reply.status===200));
    const lobby=await from(host,'room-options',{options:{preload:'hatch',sandstormView:'blind'}});
    assert.deepEqual(lobby.roster.map(p=>p.preload),['cargo','none','hatch']);
    assert.equal(lobby.roster.find(p=>p.id===guest.seatId).ready,false);
    assert.equal((await from(hatch,'preload',{preload:'cargo'})).status,400);
    if(direct)for(const seat of [guest,hatch])await from(seat,'signal',{sdp:'v=0\r\nanswer'});
    const started=await from(host,'start',{useServer:!direct,directPeers:[guest.seatId,hatch.seatId]});
    assert.equal(started.transport,direct?'direct':'server');
    const held=direct?createRoomMatch(started.roster,started.options).drivers.map(p=>p.robot.held):
      [started.state.robot.held,...started.state.remoteRobots.map(p=>p.held)];
    assert.deepEqual(held,['cargo',null,'hatch']);
    const returned=await from(host,'abort',{round:started.round});
    assert.deepEqual(returned.roster.map(p=>p.preload),['cargo','none','hatch']);
  }
});

test('persistent rooms push simulation state, acknowledge input and return both drivers to the lobby on abort',{timeout:4000},async()=>{
  let now=10000;
  const handle=createRoomAPI(createMemoryRoomStore(),{
    push:true,defaultConnection:'server',clock:()=>now,randomHex:size=>randomBytes(size).toString('hex')
  });
  const post=body=>handle(new Request('http://localhost/api/multiplayer',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
  }));
  const from=(seat,type,body)=>post({code:seat.code,token:seat.token,type,...body});
  const host=await (await post({type:'create',server:true,direct:true,options:{name:'Regional room'}})).json();
  const guest=await (await post({type:'join',code:host.code,server:true,direct:true})).json();
  assert.equal(host.options.connection,'server');
  await from(guest,'signal',{sdp:'v=0\r\nanswer'});
  const started=await (await from(host,'start',{directPeers:[guest.seatId]})).json();
  assert.equal(started.transport,'server');
  assert.equal(started.push,true);
  const {round}=started;
  assert.equal((await post({code:host.code,type:'stream',round})).status,401);
  const responses=await Promise.all([host,guest].map(seat=>from(seat,'stream',{round})));
  const readers=responses.map(response=>response.body.getReader());
  const frame=async reader=>JSON.parse(new TextDecoder().decode((await reader.read()).value));
  try{
    const initial=await Promise.all(readers.map(frame));
    assert.deepEqual(initial.map(result=>result.seatId),[host.seatId,guest.seatId]);
    now+=3100;
    const receipt=await from(guest,'server-sync',{
      round,mailboxOnly:true,packet:{seq:1,input:{forward:1},commands:[{id:1,action:'level-2'}]}
    });
    assert.deepEqual(await receipt.json(),{queued:true});
    const pushed=await Promise.all(readers.map(frame));
    assert.ok(pushed[0].revision>initial[0].revision);
    assert.equal(pushed[1].actionAck,1);
    assert.equal(pushed[0].state.elapsed,pushed[1].state.elapsed);
    const elapsed=pushed[0].state.elapsed;
    now+=200;
    const next=await Promise.all(readers.map(frame));
    assert.ok(next[0].state.elapsed>elapsed);
    assert.equal((await from(guest,'abort',{round})).status,403);
    await from(host,'abort',{round});
    const returned=await Promise.all(readers.map(frame));
    assert.ok(returned.every(result=>result.stage==='lobby'&&result.round===round+1));
    assert.ok((await Promise.all(readers.map(reader=>reader.read()))).every(result=>result.done));
  }finally{
    await Promise.all(readers.map(reader=>reader.cancel()));
    await from(host,'abort',{round});
  }
});

test('the directory lists locked rooms without join codes and only public room listings can be joined',async()=>{
  const {post,from,list,step}=endpoints();
  const pub=await post({type:'create',options:{name:' Practice  field ',visibility:'public'}});
  const priv=await post({type:'create',options:{name:'Team warmup',visibility:'private'}});
  await post({type:'create'});
  const {rooms}=await list();
  assert.deepEqual(rooms.map(({name,visibility})=>[name,visibility]),[['Team warmup','private'],['Practice field','public']]);
  const publicRow=rooms.find(room=>room.visibility==='public'),privateRow=rooms.find(room=>room.visibility==='private');
  assert.equal(publicRow.code,undefined);
  assert.equal(privateRow.code,undefined);
  assert.equal(privateRow.token,undefined);
  assert.equal((await post({type:'join-public',id:privateRow.id})).status,404);
  assert.equal((await post({type:'join',code:pub.code})).status,404);
  const guest=await post({type:'join-public',id:publicRow.id});
  assert.equal(guest.code,pub.code);
  assert.equal((await post({type:'join',code:priv.code})).stage,'lobby');
  assert.equal((await from(guest,'room-options',{options:{visibility:'private'}})).status,403);
  await from(pub,'room-options',{options:{visibility:'private'}});
  assert.equal((await post({type:'join-public',id:publicRow.id})).status,404);
  await from(pub,'start');
  assert.deepEqual((await list()).rooms.map(room=>room.id),[privateRow.id]);
  step(9000);
  assert.equal((await list()).rooms.length,0);
});

test('lineup changes, ready flags, room options, and selected HAB lanes carry through to a match',async()=>{
  const {post,from}=endpoints();
  const host=await post({type:'create',server:true,options:{visibility:'private'}});
  const guest=await post({type:'join',code:host.code,server:true});
  assert.equal((await from(guest,'seat',{playerId:host.seatId,alliance:'red',slot:2})).status,403);
  assert.equal((await from(guest,'seat',{playerId:guest.seatId,alliance:'red',slot:0})).status,403);
  assert.equal((await from(guest,'configure',{alliance:'red',profileId:'high-swerve'})).status,403);
  const swapped=await from(host,'seat',{playerId:host.seatId,alliance:'blue',slot:0,facing:'wall'});
  assert.equal(swapped.roster.find(p=>p.id===guest.seatId).alliance,'red');
  const shuffle=await from(host,'shuffle');
  assert.equal(shuffle.roster.filter(p=>p.alliance==='blue').length,1);
  const lineup=await from(host,'seat',{playerId:host.seatId,alliance:'blue',slot:2,facing:'wall'});
  assert.equal(lineup.roster.find(p=>p.id===host.seatId).slot,2);
  await from(host,'room-options',{options:{connection:'server',matchType:'qualification',sandstormView:'blind'}});
  await from(host,'preload',{preload:'cargo'});
  assert.equal((await from(host,'start',{requireReady:true})).status,409);
  assert.equal((await from(guest,'ready',{ready:true})).roster.find(p=>p.id===guest.seatId).ready,true);
  const start=await from(host,'start',{requireReady:true});
  assert.equal(start.transport,'server');
  assert.equal(start.state.robot.z,1.1);
  assert.equal(start.state.robot.heading,Math.PI/2);
  assert.equal(start.state.robot.held,'cargo');
  assert.equal(start.state.matchType,'playoff');
  assert.equal(start.state.sandstormView,'blind');
});

test('eligible drivers can claim a free HAB L2 start on their own side without using an L1 position',async()=>{
  const {post,from}=endpoints();
  const host=await post({type:'create',server:true});
  const guest=await post({type:'join',code:host.code,profileId:'elevator',server:true});
  const red=await post({type:'join',code:host.code,profileId:'hatch',server:true});
  const blue=await post({type:'join',code:host.code,profileId:'swerve',server:true});
  const move=(seat,alliance,slot,startingLevel=2)=>from(seat,'seat',{playerId:seat.seatId,alliance,slot,startingLevel});
  assert.equal((await move(guest,'red',0)).status,403);
  assert.equal((await move(guest,'blue',1)).status,400);
  assert.equal((await move(red,'red',2)).status,400);
  assert.equal((await move(guest,'blue',0)).roster.find(p=>p.id===guest.seatId).startingLevel,2);
  assert.equal((await move(blue,'blue',0)).status,409);
  await move(blue,'blue',0,1);
  const changed=await from(guest,'configure',{profileId:'hatch'});
  assert.equal(changed.roster.find(p=>p.id===guest.seatId).startingLevel,1);
  await from(guest,'configure',{profileId:'elevator'});
  const lobby=await move(guest,'blue',0);
  const direct=createRoomMatch(lobby.roster,lobby.options);
  assert.equal(direct.drivers.find(p=>p.playerId===guest.seatId).robot.y,.23);
  await from(host,'start',{useServer:true});
  const onField=await from(guest,'server-sync');
  assert.equal(onField.state.startingLevel,2);
  assert.equal(onField.state.l2StartDescent,true);
  assert.equal(onField.state.robot.x,7.53);
  assert.equal(onField.state.robot.y,.23);
  const lower=onField.state.remoteRobots.find(p=>p.id===blue.seatId);
  assert.equal(lower.y,.08);
  assert.equal(bumperContact(lower,onField.state.robot),null);
});

function putAtBay(driver,field,structure,level,distance=.91){
  const port=field.ports.find(p=>p.structure===structure&&p.alliance===driver.alliance&&p.level===level&&!p.hatch);
  const a=portAnchor(port);
  Object.assign(driver.robot,{x:a.x+a.nx*distance,z:a.z+a.nz*distance,y:0,heading:Math.atan2(-a.nx,-a.nz)+.28,lift:a.y,level,held:'hatch'});
  driver.phase='teleop';driver.elapsed=30;driver.transitionDone=true;driver.shotSeed=1;
  return port.id;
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

test('only the assigned seat sees a direct offer and a direct match bypasses HTTP simulation',async()=>{
  const {post,from,step}=endpoints();
  const host=await post({type:'create',direct:true});
  const blue=await post({type:'join',code:host.code,direct:true});
  const red=await post({type:'join',code:host.code,direct:true});
  assert.equal((await from(host,'signal',{peerId:blue.seatId,sdp:'v=0 offer for Blue'})).status,200);
  assert.equal((await from(red,'sync')).offer,undefined);
  assert.equal((await from(blue,'sync')).offer,'v=0 offer for Blue');
  await from(blue,'signal',{sdp:'v=0 blue answer'});
  await from(host,'signal',{peerId:red.seatId,sdp:'v=0 offer for Red'});
  await from(red,'signal',{sdp:'v=0 red answer'});
  const lobby=await from(host,'sync');
  assert.equal(lobby.answers.length,2);
  const started=await from(host,'start',{directPeers:[blue.seatId,red.seatId]});
  assert.equal(started.transport,'direct');
  assert.equal(started.state,undefined);
  step(4000);
  const direct=await from(blue,'sync',{seq:1,commands:[{id:1,action:'score'}]});
  assert.equal(direct.transport,'direct');
  assert.equal(direct.actionAck,0);
  await from(host,'leave');
  assert.equal((await from(blue,'sync')).stage,'abandoned');
});

test('mixed capability rooms still run on the hosted server',async()=>{
  const {post,from}=endpoints();
  const host=await post({type:'create',direct:true});
  const legacy=await post({type:'join',code:host.code});
  const started=await from(host,'start',{directPeers:[legacy.seatId]});
  assert.equal(started.transport,undefined);
  assert.equal(started.state.remoteRobots.length,1);
});

test('server mailboxes authenticate input, preserve newest steering, and let another seat take over the room clock',async()=>{
  const {post,from,step,read}=endpoints();
  const host=await post({type:'create',server:true,direct:true});
  const guest=await post({type:'join',code:host.code,server:true,direct:true});
  const start=await from(host,'start',{useServer:true});
  assert.equal(start.transport,'server');
  step(3100);
  const first=await from(host,'server-sync');
  const token=host.token;
  assert.equal((await from(guest,'server-sync',{token:'invalid',packet:{seq:100,input:{turn:1}}})).status,401);
  step(40);
  await from(guest,'server-sync',{packet:{seq:4,input:{},commands:[{id:1,action:'level-2'}]}});
  await from(guest,'server-sync',{packet:{seq:3,input:{forward:1,referenceHeading:-Math.PI/2}}});
  const stored=await read(host.code);
  assert.equal(stored.revision,first.revision);
  assert.equal(stored.room.clockSeat,host.seatId);
  assert.equal(stored.inbox.get(guest.seatId).packet.seq,4);
  step(60);
  const current=await from(host,'server-sync',{token});
  assert.equal(current.state.remoteRobots[0].level,2);
  assert.equal(current.state.remoteRobots[0].vx,0);
  const same=await from(guest,'server-sync',{knownRevision:current.revision});
  assert.equal(same.unchanged,true);
  assert.equal(same.state,undefined);
  assert.equal(same.actionAck,1);
  await from(host,'leave');
  step(180);
  const takeover=await from(guest,'server-sync',{packet:{seq:5,input:{turn:1}}});
  assert.equal(takeover.status,200);
  assert.equal(takeover.roster.find(p=>p.id===host.seatId).connected,false);
  assert.ok(takeover.state.elapsed>current.state.elapsed);
  assert.equal((await read(host.code)).room.clockSeat,guest.seatId);
});

test('compact server snapshots reproduce every scoring port and use substantially less bandwidth',async()=>{
  const {post,from,step}=endpoints();
  const host=await post({type:'create',server:true});
  const guest=await post({type:'join',code:host.code,server:true});
  await from(host,'start',{useServer:true});
  step(3100);
  await from(host,'server-sync');
  const full=await from(guest,'server-sync');
  const packed=await from(guest,'server-sync',{compactPorts:true});
  assert.equal(packed.revision,full.revision);
  assert.equal(packed.state.ports,undefined);
  assert.deepEqual(unpackRoomPorts(packed.state),full.state);
  assert.ok(JSON.stringify(packed).length<JSON.stringify(full).length*.70);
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

test('only the host can abort, all seats return to the same lobby, and delayed inputs cannot affect a rematch',async()=>{
  for(const transport of ['server','direct']){
    const {post,from,step,read}=endpoints();
    const host=await post({type:'create',server:true,direct:transport==='direct',profileId:'mid-swerve'});
    const guest=await post({type:'join',code:host.code,server:true,direct:transport==='direct'});
    if(transport==='direct')await from(guest,'signal',{sdp:'v=0\r\nanswer'});
    const startOptions={useServer:transport==='server',directPeers:[guest.seatId]};
    assert.equal((await from(host,'start',startOptions)).transport,transport);
    step(3200);
    assert.equal((await from(guest,'abort',{round:0})).status,403);
    if(transport==='server'){
      await from(guest,'server-sync',{round:0,packet:{seq:50,input:{turn:1},commands:[{id:1,action:'level-2'}]}});
      await from(host,'server-sync',{round:0});
    }
    const lobby=await from(host,'abort',{round:0,directPeers:[guest.seatId]});
    assert.equal(lobby.stage,'lobby');
    assert.equal(lobby.code,host.code);
    assert.equal(lobby.round,1);
    assert.equal(lobby.state,undefined);
    assert.deepEqual(lobby.roster.map(p=>[p.id,p.alliance,p.profileId]),[
      [host.seatId,'red','mid-swerve'],[guest.seatId,'blue','high-swerve']
    ]);
    const guestLobby=await from(guest,transport==='server'?'server-sync':'sync',{round:0});
    assert.equal(guestLobby.stage,'lobby');
    if(transport==='direct')await from(guest,'signal',{round:1,sdp:'v=0\r\nnew answer'});
    const rematch=await from(host,'start',{...startOptions,round:1});
    assert.equal(rematch.transport,transport);
    assert.equal(rematch.countdown,3);
    assert.equal((await from(host,'abort',{round:0})).stage,'match');
    if(transport==='server'){
      step(3200);
      await from(guest,'server-sync',{round:0,packet:{seq:90,input:{turn:1},commands:[{id:1,action:'level-3'}]}});
      const fresh=await from(host,'server-sync',{round:1});
      assert.equal(fresh.state.remoteRobots[0].level,1);
      const packet={seq:1,input:{},commands:[{id:1,action:'level-2'}]};
      await from(guest,'server-sync',{round:1,packet});
      step(75);
      assert.equal((await from(host,'server-sync',{round:1})).state.remoteRobots[0].level,2);
      assert.equal((await read(host.code)).inbox.get(guest.seatId).packet.round,1);
    }
  }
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

test('the room catches up through a long poll gap without dropping time or expiring earlier valid steering',async()=>{
  const {post,from,step}=endpoints();
  const host=await post({type:'create'});
  await from(host,'start');
  step(3100);
  const start=await from(host,'sync',{seq:1,input:{forward:1,referenceHeading:Math.PI/2}});
  step(650);
  const after=await from(host,'sync',{seq:2,input:{forward:1,referenceHeading:Math.PI/2}});
  assert.ok(Math.abs(after.state.elapsed-start.state.elapsed-.65)<.018);
  assert.ok(after.state.robot.x-start.state.robot.x>1);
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

test('a score request starts the authoritative approach in the same reply and scores on a shared rocket and ship',async()=>{
  for(const [structure,level,alliance] of [['rocket',3,'blue'],['ship',1,'red']]){
    const store=createMemoryRoomStore();
    const {post,from,read,step}=endpoints(store);
    const host=await post({type:'create'}),guest=await post({type:'join',code:host.code});
    await from(host,'start');
    const scorer=alliance==='blue'?guest:host, observer=scorer===host?guest:host;
    step(33000);
    const {room,revision}=await read(host.code);
    const portId=putAtBay(room.match.drivers.find(d=>d.playerId===scorer.seatId),room.match.field,structure,level);
    Object.assign(room.match.drivers[0],{phase:'teleop',elapsed:30,transitionDone:true});
    room.simulatedAt=33000;
    await store.write(room,revision,900000);

    const input={forward:1,referenceHeading:Math.PI/2};
    const commands=[{id:1,action:'score'}];
    const first=await from(scorer,'sync',{seq:2,input,commands});
    assert.equal(first.actionAck,1);
    assert.equal(first.state.assist.portId,portId);
    assert.equal(first.state.assist.time,0);
    for(let i=0;i<28;i++){
      step(100);
      await from(scorer,'sync',{seq:i+3,input,commands});
    }
    const result=await from(observer,'sync',{seq:1,commands:[]});
    assert.equal(result.state.ports.find(p=>p.id===portId).hatch,true);
    assert.equal(result.state.score[alliance],2);
  }
});

test('delayed steering packets cannot undo a release and delayed actions still execute',async()=>{
  const {post,from,step,read}=endpoints();
  const host=await post({type:'create'});
  await from(host,'start');
  step(3200);
  await from(host,'sync',{seq:2,input:{},commands:[],driveEdge:true});
  const delayed=await from(host,'sync',{seq:1,input:{forward:1},driveEdge:true,commands:[{id:1,action:'level-2'}]});
  assert.equal(delayed.actionAck,1);
  assert.equal(delayed.state.robot.level,2);
  assert.equal((await read(host.code)).room.players[0].input.forward,0);
});

test('the local preview starts aligning before the reply and never attaches or scores a hatch',()=>{
  const {drivers:[driver],field}=createRoomMatch([{id:'1',alliance:'blue',profileId:'high-swerve'}]);
  const portId=putAtBay(driver,field,'rocket',3);
  const state={...driver,remoteRobots:[]};
  const view=createMultiplayerView();
  assert.equal(targetStatus(state).ready,true);
  view.receive(state,0);
  view.beginScore(1,0);
  let frame;
  for(let now=0;now<500;now+=16)frame=view.sample(now,{},true);
  assert.equal(frame.assist.portId,portId);
  assert.ok(Math.abs(frame.robot.heading-state.robot.heading)>.05);
  assert.equal(frame.robot.held,'hatch');
  assert.equal(frame.ports.find(p=>p.id===portId).hatch,false);
  assert.equal(frame.score.blue,0);
  view.receive({...state,elapsed:30.5},500,{actionAck:1});
  assert.equal(view.scorePending(),false);
  assert.equal(view.sample(516,{},true).assist,null);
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

test('120 Hz frames get distinct smoothly spaced local poses between 60 Hz physics steps',()=>{
  const {drivers:[driver]}=createRoomMatch([{id:'1',alliance:'red',profileId:'high-swerve'}]);
  const state={...driver,elapsed:23,phase:'teleop',remoteRobots:[]};
  Object.assign(state.robot,{x:-5,z:2,y:0,vx:2.368,vz:0});
  const view=createMultiplayerView(), command={forward:1,referenceHeading:Math.PI/2};
  view.receive(state,0);
  const xs=Array.from({length:28},(_,i)=>view.sample(i*1000/120,command,true).robot.x);
  for(let i=4;i<xs.length;i++)assert.ok(Math.abs(xs[i]-xs[i-1]-2.368/120)<1e-6);
});

test('direct host and guest preserve 120 Hz singleplayer pose spacing across incoming snapshots',()=>{
  for(const host of [true,false]){
    const {drivers:[driver]}=createRoomMatch([{id:'1',alliance:'red',profileId:'high-swerve'}]);
    const view=createMultiplayerView(),command={forward:1,referenceHeading:Math.PI/2};
    const speed=2.368,frame=1000/120,tick=1000/60,latency=host?0:18;
    let previous,nextAt=0,sentTick=-1;
    for(let index=0;index<126;index++){
      const now=index*frame,serverTick=Math.max(0,Math.floor((now-latency+1e-5)/tick));
      if(now>=nextAt&&serverTick>sentTick){
        sentTick=serverTick;
        const ms=serverTick*tick,robot={...driver.robot,x:-6+speed*ms/1000,z:2.4,y:0,heading:Math.PI/2,vx:speed};
        view.receive({...driver,robot,phase:'teleop',elapsed:22+ms/1000,remoteRobots:[]},now,
          {fast:true,host,rtt:2*latency,age:Math.max(0,now-latency-ms)});
        nextAt+=host?tick:36+(index%4)*2;
      }
      const x=view.sample(now,command,true).robot.x;
      if(index>18)assert.ok(Math.abs(x-previous-speed*frame/1000)<.001);
      previous=x;
    }
  }
});

test('late server corrections converge without teleporting or reversing a moving robot',()=>{
  const {drivers:[driver]}=createRoomMatch([{id:'1',alliance:'red',profileId:'high-swerve'}]);
  const speed=2.368,frameMs=1000/120,lateFrame=52;
  const state=(x,elapsed)=>({...driver,elapsed,phase:'teleop',pieces:[],remoteRobots:[],
    robot:{...driver.robot,x,z:2.4,y:0,heading:Math.PI/2,vx:speed}});
  const view=createMultiplayerView(),input={forward:1,referenceHeading:Math.PI/2};
  view.receive(state(-6,23),0,{server:true});
  let previous=-6;
  for(let i=1;i<=232;i++){
    const now=i*frameMs;
    if(i>=lateFrame&&(i-lateFrame)%15===0){
      const elapsed=(i-lateFrame)*frameMs/1000;
      view.receive(state(-6.56+speed*elapsed,23.17+elapsed),now,{server:true,rtt:320,age:125});
    }
    const robot=view.sample(now,input,true).robot;
    if(i>5&&i<125){
      assert.ok(robot.x>previous,'late data cannot make the robot move backwards against held steering');
      assert.ok(robot.x-previous<.032,'each visible step stays close to normal drive speed');
    }
    previous=robot.x;
  }
  const error=previous-(-6.56+speed*((232-lateFrame)*frameMs+285-frameMs*2)/1000);
  assert.ok(Math.abs(error)<.1,'the displayed position converges to the server timing');
});

test('nearby rendered bumpers share a contact solution even across delayed snapshots',()=>{
  const {drivers:[driver,other]}=createRoomMatch([
    {id:'1',alliance:'red',profileId:'high-swerve'},{id:'2',alliance:'blue',profileId:'high-swerve'}
  ]);
  const view=createMultiplayerView(),command={forward:1,turn:.22,referenceHeading:Math.PI/2};
  const state=(x,elapsed)=>({...driver,phase:'teleop',elapsed,
    robot:{...driver.robot,x,y:0,z:2,heading:0,vx:2.368},
    remoteRobots:[{...other.robot,id:'2',alliance:'blue',x:x+.90,y:0,z:2,heading:0}]});
  const initial=state(3.7,23),originalPeerX=initial.remoteRobots[0].x;
  view.receive(initial,0,{fast:true});
  for(let frame=0;frame<70;frame++){
    const now=frame*1000/120;
    if(frame===6)view.receive(state(3.83,23.05),now,{fast:true,rtt:24});
    if(frame===31)view.receive(state(4.12,23.20),now,{fast:true,rtt:70});
    const rendered=view.sample(now,command,true);
    assert.equal(bumperContact(rendered.robot,rendered.remoteRobots[0]),null);
  }
  assert.equal(initial.remoteRobots[0].x,originalPeerX);
});

test('cargo moves with the locally predicted bumper between snapshots without mutating the real ball',()=>{
  const {drivers:[driver]}=createRoomMatch([{id:'1',alliance:'red',profileId:'high-swerve'}]);
  const state={...driver,elapsed:23,phase:'teleop',remoteRobots:[]};
  Object.assign(state.robot,{x:-4,z:2,y:0,heading:Math.PI/2,vx:2.368,vz:0,held:null});
  state.pieces=[newPiece('cargo',-3.345,2)];
  const view=createMultiplayerView(),input={forward:1,referenceHeading:Math.PI/2};
  view.receive(state,0,{fast:true});
  let drawn;
  for(let index=0;index<18;index++)drawn=view.sample(index*1000/120,input,true);
  assert.ok(drawn.pieces[0].x>state.pieces[0].x+.12);
  assert.ok(drawn.pieces[0].x-drawn.robot.x>.645);
  assert.equal(state.pieces[0].x,-3.345);
  assert.equal(state.pieces[0].vx,0);
});

test('a corrected cargo snapshot blends back into place without jumping through a visible bumper',()=>{
  const {drivers:[driver]}=createRoomMatch([{id:'1',alliance:'red',profileId:'high-swerve'}]);
  const state={...driver,elapsed:23,phase:'teleop',remoteRobots:[]};
  Object.assign(state.robot,{x:-4,z:2,y:0,heading:Math.PI/2,held:null,vx:0,vz:0});
  state.pieces=[newPiece('cargo',-3.05,2)];
  const view=createMultiplayerView();
  view.receive(state,0,{fast:true});
  for(let frame=0;frame<=5;frame++)view.sample(frame*8.333,{},true);
  const corrected={...state,elapsed:23.05,pieces:[newPiece('cargo',-3.34,2)]};
  view.receive(corrected,42,{fast:true});
  let previous=-3.05;
  for(let index=6;index<27;index++){
    const current=view.sample(index*8.333,{},true);
    const cargo=current.pieces[0];
    assert.ok(Math.abs(cargo.x-previous)<.065,JSON.stringify({index,previous,cargo,robot:current.robot}));
    assert.ok(cargo.x-current.robot.x>.643);
    previous=cargo.x;
  }
  assert.ok(previous<-3.25);
  assert.equal(corrected.pieces[0].x,-3.34);
});

test('automatic multiplayer rendering limits Retina pixel cost and scales down during sustained slowness',()=>{
  const quality=createMultiplayerQuality();
  const display={width:1470,height:956,deviceScale:2,hertz:120};
  const initial=quality.sample({...display,dt:1/120});
  assert.ok(initial<.9);
  for(let index=0;index<12;index++)quality.sample({...display,dt:1/60});
  assert.ok(quality.sample({...display,dt:1/120})<initial*.9);
  quality.reset();
  assert.equal(quality.sample({...display,dt:1/120}),initial);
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

test('swerve can turn and slide along either guardrail while holding cargo',()=>{
  for(const side of [-1,1]){
    assert.equal(robotBlocked(4.8,side*3.56,0),false);
    assert.equal(robotBlocked(4.8,side*3.59,0),true,'the bumper hits the inside of the metal base');
    const render={x:4.8,z:side*3.59,heading:Math.PI/4};
    keepRoomBumpersApart({},render,[]);
    assert.equal(robotBlocked(render.x,render.z,render.heading),false);
  }
  for(const mode of ['sandbox','room','prediction'])for(const side of [-1,1])for(const turn of [-1,1]){
    const {drivers:[server,peer]}=createRoomMatch([
      {id:'1',alliance:'red',profileId:'high-swerve'},{id:'2',alliance:'blue',profileId:'swerve'}
    ]);
    const s=mode==='sandbox'?createState('high-swerve'):server;
    s.pieces.length=0;s.elapsed=20;s.phase=mode==='sandbox'?'sandbox':'teleop';s.transitionDone=true;
    s.remoteRobots=[peer.robot];s.predictPeers=true;
    const r=s.robot;
    Object.assign(r,{x:4.6,z:side*3.48,y:0,heading:0,held:'cargo',lift:.48});
    const input={strafe:-side,turn,forward:.2,referenceHeading:Math.PI/2};
    let rotation=0;
    for(let i=0;i<140;i++){
      const before=r.heading;
      if(mode==='room')tickRoomMatch([server,peer],{1:input});
      else if(mode==='prediction')predictRoomDrive(s,input,1/60);
      else tick(s,input);
      rotation+=turn*wrap(r.heading-before);
      assert.equal(robotBlocked(r.x,r.z,r.heading),false);
      assert.ok(Math.abs(r.z+Math.cos(r.heading)*.44)+CARGO_RADIUS<=4.106000001);
      assert.ok(Math.abs(r.z)>3.42,'wall clearance should only move the robot a few centimeters');
    }
    assert.ok(rotation>2*Math.PI,`${mode} rotation should continue while pressing against the rail`);
    assert.ok(r.x>5.3,'the robot can translate along the rail while turning');
  }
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

test('equal-mass multiplayer corner hits retain visible yaw and straight impacts push a little farther',()=>{
  function hit(spin,sign){
    const {drivers:[a,b],field}=createRoomMatch([
      {id:'1',alliance:'red',profileId:'high-swerve'},{id:'2',alliance:'blue',profileId:'high-swerve'}
    ]);
    field.pieces.length=0;
    a.elapsed=20;a.transitionDone=true;
    const heading=spin?0:Math.PI/2;
    Object.assign(a.robot,{x:3.7,z:1.95,y:0,heading,held:null,vx:spin?0:2.368});
    Object.assign(b.robot,{x:3.7+(spin?.92:1.025),z:1.95+(spin?sign*.02:0),y:0,heading,held:null});
    const start=b.robot.x;
    let peak=0;
    for(let frame=0;frame<75;frame++){
      tickRoomMatch([a,b],{1:spin?{turn:sign}:frame<2?{forward:1,referenceHeading:Math.PI/2}:{}});
      peak=Math.max(peak,Math.abs(b.robot.impactOmega));
      assert.equal(bumperContact(a.robot,b.robot),null);
    }
    return {yaw:b.robot.heading-heading,peak,displacement:b.robot.x-start};
  }
  const right=hit(true,1),left=hit(true,-1),straight=hit(false,1);
  assert.ok(right.yaw>.14&&left.yaw<-.14&&right.peak>1.35);
  assert.ok(Math.abs(right.yaw+left.yaw)<1e-5);
  assert.ok(straight.displacement>.066&&straight.displacement<.079);
  assert.ok(Math.abs(straight.yaw)<1e-8);
});

test('bumper contact carries a pushed robot down the side of either HAB ramp',()=>{
  for(const alliance of ['red','blue']){
    const side=alliance==='red'?-1:1;
    const {drivers}=createRoomMatch([
      {id:'push',alliance:alliance==='red'?'blue':'red',profileId:'high-swerve'},
      {id:'passive',alliance,profileId:'high-swerve'}
    ]);
    const [pusher,passive]=drivers;
    for(const driver of drivers)Object.assign(driver,{elapsed:48,matchTime:45,phase:'teleop',transitionDone:true});
    Object.assign(pusher.robot,{x:side*6.8,z:.105,heading:0,y:0,held:null});
    Object.assign(passive.robot,{x:side*6.8,z:1.12,heading:0,y:0,held:null});
    for(let i=0;i<30;i++)for(const {robot} of drivers)groundPose(robot,1/60);
    for(let i=0;i<180;i++)tickRoomMatch(drivers,{push:{forward:1,referenceHeading:0}});
    assert.ok(passive.robot.z>1.65,'the passive robot moves past the side lip');
    assert.ok(passive.robot.y<.23,'the bumper push cannot lift the robot onto a high deck');
    assert.equal(bumperContact(pusher.robot,passive.robot),null);
    assert.deepEqual(pusher.rules.pins,[]);
  }
});

test('off-center pushes pivot an idle robot against either HAB riser without lifting it onto the next level',()=>{
  for(const side of [-1,1])for(const offset of [0,-.36,.36]){
    const defender=side===1?'blue':'red',attacker=side===1?'red':'blue';
    const {drivers:[a,b],field}=createRoomMatch([
      {id:'1',alliance:attacker,profileId:'high-swerve'},{id:'2',alliance:defender,profileId:'high-swerve'}
    ]);
    field.pieces.length=0;
    a.elapsed=20;a.transitionDone=true;
    Object.assign(a.robot,{x:side*5.16,z:-1.10+offset,y:0,heading:side*Math.PI/2,held:null});
    const initialHeading=-side*Math.PI/2;
    Object.assign(b.robot,{x:side*6.46,z:-1.10,y:.08,heading:initialHeading});
    for(let i=0;i<72;i++){
      tickRoomMatch([a,b],{1:{forward:1,referenceHeading:side*Math.PI/2}});
      assert.ok(b.robot.y<.105,'the bumper push cannot lift the defender onto the riser');
      assert.ok(Math.abs(b.robot.x)<6.505,'the bumper cannot move through the riser');
      assert.equal(bumperContact(a.robot,b.robot),null);
    }
    const turn=b.robot.heading-initialHeading;
    if(offset){
      assert.ok(turn*side*Math.sign(offset)>.45,'off-center hits pivot in the direction of the impact torque');
      assert.ok(Math.abs(b.robot.x)<6.40,'the robot shifts toward the field as the corner pivots');
    }else assert.ok(Math.abs(turn)<1e-8,'a centered push creates no yaw');
  }
});

test('Direct Connection waits for every driver while Automatic can fall back to Server',async()=>{
  const {post,from}=endpoints();
  const host=await post({type:'create',server:true,direct:true,options:{connection:'direct'}});
  const guest=await post({type:'join',code:host.code,server:true,direct:true});
  assert.equal(host.options.connection,'direct');
  assert.equal(host.options.matchType,'playoff');
  assert.equal((await from(host,'start',{directPeers:[]})).status,409);
  assert.equal((await from(host,'sync')).stage,'lobby');
  await from(guest,'signal',{sdp:'v=0\r\nanswer'});
  assert.equal((await from(host,'start',{useServer:true,directPeers:[guest.seatId]})).status,409);
  assert.equal((await from(host,'start',{directPeers:[guest.seatId]})).transport,'direct');

  for(const connection of ['auto','server']){
    const host=await post({type:'create',server:true,direct:true,options:{connection}});
    const guest=await post({type:'join',code:host.code,server:true,direct:true});
    if(connection==='server')await from(guest,'signal',{sdp:'v=0\r\nanswer'});
    const started=await from(host,'start',{directPeers:connection==='server'?[guest.seatId]:[]});
    assert.equal(started.transport,'server');
  }
});

test('a retried direct offer ignores an answer to the previous handshake',async()=>{
  const {post,from}=endpoints();
  const host=await post({type:'create',direct:true,options:{connection:'direct'}});
  const guest=await post({type:'join',code:host.code,direct:true});
  const offer=(key)=>from(host,'signal',{peerId:guest.seatId,sdp:'v=0\r\na=ice-ufrag:'+key+'\r\n'});
  const answer=(key)=>from(guest,'signal',{forOffer:key,sdp:'v=0\r\nanswer'});
  assert.equal((await offer('first')).status,200);
  assert.equal((await answer('first')).status,200);
  assert.equal((await offer('second')).status,200);
  assert.equal((await answer('first')).status,409);
  assert.deepEqual((await from(host,'sync')).answers,[]);
  assert.equal((await answer('second')).status,200);
  assert.equal((await from(host,'sync')).answers[0].forOffer,'second');
});

test('late direct candidates keep the answer for the current handshake',async()=>{
  const {post,from}=endpoints();
  const host=await post({type:'create',direct:true,options:{connection:'direct'}});
  const guest=await post({type:'join',code:host.code,direct:true});
  const offer='v=0\r\na=ice-ufrag:current\r\n';
  assert.equal((await from(host,'signal',{peerId:guest.seatId,sdp:offer})).status,200);
  assert.equal((await from(guest,'signal',{forOffer:'current',sdp:'v=0\r\nanswer'})).status,200);
  const late=offer+'a=candidate:1 1 udp 1 192.0.2.1 5000 typ host\r\n';
  assert.equal((await from(host,'signal',{peerId:guest.seatId,sdp:late})).status,200);
  assert.equal((await from(guest,'sync')).offer,late);
  assert.equal((await from(host,'sync')).answers[0].forOffer,'current');
});

test('room directory counts connected drivers and removes a lobby when its host leaves',async()=>{
  const {post,from,list,step}=endpoints();
  const host=await post({type:'create',options:{visibility:'public'}});
  const guest=await post({type:'join-public',id:host.publicId});
  const count=async()=>Object.values((await list()).rooms[0].counts).reduce((a,b)=>a+b,0);
  assert.equal(await count(),2);
  await from(guest,'leave');
  assert.equal(await count(),1);
  await post({type:'join-public',id:host.publicId});
  assert.equal(await count(),2);
  step(9000);
  await from(host,'sync');
  assert.equal(await count(),1);
  await from(host,'leave');
  assert.deepEqual((await list()).rooms,[]);
});

test('alliance practice uses independent fields and returns to the lobby with the same roster',async()=>{
  const {post,from,step}=endpoints();
  const host=await post({type:'create',direct:true,server:true,options:{connection:'direct'}});
  const blue=await post({type:'join',code:host.code,direct:true,server:true});
  const red=await post({type:'join',code:host.code,direct:true,server:true});
  const warmup=await from(host,'practice');
  assert.equal(warmup.practice,true);
  assert.equal(warmup.state.mode,'sandbox');
  assert.equal(warmup.transport,'server');
  assert.deepEqual(warmup.state.remoteRobots.map(r=>r.id),[red.seatId]);
  const blueView=await from(blue,'server-sync',{round:warmup.round});
  assert.equal(blueView.state.mode,'sandbox');
  assert.deepEqual(blueView.state.remoteRobots,[]);
  step(200);
  const stepped=await from(host,'server-sync',{round:warmup.round,packet:{seq:1,input:{forward:1},commands:[]}});
  assert.ok(stepped.state.elapsed>0);
  assert.equal(stepped.state.phase,'sandbox');
  const next=await from(host,'abort',{round:warmup.round});
  assert.equal(next.stage,'lobby');
  assert.equal(next.roster.length,3);
  assert.equal(next.options.connection,'direct');
  assert.equal(next.options.matchType,'playoff');
});

test('randomized handling is used by the authoritative match and transfers through a direct roster',async()=>{
  const {post,from}=endpoints(undefined,size=>size===3?'000000':randomBytes(size).toString('hex'));
  const host=await post({type:'create',direct:true,server:true});
  const guest=await post({type:'join',code:host.code,direct:true,server:true});
  assert.equal((await from(guest,'randomize')).status,403);
  await from(host,'randomize',{advancedHandling:true});
  const standard=await from(host,'randomize');
  for(const driver of standard.roster)assert.deepEqual(driver.handling,handlingDefaults(profileFor(driver)));
  const randomized=await from(host,'randomize',{advancedHandling:true});
  assert.equal(new Set(randomized.roster.map(p=>p.alliance)).size,2);
  const setup=randomized.roster.find(p=>p.id===host.seatId);
  assert.notDeepEqual(setup.handling,handlingDefaults(profileFor(setup)));
  const autoPlan=[{duration:1,drive:'forward',action:'level-2'}];
  const changed=await from(host,'auto-plan',{steps:autoPlan});
  assert.deepEqual(changed.roster.find(p=>p.id===host.seatId).autoPlan,autoPlan);
  assert.equal((await from(guest,'sync')).roster.find(p=>p.id===host.seatId).autoPlan,undefined);
  await from(guest,'signal',{sdp:'v=0\\r\\nanswer'});
  const direct=await from(host,'start',{directPeers:[guest.seatId]});
  assert.equal(direct.transport,'direct');
  const driver=createRoomMatch(direct.roster,direct.options).drivers.find(p=>p.playerId===host.seatId);
  assert.deepEqual(driver.autoPlan,autoPlan);
  assert.equal(driver.massKg,setup.handling.massKg);
  assert.equal(driver.speedScale,setup.handling.speedScale);
});

test('driver-facing preset labels preserve the physical bay IDs',()=>{
  assert.equal(shipBays('red').find(bay=>bay.label==='Left near').id,'red-ship-2.21--0.708');
  assert.equal(shipBays('blue').find(bay=>bay.label==='Left near').id,'blue-ship-2.21-0.708');
});

test('autonomous executes timed drive and elevator actions on the shared field',()=>{
  const plan=[{drive:'forward',duration:.7,action:'level-2'},{drive:'wait',duration:1}];
  const {drivers}=createRoomMatch([{id:'1',alliance:'red',profileId:'elevator',autoPlan:plan}],{matchType:'playoff'});
  const [driver]=drivers;
  const start=driver.robot.x;
  for(let i=0;i<40;i++)tickRoomMatch(drivers,{'1':{forward:-1}});
  assert.ok(driver.robot.x>start+.1);
  assert.equal(driver.robot.level,2);
  for(let i=0;i<60;i++)tickRoomMatch(drivers,{'1':{forward:-1}});
  assert.ok(Math.abs(driver.robot.vx)<.05);
});
