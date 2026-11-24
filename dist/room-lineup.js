import {canStartL2,defaultStart} from './starts.js';

export const alliances=['red','blue'];
export const roomLanes=[0,1,2];
export const seatRoles=['Alliance captain','First pick','Second pick'];
export const elevatedLanes=[0,2];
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

export function assignedStarts(players){
  const assigned=new Map(),seats=assignedSeats(players);
  for(const alliance of alliances){
    const team=players.filter(p=>p.alliance===alliance),lower=new Set(roomLanes),upper=new Set(elevatedLanes);
    for(const p of team){
      const level=p.startingLevel===2?2:1;
      if((level===2?upper:lower).delete(p.habLane))assigned.set(p.id,{level,lane:p.habLane});
    }
    for(const p of team){
      if(assigned.has(p.id))continue;
      const seat=seats.get(p.id),lane=lower.has(seat)?seat:lower.values().next().value;
      lower.delete(lane);
      assigned.set(p.id,{level:1,lane});
    }
  }
  return assigned;
}

export function roomStart(profile,player,{level,lane}){
  const startLevel=level===2&&canStartL2(profile)?2:1;
  const pose=defaultStart(profile,player.alliance,startLevel,lane-1);
  if(player.facing==='wall')pose.heading=-pose.heading;
  return pose;
}
