import {defaultStart} from './starts.js';

export const alliances=['red','blue'];
export const roomLanes=[0,1,2];
export const roomDefaults={name:'Deep Space room',visibility:'private',connection:'auto',matchType:'playoff',preload:'hatch',sandstormView:'robot'};

export function roomOptions(input={}){
  return {
    name:(typeof input.name==='string'?input.name.replace(/\s+/g,' ').trim().slice(0,40):'')||roomDefaults.name,
    visibility:input.visibility==='public'?'public':'private',
    connection:input.connection==='server'?'server':'auto',
    matchType:input.matchType==='qualification'?'qualification':'playoff',
    preload:['hatch','cargo','none'].includes(input.preload)?input.preload:'hatch',
    sandstormView:input.sandstormView==='blind'?'blind':'robot'
  };
}

export function assignedSeats(players){
  const assigned=new Map();
  for(const alliance of alliances){
    const remaining=new Set(roomLanes),team=players.filter(p=>p.alliance===alliance);
    for(const p of team)if(remaining.delete(p.slot))assigned.set(p.id,p.slot);
    for(const p of team){
      if(assigned.has(p.id))continue;
      const slot=remaining.values().next().value;
      remaining.delete(slot);
      assigned.set(p.id,slot);
    }
  }
  return assigned;
}

export function roomStart(profile,player,slot){
  const pose=defaultStart(profile,player.alliance,1,slot-1);
  if(player.facing==='wall')pose.heading=-pose.heading;
  return pose;
}
