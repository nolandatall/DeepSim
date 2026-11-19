import {applyDuelAction,createRoomMatch,linkMatch,PROFILES,serializeRoomMatch,tickRoomMatch} from './dist/engine.js';

const STEP_MS=1000/60;
const SNAPSHOT_INTERVAL=90;
const LEASE_MS=850;
const CONNECTED_MS=8500;
const ROOM_TTL=15*60_000;
const TEAMS=['red','blue'];
const ACTIONS=new Set(['intake','score','drop','climb','climb-mode','level-1','level-2','level-3','piece-hatch','piece-cargo','piece-toggle']);
const allowedProfiles=new Set(PROFILES.filter(profile=>!profile.buddyCapacity).map(profile=>profile.id));
const finite=(value,min,max)=>Number.isFinite(value)?Math.min(max,Math.max(min,value)):0;
const online=(member,now)=>now-member.seen<CONNECTED_MS;
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const error=(message,status)=>json({error:message},status);

function member(id,alliance,profileId,now,randomHex){
  return {id,alliance,profileId:allowedProfiles.has(profileId)?profileId:'high-swerve',
    token:randomHex(24),seen:now,seq:0,actionAck:0,input:{},actions:[]};
}
function pruneLobby(room,now){
  room.players=room.players.filter(p=>p.id===room.hostId||now-p.seen<30_000);
}
function stage(room){
  if(room.closed)return 'abandoned';
  if(!room.match)return 'lobby';
  return room.match.drivers[0].mode==='finished'?'finished':'match';
}
function view(room,member,now){
  const result={
    code:room.code,seatId:member.id,alliance:member.alliance,host:member.id===room.hostId,
    roster:room.players.map(({id,alliance,profileId,seen})=>({id,alliance,profileId,connected:now-seen<CONNECTED_MS})),
    countdown:room.match?Math.max(0,(room.startsAt-now)/1000):0,
    stage:stage(room),actionAck:member.actionAck||0,
    snapshotAgeMs:room.match?Math.max(0,now-room.simulatedAt):0
  };
  if(room.match){
    const {field,drivers}=room.match;
    const own=drivers.find(driver=>driver.playerId===member.id);
    if(own){
      result.state={...own,...field,remoteRobots:drivers.filter(driver=>driver!==own).map(driver=>({
        ...driver.robot,alliance:driver.alliance,profileId:driver.profileId,id:driver.playerId
      }))};
    }
  }
  return result;
}
function normalizeInput(input={}){
  const forward=finite(input?.forward,-1,1),strafe=finite(input?.strafe,-1,1);
  const length=Math.max(1,Math.hypot(forward,strafe));
  return {forward:forward/length,strafe:strafe/length,turn:finite(input?.turn,-1,1),
    referenceHeading:finite(input?.referenceHeading,-Math.PI,Math.PI)};
}
function moveInput(input){
  return !!(input.forward||input.strafe||input.turn);
}
const steeringChanged=(a,b,threshold)=>['forward','strafe','turn'].some(key=>Math.abs((a[key]||0)-(b[key]||0))>threshold);
function acceptInput(player,message,now){
  if(!Number.isSafeInteger(message.seq)||message.seq<=player.seq)return false;
  const input=normalizeInput(message.input);
  const actions=Array.isArray(message.actions)?message.actions.slice(0,8).filter(action=>ACTIONS.has(action)):[];
  const changed=steeringChanged(player.input,input,.025);
  const moving=moveInput(input);
  const headingDelta=input.referenceHeading-(player.input.referenceHeading||0);
  const rotated=moving&&Math.abs(Math.atan2(Math.sin(headingDelta),Math.cos(headingDelta)))>.06;
  if(message.driveEdge!==true&&!actions.length&&!changed&&!rotated&&now-player.seen<(moving?300:2500))return false;
  player.seq=message.seq;
  player.seen=now;
  player.input=input;
  if(player.assistInput&&steeringChanged(player.assistInput,input,.08))delete player.assistInput;
  player.actions.push(...actions.slice(0,8-player.actions.length));
  return true;
}
function pendingCommands(player,message){
  if(!Array.isArray(message.commands))return [];
  const commands=[];
  let expected=(player.actionAck||0)+1;
  for(const command of message.commands.slice(0,8)){
    if(!command||command.id!==expected||!ACTIONS.has(command.action))continue;
    commands.push(command);expected++;
  }
  return commands;
}
function applyCommands(room,player,commands,now){
  const {field,drivers}=room.match;
  linkMatch(field,drivers);
  const driver=drivers.find(driver=>driver.playerId===player.id);
  for(const {id,action} of commands){
    const existingAssist=driver.assist;
    applyDuelAction(driver,action);
    if(action==='score'&&driver.assist!==existingAssist){
      delete player.assistInput;
      if(driver.assist&&moveInput(player.input))player.assistInput=player.input;
    }
    player.actionAck=id;
  }
  player.seen=now;
  room.match=serializeRoomMatch(room.match);
}
function advance(room,now,urgent){
  const {field,drivers}=room.match;
  const elapsed=now-room.simulatedAt;
  if(elapsed<(urgent?STEP_MS:SNAPSHOT_INTERVAL))return false;
  // Room requests are the clock source on the hosted Worker. Bound work after
  // a network gap and account for the gap on the same server-owned clock.
  const ticks=Math.min(45,Math.floor(elapsed/STEP_MS));
  const skipped=Math.max(0,elapsed-ticks*STEP_MS-STEP_MS);
  const world=drivers[0];
  if(skipped>0){
    world.elapsed=Math.min(158,world.elapsed+skipped/1000);
    room.simulatedAt+=skipped;
  }
  linkMatch(field,drivers);
  // Bring all driver phases up to date before applying newly received actions.
  const inputs={};
  for(const driver of drivers){
    const player=room.players.find(member=>member.id===driver.playerId);
    if(!player)continue;
    if(!driver.assist)delete player.assistInput;
    if(!player.assistInput)inputs[player.id]=player.input;
    for(const action of player.actions)applyDuelAction(driver,action);
    player.actions=[];
  }
  for(let index=0;index<ticks;index++){
    const tickAt=room.simulatedAt+(index+1)*STEP_MS;
    for(const player of room.players)if(tickAt-player.seen>=LEASE_MS)delete inputs[player.id];
    tickRoomMatch(drivers,inputs);
  }
  room.simulatedAt+=ticks*STEP_MS;
  room.match=serializeRoomMatch(room.match);
  return true;
}
function replace(room,player,message,now,randomHex){
  if(message.type==='join'){
    if(stage(room)!=='lobby')return {response:error('This match has already started.',409)};
    pruneLobby(room,now);
    if(room.players.length>=6)return {response:error('All six seats are occupied.',409)};
    const red=room.players.filter(p=>p.alliance==='red').length;
    const alliance=red<=room.players.length-red?'red':'blue';
    const guest=member(String(++room.nextId),alliance,message.profileId,now,randomHex);
    room.players.push(guest);
    return {member:guest,created:true,dirty:true};
  }
  if(!player)return {response:error('Your seat is no longer available.',401)};
  const current=stage(room);
  if(current==='abandoned')return {member:player};
  switch(message.type){
    case 'configure': {
      if(current!=='lobby')return {response:error('The lobby has closed.',409)};
      pruneLobby(room,now);
      if(!TEAMS.includes(message.alliance)||!allowedProfiles.has(message.profileId)){
        return {response:error('Choose an available team and robot.',400)};
      }
      if(room.players.filter(p=>p!==player&&p.alliance===message.alliance).length>=3){
        return {response:error('That alliance already has three players.',409)};
      }
      Object.assign(player,{alliance:message.alliance,profileId:message.profileId,seen:now});
      return {member:player,dirty:true};
    }
    case 'start': {
      if(player.id!==room.hostId||current!=='lobby')return {response:error('Only the host can start the match.',409)};
      player.seen=now;
      room.players=room.players.filter(p=>online(p,now));
      room.match=serializeRoomMatch(createRoomMatch(room.players));
      room.startsAt=now+3000;
      room.simulatedAt=room.startsAt;
      return {member:player,dirty:true};
    }
    case 'leave':
      if(player.id===room.hostId&&current==='lobby')room.closed=true;
      else if(current==='match'){
        // A departed driver stays eligible to rejoin from the same tab.
        player.seen=now-CONNECTED_MS;
        player.input={};
        delete player.assistInput;
        player.actions=[];
      }else room.players=room.players.filter(p=>p!==player);
      return {member:player,dirty:true};
    case 'sync': {
      let dirty=false;
      if(current==='match'&&now>=room.startsAt){
        const commands=pendingCommands(player,message);
        dirty=advance(room,now,commands.length>0);
        if(stage(room)==='match'){
          dirty=acceptInput(player,message,now)||dirty;
          if(commands.length){applyCommands(room,player,commands,now);dirty=true;}
        }
      }else if(now-player.seen>=2500){player.seen=now;dirty=true;}
      return {member:player,dirty};
    }
    default:return {response:error('Unrecognized room request.',400)};
  }
}

