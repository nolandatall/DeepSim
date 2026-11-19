import {createRoomMatch,PROFILES,serializeRoomMatch} from './dist/engine.js';
import {stage,view,acceptInput,pendingCommands,applyCommands,advance} from './dist/room-simulation.js';

const CONNECTED_MS=8500;
const ROOM_TTL=15*60_000;
const TEAMS=['red','blue'];
const allowedProfiles=new Set(PROFILES.filter(profile=>!profile.buddyCapacity).map(profile=>profile.id));
const online=(member,now)=>now-member.seen<CONNECTED_MS;
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const error=(message,status)=>json({error:message},status);

function member(id,alliance,profileId,now,randomHex,direct){
  return {id,alliance,profileId:allowedProfiles.has(profileId)?profileId:'high-swerve',
    token:randomHex(24),seen:now,seq:0,actionAck:0,input:{},actions:[],direct:direct===true};
}
function pruneLobby(room,now){
  room.players=room.players.filter(p=>p.id===room.hostId||now-p.seen<30_000);
}
function replace(room,player,message,now,randomHex){
  if(message.type==='join'){
    if(stage(room)!=='lobby')return {response:error('This match has already started.',409)};
    pruneLobby(room,now);
    if(room.players.length>=6)return {response:error('All six seats are occupied.',409)};
    const red=room.players.filter(p=>p.alliance==='red').length;
    const alliance=red<=room.players.length-red?'red':'blue';
    const guest=member(String(++room.nextId),alliance,message.profileId,now,randomHex,message.direct);
    room.players.push(guest);
    return {member:guest,created:true,dirty:true};
  }
  if(!player)return {response:error('Your seat is no longer available.',401)};
  const current=stage(room);
  if(current==='abandoned')return {member:player};
  switch(message.type){
    case 'signal': {
      if(current!=='lobby'||!player.direct)return {response:error('The direct link setup has closed.',409)};
      const offer=player.id===room.hostId;
      const peer=offer?room.players.find(candidate=>candidate.direct&&candidate.id===message.peerId&&candidate!==player):player;
      if(!peer||typeof message.sdp!=='string'||!message.sdp.startsWith('v=0')||message.sdp.length>18000){
        return {response:error('Invalid direct link description.',400)};
      }
      peer[offer?'offer':'answer']=message.sdp;
      if(offer)delete peer.answer;
      player.seen=now;
      return {member:player,dirty:true};
    }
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
      if(player.direct&&Array.isArray(message.directPeers)&&room.players.every(p=>p===player||p.direct&&p.answer&&message.directPeers.includes(p.id))){
        room.transport='direct';
      }
      for(const p of room.players){delete p.offer;delete p.answer;}
      room.match=serializeRoomMatch(createRoomMatch(room.players));
      room.startsAt=now+3000;
      room.simulatedAt=room.startsAt;
      return {member:player,dirty:true};
    }
    case 'leave':
      if(player.id===room.hostId&&(current==='lobby'||room.transport==='direct'))room.closed=true;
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
      if(current==='match'&&room.transport!=='direct'&&now>=room.startsAt){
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
    if(result.stage==='lobby'&&player.direct){
      result.directSeats=room.players.filter(p=>p.direct&&p.id!==room.hostId).map(p=>p.id);
      if(result.host)result.answers=room.players.filter(p=>p.answer).map(p=>({id:p.id,sdp:p.answer}));
      else result.offer=player.offer;
    }
    if(room.transport==='direct'){
      result.transport='direct';
      result.startsAt=room.startsAt;
      delete result.state;
    }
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
        if(length>22000){await reader.cancel();return error('Request too large.',413);}
        body+=decoder.decode(value,{stream:true});
      }
      message=JSON.parse(body+decoder.decode());
      if(!message||typeof message!=='object'||Array.isArray(message))throw Error();
    }catch{return error('Invalid room request.',400);}
    const now=clock();
    if(message.type==='create'){
      const player=member('1','red',message.profileId,now,randomHex,message.direct);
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
