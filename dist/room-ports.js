import {makePorts} from './engine.js';

// Room snapshots only need the mutable state of the fixed 2019 field ports.
const optionalFlags=['presetCargo','nullHatch','cargoScored'];
export function packRoomPorts(state){
  const {ports,...rest}=state;
  const portsV1=ports.map(port=>{
    let flags=Number(port.hatch)+2*Number(port.cargo);
    for(const [index,key] of optionalFlags.entries()){
      if(port[key]!==undefined)flags|=1<<(5+index);
      if(port[key])flags|=1<<(2+index);
    }
    return port.cooldown?[flags,port.cooldown]:flags;
  });
  return {...rest,portsV1};
}
export function unpackRoomPorts(state){
  if(!state.portsV1)return state;
  const {portsV1,...rest}=state,ports=makePorts();
  for(const [index,port] of ports.entries()){
    const entry=portsV1[index];
    const [flags,cooldown]=Array.isArray(entry)?entry:[entry,0];
    port.hatch=!!(flags&1);port.cargo=!!(flags&2);port.cooldown=cooldown;
    for(const [index,key] of optionalFlags.entries())if(flags&(1<<(5+index)))port[key]=!!(flags&(1<<(2+index)));
  }
  return {...rest,ports};
}
