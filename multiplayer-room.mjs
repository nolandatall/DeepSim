import {normalizeAutoPlan} from './dist/auto-plan.js';
import {normalizeHandling,handlingDefaults} from './dist/handling-presets.js';
import {createRoomMatch,normalizePreload,profileFor,PROFILES,serializeRoomMatch} from './dist/engine.js';
import {stage,view,matchFor,acceptInput,pendingCommands,applyCommands,advance} from './dist/room-simulation.js';
import {packRoomPorts} from './dist/room-ports.js';
import {packRoomPieces} from './dist/room-pieces.js';
import {alliances as TEAMS,assignedSeats,assignedStarts,elevatedLanes,roomDefaults,roomLanes,roomOptions} from './dist/room-lineup.js';
import {canStartL2} from './dist/starts.js';
import {normalizeShipPresets,shipBays} from './dist/ship-presets.js';
import {createRoomStreams} from './multiplayer-streams.mjs';

const CONNECTED_MS=8500;
const SERVER_STEP_MS=25;
export const SERVER_CLOCK_FAILOVER_MS=170;
const ROOM_TTL=15*60_000;
const allowedProfiles=new Set(PROFILES.filter(profile=>!profile.buddyCapacity).map(profile=>profile.id));
const supportsL2=id=>canStartL2(PROFILES.find(p=>p.id===id)||{});
const online=(member,now)=>!member.awaitingReturn&&now-member.seen<CONNECTED_MS;
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const error=(message,status)=>json({error:message},status);

