import {createRoomMatch} from './engine.js';
import {acceptInput,advance,applyCommands,pendingCommands,stage,view} from './room-simulation.js';

let room,timer,revision=0,lastSnapshot=0;

function publish(now,sendPeers=true){
  if(sendPeers)lastSnapshot=now;
  revision++;
  const players=sendPeers?room.players:room.players.filter(player=>player.id===room.hostId);
  postMessage({views:players.map(player=>({...view(room,player,now),revision,transport:'direct'}))});
}

function tick(){
  const now=Date.now();
  const advanced=now>=room.startsAt&&stage(room)==='match'&&advance(room,now,true,false);
  if(now-lastSnapshot>=38)publish(now);
  else if(advanced)publish(now,false);
  if(stage(room)==='finished'&&now-lastSnapshot===0){
    clearInterval(timer);
    // Make the final score available if a snapshot was dropped.
    timer=setInterval(()=>publish(Date.now()),200);
  }
}

self.onmessage=({data})=>{
  if(data.type==='start'&&!room){
    const {code,seatId,roster,countdown,round,options,shipPresets}=data.room;
    const now=Date.now();
    const startsAt=now+Math.max(0,countdown*1000);
    const players=roster.map(p=>({...p,seen:now,seq:0,input:{},actions:[],actionAck:0}));
    room={code,round,players,hostId:seatId,startsAt,simulatedAt:startsAt,match:createRoomMatch(players,{...options,shipPresets})};
    publish(now);
    timer=setInterval(tick,8);
    return;
  }
  const player=room?.players.find(p=>p.id===data.id);
  if(!player)return;
  if(data.type==='disconnect'){
    player.seen=0;player.input={};
    return;
  }
  if(data.type!=='input'||stage(room)!=='match')return;
  const now=Date.now();
  if(now<room.startsAt){player.seen=now;return;}
  const commands=pendingCommands(player,data);
  acceptInput(player,{input:data.input,seq:data.seq,driveEdge:true},now);
  if(commands.length){applyCommands(room,player,commands,now,false);publish(now);}
};
