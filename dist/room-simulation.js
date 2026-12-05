import {autoControls} from './auto-plan.js';
import {normalizeShipPresets} from './ship-presets.js';
import {applyDuelAction,linkMatch,normalizePreload,profileFor,serializeRoomMatch,tickRoomMatch} from './engine.js';
import {assignedSeats,assignedStarts,roomOptions} from './room-lineup.js';

const STEP_MS=1000/60;
const SNAPSHOT_INTERVAL=90;
const LEASE_MS=850;
const CONNECTED_MS=8500;
const ACTIONS=new Set(['intake','score','drop','climb','climb-mode','level-1','level-2','level-3','piece-hatch','piece-cargo','piece-toggle']);
const finite=(value,min,max)=>Number.isFinite(value)?Math.min(max,Math.max(min,value)):0;
export function stage(room){
  if(room.closed)return 'abandoned';
  if(room.practice)return 'match';
  if(!room.match)return 'lobby';
  return room.match.drivers[0].mode==='finished'?'finished':'match';
}
export const matchFor=(room,member)=>room.practice?room.practice[member.alliance]:room.match;
export function view(room,member,now,includeState=true,snapshotField=matchFor(room,member)?.field){
  const current=stage(room),slots=current==='lobby'?assignedSeats(room.players):null;
  const starts=current==='lobby'?assignedStarts(room.players):null;
  const match=matchFor(room,member);
  const includePreload=current==='lobby'||room.transport==='direct';
  const result={
    code:room.code,seatId:member.id,alliance:member.alliance,host:member.id===room.hostId,
    round:room.round||0,hostId:room.hostId,
    practice:!!room.practice,
    roster:room.players.filter(player=>!room.practice||player.alliance===member.alliance).map(({id,alliance,profileId,seen,slot,ready,facing,startingLevel,habLane,awaitingReturn,preload,handling,autoPlan})=>({
      id,alliance,profileId,connected:!awaitingReturn&&now-seen<CONNECTED_MS,slot:slots?.get(id)??slot,ready:!!ready,facing,
      startingLevel:starts?.get(id)?.level??startingLevel??1,habLane:starts?.get(id)?.lane??habLane??slot,
      handling:includePreload?handling:undefined,autoPlan:(current==='lobby'?id===member.id:room.transport==='direct')?autoPlan:undefined,
      preload:includePreload?normalizePreload(preload??room.options?.preload,profileFor({profileId})):undefined
    })),
    countdown:match?Math.max(0,(room.startsAt-now)/1000):0,
    stage:current,actionAck:member.actionAck||0,
    snapshotAgeMs:match?Math.max(0,now-room.simulatedAt):0
  };
  if(current==='lobby'){
    result.options=roomOptions(room.options);
    result.shipPresets=normalizeShipPresets(room.shipPresets);
    if(result.options.visibility==='public')result.publicId=room.directoryId;
  }
  if(match&&includeState){
    const {drivers}=match;
    const own=drivers.find(driver=>driver.playerId===member.id);
    if(own){
      const {ruleFlags,autoPlan,...visible}=own;
      result.state={...visible,...snapshotField,autoActive:autoControls(own),events:[],remoteRobots:drivers.filter(driver=>driver!==own).map(driver=>({
        ...driver.robot,alliance:driver.alliance,profileId:driver.profileId,id:driver.playerId,intakingPiece:driver.action?.pieceIndex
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
export function acceptInput(player,message,now){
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
export function pendingCommands(player,message){
  if(!Array.isArray(message.commands))return [];
  const commands=[];
  let expected=(player.actionAck||0)+1;
  for(const command of message.commands.slice(0,8)){
    if(!command||command.id!==expected||!ACTIONS.has(command.action))continue;
    commands.push(command);expected++;
  }
  return commands;
}
export function applyCommands(room,player,commands,now,persist=true){
  const {field,drivers}=room.match;
  linkMatch(field,drivers);
  const driver=drivers.find(driver=>driver.playerId===player.id);
  for(const {id,action} of commands){
    const existingAssist=driver.assist;
    if(!autoControls(driver))applyDuelAction(driver,action);
    if(action==='score'&&driver.assist!==existingAssist){
      delete player.assistInput;
      if(driver.assist&&moveInput(player.input))player.assistInput=player.input;
    }
    player.actionAck=id;
  }
  player.seen=now;
  if(persist)room.match=serializeRoomMatch(room.match);
}
export function advance(room,now,urgent,persist=true){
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
    if(!autoControls(driver))for(const action of player.actions)applyDuelAction(driver,action);
    player.actions=[];
  }
  for(let index=0;index<ticks;index++){
    const tickAt=room.simulatedAt+(index+1)*STEP_MS;
    for(const player of room.players)if(tickAt-player.seen>=LEASE_MS)delete inputs[player.id];
    tickRoomMatch(drivers,inputs);
  }
  room.simulatedAt+=ticks*STEP_MS;
  if(persist)room.match=serializeRoomMatch(room.match);
  return true;
}