function member(id,alliance,profileId,now,randomHex,direct,server){
  return {id,alliance,profileId:allowedProfiles.has(profileId)?profileId:'high-swerve',
    token:randomHex(24),seen:now,seq:0,actionAck:0,input:{},actions:[],direct:direct===true,server:server===true};
}
function pruneLobby(room,now){
  room.players=room.players.filter(p=>p.id===room.hostId||now-p.seen<30_000);
}
function setSeats(players){
  const slots=assignedSeats(players);
  for(const player of players)player.slot=slots.get(player.id);
}
function resetStart(player){
  delete player.startingLevel;
  delete player.habLane;
}
function listing(room,now){
  if(!room.directoryId||stage(room)!=='lobby'||!room.players.some(p=>p.id===room.hostId&&online(p,now)))return null;
  const {name,visibility}=roomOptions(room.options);
  const counts=Object.fromEntries(TEAMS.map(team=>[team,room.players.filter(p=>p.alliance===team&&!p.left&&online(p,now)).length]));
  return {id:room.directoryId,name,visibility,counts};
}
function returnToLobby(room,now,directPeers){
  room.players=room.players.filter(p=>!p.left);
  for(const player of room.players){
    if(player.id===room.hostId||room.transport==='direct'&&directPeers.includes(player.id))player.seen=now;
    Object.assign(player,{seq:0,actionAck:0,input:{},actions:[],ready:false});
    delete player.assistInput;
  }
  delete room.match;
  delete room.practice;
  delete room.transport;
  delete room.clockSeat;
  delete room.startsAt;
  delete room.simulatedAt;
  // A delayed input packet from the previous match cannot affect a rematch.
  room.round=(room.round||0)+1;
}
function replace(room,player,message,now,randomHex){
  if(message.type==='join'||message.type==='join-public'){
    if(message.type==='join'&&room.options?.visibility==='public')return {response:error('Join this public room from the room browser.',404)};
    if(message.type==='join-public'&&(room.directoryId!==message.id||room.options?.visibility!=='public'||!listing(room,now))){
      return {response:error('This room now requires a code or has closed.',404)};
    }
    if(stage(room)!=='lobby')return {response:error('This match has already started.',409)};
    pruneLobby(room,now);
    if(room.players.length>=6)return {response:error('All six seats are occupied.',409)};
    const red=room.players.filter(p=>p.alliance==='red').length;
    const alliance=red<=room.players.length-red?'red':'blue';
    const guest=member(String(++room.nextId),alliance,message.profileId,now,randomHex,message.direct,message.server);
    room.players.push(guest);
    setSeats(room.players);
    return {member:guest,created:true,dirty:true};
  }
  if(!player)return {response:error('Your seat is no longer available.',401)};
  const current=stage(room);
  if(current==='abandoned')return {member:player};
  if(message.type==='abort'&&(player.id!==room.hostId||player.left))return {response:error('Only the host can abort the match.',403)};
  if(message.round!==undefined&&message.round!==(room.round||0)&&message.type!=='leave'&&
    !(message.type==='return-room'&&current==='lobby'&&message.round===(room.round||0)-1))return {member:player};
  switch(message.type){
    case 'signal': {
      if(current!=='lobby'||!player.direct)return {response:error('The direct link setup has closed.',409)};
      const offer=player.id===room.hostId;
      const peer=offer?room.players.find(candidate=>candidate.direct&&candidate.id===message.peerId&&candidate!==player):player;
      if(!peer||typeof message.sdp!=='string'||!message.sdp.startsWith('v=0')||message.sdp.length>18000){
        return {response:error('Invalid direct link description.',400)};
      }
      if(!offer&&message.forOffer!==undefined&&message.forOffer!==peer.offer?.match(/^a=ice-ufrag:([^\r\n]+)/m)?.[1]){
        return {response:error('The host is retrying the direct connection.',409)};
      }
      const oldOfferKey=peer.offer?.match(/^a=ice-ufrag:([^\r\n]+)/m)?.[1];
      const nextOfferKey=offer&&message.sdp.match(/^a=ice-ufrag:([^\r\n]+)/m)?.[1];
      peer[offer?'offer':'answer']=message.sdp;
      if(offer&&(!oldOfferKey||oldOfferKey!==nextOfferKey)){delete peer.answer;delete peer.answerForOffer;}
      if(!offer)peer.answerForOffer=message.forOffer;
      player.seen=now;
      return {member:player,dirty:true};
    }
    case 'configure': {
      if(current!=='lobby')return {response:error('The lobby has closed.',409)};
      const alliance=message.alliance??player.alliance;
      if(alliance!==player.alliance&&player.id!==room.hostId)return {response:error('Only the host can switch alliances.',403)};
      pruneLobby(room,now);
      if(!TEAMS.includes(alliance)||!allowedProfiles.has(message.profileId)){
        return {response:error('Choose an available team and robot.',400)};
      }
      if(room.players.filter(p=>p!==player&&p.alliance===alliance).length>=3){
        return {response:error('That alliance already has three players.',409)};
      }
      if(player.alliance!==alliance){delete player.slot;resetStart(player);}
      if(!supportsL2(message.profileId)&&player.startingLevel===2)resetStart(player);
      Object.assign(player,{alliance,profileId:message.profileId,seen:now,ready:false});
      player.preload=normalizePreload(player.preload??room.options?.preload,profileFor(player));
      setSeats(room.players);
      return {member:player,dirty:true};
    }
    case 'auto-plan': {
      if(current!=='lobby')return {response:error('Autonomous plans are locked during play.',409)};
      Object.assign(player,{autoPlan:normalizeAutoPlan(message.steps),seen:now,ready:false});
      return {member:player,dirty:true};
    }
    case 'preload': {
      if(current!=='lobby')return {response:error('Starting pieces are locked for this match.',409)};
      const preload=normalizePreload(message.preload,profileFor(player));
      if(preload!==message.preload)return {response:error('Choose a starting piece supported by your robot.',400)};
      Object.assign(player,{preload,seen:now,ready:false});
      return {member:player,dirty:true};
    }
    case 'room-options': {
      if(current!=='lobby'||player.id!==room.hostId)return {response:error('Only the host can change room options.',403)};
      // Preserve the fallback for rooms created before drivers had individual choices.
      room.options={...roomOptions({...room.options,...message.options}),preload:room.options?.preload};
      room.directoryId??=randomHex(8);
      player.seen=now;
      return {member:player,dirty:true};
    }
    case 'ship-presets': {
      if(current!=='lobby')return {response:error('Cargo ship presets are locked for this match.',409)};
      const changes=Object.entries(message.changes??{});
      const bays=new Set(shipBays(player.alliance).filter(bay=>!bay.front).map(bay=>bay.id));
      if(!changes.length||changes.some(([id,value])=>!bays.has(id)||!['cargo','hatch'].includes(value))){
        return {response:error('Choose Cargo or NULL hatch for a side bay on your alliance ship.',400)};
      }
      // The room revision check merges changes to different bays even when
      // two members save against the same lobby snapshot.
      room.shipPresets={...room.shipPresets,...Object.fromEntries(changes)};
      player.seen=now;
      return {member:player,dirty:true};
    }
    case 'ready': {
      if(current!=='lobby')return {response:error('The lobby has closed.',409)};
      player.ready=message.ready===true;
      player.seen=now;
      return {member:player,dirty:true};
    }
    case 'seat': {
      if(current!=='lobby')return {response:error('The lobby has closed.',409)};
      pruneLobby(room,now);
      const driver=room.players.find(p=>p.id===message.playerId);
      if(!driver||(driver!==player&&player.id!==room.hostId))return {response:error('You can only move your own robot.',403)};
      if(!TEAMS.includes(message.alliance)||!roomLanes.includes(message.slot))return {response:error('Choose a marked HAB starting position.',400)};
      const switching=driver.alliance!==message.alliance;
      if(switching&&player.id!==room.hostId)return {response:error('Only the host can switch alliances.',403)};
      setSeats(room.players);
      const team=room.players.filter(p=>p!==driver&&p.alliance===message.alliance);
      if(message.startingLevel!==undefined||player.id!==room.hostId){
        const level=message.startingLevel??1,lane=message.slot;
        if(level!==1&&(level!==2||!elevatedLanes.includes(lane)||!supportsL2(driver.profileId))){
          return {response:error('This robot cannot start in that HAB position.',400)};
        }
        const starts=assignedStarts(room.players);
        if(team.some(p=>starts.get(p.id).level===level&&starts.get(p.id).lane===lane)){
          return {response:error('That starting position is occupied.',409)};
        }
        if(switching){
          const seat=roomLanes.find(slot=>!team.some(p=>p.slot===slot));
          if(seat===undefined)return {response:error('That alliance already has three players.',409)};
          Object.assign(driver,{alliance:message.alliance,slot:seat});
        }
        Object.assign(driver,{startingLevel:level,habLane:lane});
      }else{
        const occupant=team.find(p=>p.slot===message.slot);
        if(occupant){
          if(switching)resetStart(occupant);
          Object.assign(occupant,{alliance:driver.alliance,slot:driver.slot,ready:false});
        }
        if(switching)resetStart(driver);
        Object.assign(driver,{alliance:message.alliance,slot:message.slot});
      }
      driver.ready=false;
      if(['field','wall'].includes(message.facing))driver.facing=message.facing;
      player.seen=now;
      return {member:player,dirty:true};
    }
    case 'shuffle': {
      if(current!=='lobby'||player.id!==room.hostId)return {response:error('Only the host can shuffle alliances.',403)};
      pruneLobby(room,now);
      const drivers=[...room.players];
      for(let i=drivers.length-1;i>0;i--){
        const j=Number.parseInt(randomHex(3),16)%(i+1);
        [drivers[i],drivers[j]]=[drivers[j],drivers[i]];
      }
      drivers.forEach((p,i)=>{resetStart(p);Object.assign(p,{alliance:TEAMS[i%2],slot:Math.floor(i/2),ready:false});});
      player.seen=now;
      return {member:player,dirty:true};
    }
    case 'randomize': {
      if(player.id!==room.hostId||current!=='lobby')return {response:error('Only the host can randomize teams.',403)};
      const drivers=room.players.filter(p=>online(p,now)||p===player);
      const profiles=PROFILES.filter(p=>allowedProfiles.has(p.id));
      const random=()=>Number.parseInt(randomHex(3),16)/0x1000000;
      for(let i=drivers.length-1;i>0;i--){
        const j=Math.floor(random()*(i+1));
        [drivers[i],drivers[j]]=[drivers[j],drivers[i]];
      }
      drivers.forEach((p,i)=>{
        const profile=profiles[Math.floor(random()*profiles.length)], defaults=handlingDefaults(profile);
        const vary=value=>Number((value*(.85+random()*.30)).toFixed(2));
        const handling=message.advancedHandling===true
          ?normalizeHandling(profile,Object.fromEntries(Object.entries(defaults).map(([key,value])=>[key,vary(value)])))
          :defaults;
        resetStart(p);
        Object.assign(p,{alliance:TEAMS[i%2],slot:Math.floor(i/2),ready:false,profileId:profile.id,
          preload:normalizePreload(p.preload??room.options?.preload,profile),handling});
      });
      room.players=drivers;
      return {member:player,dirty:true};
    }
    case 'practice': {
      if(current!=='lobby'||player.id!==room.hostId)return {response:error('Only the host can start alliance practice.',403)};
      player.seen=now;
      if(room.players.some(p=>online(p,now)&&!p.server))return {response:error('Alliance practice needs all players on a current DeepSim client.',409)};
      room.players=room.players.filter(p=>online(p,now));
      setSeats(room.players);
      room.practice={};
      for(const team of TEAMS){
        const alliance=room.players.filter(p=>p.alliance===team);
        if(alliance.length)room.practice[team]=serializeRoomMatch(createRoomMatch(alliance,{
          ...room.options,shipPresets:normalizeShipPresets(room.shipPresets),practice:true
        }));
      }
      room.transport='server';room.clockSeat=player.id;
      room.startsAt=room.simulatedAt=now;
      return {member:player,dirty:true};
    }
    case 'start': {
      if(player.id!==room.hostId||current!=='lobby')return {response:error('Only the host can start the match.',409)};
      player.seen=now;
      room.players=room.players.filter(p=>online(p,now));
      if(message.requireReady&&room.players.some(p=>p!==player&&!p.ready))return {response:error('Someone is still getting ready. Choose Start anyway to launch.',409)};
      const connection=roomOptions(room.options).connection;
      const readyForDirect=!message.useServer&&connection!=='server'&&player.direct&&
        Array.isArray(message.directPeers)&&room.players.every(p=>p===player||p.direct&&p.answer&&message.directPeers.includes(p.id));
      if(connection==='direct'&&!readyForDirect){
        return {response:error('Direct Connection needs a link to every driver. Try again or choose Automatic or Server in Room settings.',409)};
      }
      if(readyForDirect)room.transport='direct';
      else if(room.players.every(p=>p.server)){room.transport='server';room.clockSeat=room.hostId;}
      for(const p of room.players){delete p.offer;delete p.answer;delete p.answerForOffer;}
      setSeats(room.players);
      const starts=assignedStarts(room.players);
      for(const p of room.players){
        const start=starts.get(p.id);
        Object.assign(p,{startingLevel:start.level,habLane:start.lane});
      }
      room.match=serializeRoomMatch(createRoomMatch(room.players,{...roomOptions(room.options),preload:room.options?.preload,shipPresets:room.shipPresets}));
      room.startsAt=now+3000;
      room.simulatedAt=room.startsAt;
      return {member:player,dirty:true};
    }
    case 'abort': {
      if(current==='lobby')return {member:player};
      if(current!=='match')return {response:error('This match has already ended.',409)};
      returnToLobby(room,now,Array.isArray(message.directPeers)?message.directPeers:[]);
      return {member:player,dirty:true};
    }
    case 'return-room': {
      if(player.left)return {response:error('Your seat is no longer available.',401)};
      if(current!=='lobby'){
        // In Direct mode the browser owns the simulation. The room server
        // can reopen after the full match and HAB evaluation window elapsed.
        if(current!=='finished'&&!(room.transport==='direct'&&now>=room.startsAt+158_000))
          return {response:error('The match is still running.',409)};
        returnToLobby(room,now,[]);
        for(const driver of room.players)Object.assign(driver,{awaitingReturn:true,seen:now});
      }
      player.seen=now;
      delete player.awaitingReturn;
      return {member:player,dirty:true};
    }
    case 'leave':
      if(player.id===room.hostId&&(current==='lobby'||room.transport==='direct'||room.practice))room.closed=true;
      else if(current==='match'){
        // A departed driver stays eligible to rejoin from the same tab.
        player.seen=now-CONNECTED_MS;
        player.input={};
        delete player.assistInput;
        player.actions=[];
        if(room.transport==='server')player.left=true;
      }else room.players=room.players.filter(p=>p!==player);
      return {member:player,dirty:true};
    case 'sync': {
      let dirty=false;
      if(current==='match'&&!room.transport&&now>=room.startsAt){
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

// Consume each seat's most recent packet on the same authoritative clock,
// whether it is driven by a live room process or by the hosted fallback.
function stepServerRoom(room,inbox,time){
  if(!room.practice)return stepMatch(room,inbox,time);
  let changed=false,simulatedAt=room.simulatedAt;
  for(const [alliance,match] of Object.entries(room.practice)){
    const players=room.players.filter(p=>p.alliance===alliance);
    const group={...room,practice:null,players,match,simulatedAt:match.simulatedAt??room.startsAt};
    if(!stepMatch(group,inbox.filter(entry=>players.some(p=>p.id===entry.id)),time))continue;
    room.practice[alliance]={...group.match,simulatedAt:group.simulatedAt};
    simulatedAt=Math.max(simulatedAt,group.simulatedAt);
    changed=true;
  }
  room.simulatedAt=simulatedAt;
  if(!room.players.some(player=>!player.left&&online(player,time))){
    returnToLobby(room,time,[]);
    return true;
  }
  return changed;
}
function stepMatch(room,inbox,time){
  let changed=false;
  for(const entry of inbox.sort((a,b)=>a.at-b.at)){
    const player=room.players.find(p=>p.id===entry.id&&!p.left);
    if(!player||(entry.packet.round??0)!==(room.round||0)||entry.packet.seq<=player.seq)continue;
    const at=Math.min(time,Math.max(room.startsAt,entry.at));
    if(advance(room,at,true,false))changed=true;
    if(stage(room)!=='match')break;
    const commands=pendingCommands(player,entry.packet);
    if(acceptInput(player,{...entry.packet,driveEdge:true},at))changed=true;
    if(commands.length)applyCommands(room,player,commands,at,false);
  }
  if(stage(room)==='match'&&advance(room,time,true,false))changed=true;
  if(changed)room.match=serializeRoomMatch(room.match);
  return changed;
}

export function createRoomAPI(store,{clock=Date.now,push=false,snapshotHz,defaultConnection=roomDefaults.connection,randomHex=size=>Array.from(crypto.getRandomValues(new Uint8Array(size)),b=>b.toString(16).padStart(2,'0')).join('')}={}){
  function frame(room,player,receivedAt,created,revision=0,knownRevision,encoding={},preparedFields){
    const sentAt=clock();
    const unchanged=room.transport==='server'&&knownRevision===revision&&stage(room)==='match';
    const match=matchFor(room,player),fieldKey=(room.practice?player.alliance:'match')+'-'+!!encoding.compactPieces;
    if(preparedFields&&match&&!preparedFields.has(fieldKey)){
      const field=packRoomPorts(match.field);
      preparedFields.set(fieldKey,encoding.compactPieces?packRoomPieces(field):field);
    }
    const snapshotField=preparedFields?.get(fieldKey);
    const result={...view(room,player,sentAt,!unchanged,snapshotField),revision,processingMs:clock()-receivedAt};
    if(result.stage==='lobby'&&player.direct){
      result.directSeats=room.players.filter(p=>p.direct&&p.id!==room.hostId).map(p=>p.id);
      if(result.host)result.answers=room.players.filter(p=>p.answer).map(p=>({id:p.id,sdp:p.answer,forOffer:p.answerForOffer}));
      else result.offer=player.offer;
    }
    if(room.transport==='direct'){
      result.transport='direct';
      result.startsAt=room.startsAt;
      result.options=roomOptions(room.options);
      result.shipPresets=normalizeShipPresets(room.shipPresets);
      delete result.state;
    }
    if(room.transport==='server'){
      result.transport='server';
      if(push)result.push=true;
      if(unchanged)result.unchanged=true;
      else if(result.state&&!snapshotField){
        if(encoding.compactPorts)result.state=packRoomPorts(result.state);
        if(encoding.compactPieces)result.state=packRoomPieces(result.state);
      }
    }
    if(created)result.token=player.token;
    return result;
  }
  const reply=(...args)=>json(frame(...args));
  const streams=push?createRoomStreams({
    clock,snapshotHz,
    frame:(room,player,now,revision,compactPieces,preparedFields)=>frame(room,player,now,false,revision,undefined,{compactPorts:true,compactPieces},preparedFields),
    async tick(code,now){
      if(store.tickRoom)return store.tickRoom(code,now,room=>{
        if(room.transport!=='server'||stage(room)!=='match'||now<room.startsAt)return null;
        return (draft,inbox)=>stepServerRoom(draft,inbox,now);
      });
      const saved=await store.read(code,now);
      if(!saved)return null;
      const {room,revision,inbox}=saved;
      if(room.transport!=='server'||stage(room)!=='match'||now<room.startsAt)return saved;
      if(!stepServerRoom(room,[...inbox.values()],now))return undefined;
      if(!await store.write(room,revision,now+ROOM_TTL))return undefined;
      return {room,revision:revision+1};
    }
  }):null;
  async function serverSync(code,message,now){
    const round=message.round??0;
    const packet=message.packet&&{...message.packet,round};
    if(packet&&(!Number.isSafeInteger(packet.seq)||packet.seq<1||!Number.isSafeInteger(round)||round<0||JSON.stringify(packet).length>1600))return error('Invalid driver input.',400);
    const mailboxOnly=message.mailboxOnly===true&&streams?.active(code);
    const saved=await store.exchange(code,message.token,now,packet,{round,mailboxOnly});
    if(!saved)return error('Room not found. Check the code with your host.',404);
    if(saved.queued)return json({queued:true});
    const {room,revision,inbox}=saved;
    const member=room.players.find(candidate=>candidate.token===message.token&&!candidate.left);
    if(!member)return error('Your seat is no longer available.',401);
    const compact={compactPorts:message.compactPorts===true,compactPieces:message.compactPieces===true};
    if(round!==(room.round||0)||stage(room)==='lobby')return reply(room,member,now,false,revision,undefined,compact);
    if(room.transport!=='server')return error('This match uses a different connection.',409);
    const streaming=streams?.active(code);
    if(streaming&&message.mailboxOnly===true&&stage(room)==='match')return json({queued:true});
    const time=clock(),gap=time-room.simulatedAt;
    if(streaming||!inbox||stage(room)!=='match'||gap<SERVER_STEP_MS||member.id!==room.clockSeat&&gap<SERVER_CLOCK_FAILOVER_MS){
      return reply(room,member,now,false,revision,message.knownRevision,compact);
    }
    // Only the clock seat writes match snapshots. Other seats write their own
    // small mailbox rows, with a timed takeover if the clock seat disappears.
    const before=reply(room,member,now,false,revision,message.knownRevision,compact);
    room.clockSeat=member.id;
    stepServerRoom(room,inbox,time);
    if(!await store.write(room,revision,time+ROOM_TTL))return before;
    return reply(room,member,now,false,revision+1,message.knownRevision,compact);
  }
  return async function handle(request){
    if(request.method==='GET'){
      if(new URL(request.url).searchParams.get('rooms')==='1'){
        const now=clock(),rooms=await store.list(now);
        return json({available:true,rooms:rooms.map(room=>listing(room,now)).filter(Boolean)});
      }
      return json({available:true});
    }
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
      const player=member('1','red',message.profileId,now,randomHex,message.direct,message.server);
      for(let attempt=0;attempt<3;attempt++){
        const room={code:randomHex(5).toUpperCase(),hostId:player.id,nextId:1,players:[player]};
        if(message.options)room.directoryId=randomHex(8);
        if(message.options||defaultConnection!==roomDefaults.connection){
          room.options=roomOptions({connection:defaultConnection,...message.options});
        }
        if(await store.insert(room,now+ROOM_TTL))return reply(room,player,now,true);
      }
      return error('Could not open a room. Try again shortly.',503);
    }
    const directoryJoin=message.type==='join-public';
    if(directoryJoin&&(typeof message.id!=='string'||!/^[a-fA-F0-9]{16}$/.test(message.id)))return error('Room not found.',404);
    const code=directoryJoin?await store.findPublic(message.id,now):typeof message.code==='string'?message.code.trim().toUpperCase():'';
    if(directoryJoin&&!code)return error('This room now requires a code or has closed.',404);
    if(!/^[A-F0-9]{10}$/.test(code))return error('Enter the ten-character room code.',400);
    if(message.type==='server-sync')return serverSync(code,message,now);
    const realtime=message.type==='sync'&&Array.isArray(message.commands);
    for(let attempt=0;attempt<6;attempt++){
      const saved=await store.read(code,now);
      if(!saved)return error('Room not found. Check the code with your host.',404);
      const {room,revision}=saved;
      const player=room.players.find(candidate=>candidate.token===message.token);
      if(message.type==='stream'){
        if(!streams)return error('Live updates are unavailable on this host.',404);
        if(!player||player.left)return error('Your seat is no longer available.',401);
        if(room.transport!=='server'||stage(room)!=='match'||message.round!==(room.round||0)){
          return reply(room,player,now,false,revision,undefined,{compactPorts:true,compactPieces:message.compactPieces===true});
        }
        return streams.subscribe(saved,player.id,now,message.compactPieces===true);
      }
      // When several drivers reach D1 together, return the committed snapshot.
      // The next packet carries the latest steering and any unacknowledged commands.
      if(realtime&&attempt===2)return player?reply(room,player,now,false,revision):error('Your seat is no longer available.',401);
      const change=replace(room,player,message,now,randomHex);
      if(change.response)return change.response;
      if(change.dirty&&!await store.write(room,revision,now+ROOM_TTL))continue;
      if(['start','practice'].includes(message.type)&&change.dirty&&room.transport==='server')streams?.start(code);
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
      rooms.set(room.code,{room:structuredClone(room),revision:0,expires,inbox:new Map()});
      return true;
    },
    async read(code,now){
      const row=rooms.get(code);
      return row&&row.expires>now?structuredClone(row):null;
    },
    tickRoom(code,now,prepare){
      const row=rooms.get(code);
      if(!row||row.expires<=now)return null;
      const step=prepare(row.room);
      if(!step)return {room:row.room,revision:row.revision};
      const room=structuredClone(row.room);
      if(!step(room,[...row.inbox.values()]))return undefined;
      // The synchronous tick owns this draft until it commits. Publish it
      // directly while continuing to give request handlers isolated copies.
      row.room=room;
      row.revision++;
      row.expires=now+ROOM_TTL;
      return {room,revision:row.revision};
    },
    async list(now){
      return [...rooms.values()].reverse().filter(row=>row.expires>now&&listing(row.room,now)).slice(0,30).map(row=>row.room);
    },
    async findPublic(id,now){
      for(const {room,expires} of rooms.values())if(expires>now&&room.directoryId===id&&room.options?.visibility==='public')return room.code;
      return null;
    },
    async write(room,revision,expires){
      if(rooms.get(room.code)?.revision!==revision)return false;
      rooms.set(room.code,{room:structuredClone(room),revision:revision+1,expires,inbox:rooms.get(room.code).inbox});
      return true;
    },
    async exchange(code,token,now,packet,{round,mailboxOnly}={}){
      const row=rooms.get(code);
      if(!row||row.expires<=now)return null;
      const player=row.room.players.find(p=>p.token===token&&!p.left);
      const prior=player&&row.inbox.get(player.id)?.packet;
      if(packet&&player&&row.room.transport==='server'&&packet.round===(row.room.round||0)&&
        ((prior?.round??0)!==packet.round||packet.seq>(prior?.seq||0))){
        row.inbox.set(player.id,{id:player.id,at:now,packet:structuredClone(packet)});
      }
      if(mailboxOnly&&player&&round===(row.room.round||0)&&row.room.transport==='server'&&stage(row.room)==='match'){
        return {queued:true};
      }
      return {room:structuredClone(row.room),revision:row.revision,inbox:structuredClone([...row.inbox.values()])};
    }
  };
}