export function createRoomAPI(store,{clock=Date.now,randomHex=size=>Array.from(crypto.getRandomValues(new Uint8Array(size)),b=>b.toString(16).padStart(2,'0')).join('')}={}){
  function reply(room,player,receivedAt,created,revision=0){
    const sentAt=clock();
    const result={...view(room,player,sentAt),revision,processingMs:sentAt-receivedAt};
    if(created)result.token=player.token;
    return json(result);
  }
  return async function handle(request){
    if(request.method==='GET')return json({available:true});
    if(request.method!=='POST')return error('Method unavailable.',405);
    const origin=request.headers.get('origin');
    if((origin&&origin!==new URL(request.url).origin)||!request.headers.get('content-type')?.startsWith('application/json')){
      return error('Open DeepSim from the match site to join.',403);
    }
    let message;
    try{
      const reader=request.body?.getReader();
      if(!reader)throw Error();
      let length=0;
      const decoder=new TextDecoder();
      let body='';
      for(;;){
        const {value,done}=await reader.read();
        if(done)break;
        length+=value.byteLength;
        if(length>4096){await reader.cancel();return error('Request too large.',413);}
        body+=decoder.decode(value,{stream:true});
      }
      message=JSON.parse(body+decoder.decode());
      if(!message||typeof message!=='object'||Array.isArray(message))throw Error();
    }catch{return error('Invalid room request.',400);}
    const now=clock();
    if(message.type==='create'){
      const player=member('1','red',message.profileId,now,randomHex);
      for(let attempt=0;attempt<3;attempt++){
        const room={code:randomHex(5).toUpperCase(),hostId:player.id,nextId:1,players:[player]};
        if(await store.insert(room,now+ROOM_TTL))return reply(room,player,now,true);
      }
      return error('Could not open a room. Try again shortly.',503);
    }
    const code=typeof message.code==='string'?message.code.trim().toUpperCase():'';
    if(!/^[A-F0-9]{10}$/.test(code))return error('Enter the ten-character room code.',400);
    const realtime=message.type==='sync'&&Array.isArray(message.commands);
    for(let attempt=0;attempt<6;attempt++){
      const saved=await store.read(code,now);
      if(!saved)return error('Room not found. Check the code with your host.',404);
      const {room,revision}=saved;
      const player=room.players.find(candidate=>candidate.token===message.token);
      // When several drivers reach D1 together, return the committed snapshot.
      // The next packet carries the latest steering and any unacknowledged commands.
      if(realtime&&attempt===2)return player?reply(room,player,now,false,revision):error('Your seat is no longer available.',401);
      const change=replace(room,player,message,now,randomHex);
      if(change.response)return change.response;
      if(change.dirty&&!await store.write(room,revision,now+ROOM_TTL))continue;
      if(message.type==='leave')return json({ok:true});
      return reply(room,change.member,now,change.created,revision+Number(!!change.dirty));
    }
    return error('Room is busy. Retrying may help.',409);
  };
}

export function createMemoryRoomStore(){
  const rooms=new Map();
  return {
    async insert(room,expires){
      for(const [code,value] of rooms)if(value.expires<expires-ROOM_TTL)rooms.delete(code);
      if(rooms.has(room.code))return false;
      rooms.set(room.code,{room:structuredClone(room),revision:0,expires});
      return true;
    },
    async read(code,now){
      const row=rooms.get(code);
      return row&&row.expires>now?structuredClone(row):null;
    },
    async write(room,revision,expires){
      if(rooms.get(room.code)?.revision!==revision)return false;
      rooms.set(room.code,{room:structuredClone(room),revision:revision+1,expires});
      return true;
    }
  };
}
