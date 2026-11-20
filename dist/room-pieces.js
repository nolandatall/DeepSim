// Fixed slots reduce snapshot size while preserving optional piece metadata.
const keys=['kind','x','y','z','vx','vy','vz','active','spin','rx','ry','rz','wx','wy','wz',
  'grounded','staged','depotId','depotSquash','id','squashX','squashY','squashZ',
  'pendingScore','sourceAlliance','sourceId','localPush'];
const slots=new Set(keys);

export function packRoomPieces(state){
  const {pieces,...rest}=state;
  return {...rest,piecesV1:pieces.map(piece=>{
    const packed=[0],extra={};
    for(let i=0;i<keys.length;i++){
      const value=piece[keys[i]];
      if(value===undefined)continue;
      packed[0]|=1<<i;
      packed.push(value);
    }
    for(const [key,value] of Object.entries(piece)){
      if(!slots.has(key)&&value!==undefined)extra[key]=value;
    }
    if(Object.keys(extra).length)packed.push(extra);
    return packed;
  })};
}

export function unpackRoomPieces(state){
  if(!state?.piecesV1)return state;
  const {piecesV1,...rest}=state;
  return {...rest,pieces:piecesV1.map(packed=>{
    let offset=1;
    const piece={};
    for(let i=0;i<keys.length;i++)if(packed[0]&(1<<i))piece[keys[i]]=packed[offset++];
    return Object.assign(piece,packed[offset]);
  })};
}
