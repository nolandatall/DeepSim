export const SHIP_SIDE_X=[.63,1.42,2.21],SHIP_SIDE_Z=[-.708,.708],SHIP_FRONT_Z=[-.37,.37];
export function shipBays(alliance){
  // Viewed from the alliance wall looking toward the field.
  const leftSign=alliance==='red'?-1:1;
  const sides=leftSign===-1?[...SHIP_SIDE_Z].reverse():SHIP_SIDE_Z;
  const front=leftSign===-1?[...SHIP_FRONT_Z].reverse():SHIP_FRONT_Z;
  return [
    ...sides.flatMap((z,row)=>SHIP_SIDE_X.map((x,col)=>({
      id:`${alliance}-ship-${x}-${z}`,
      label:`${row===0?'Right':'Left'} ${['far','middle','near'][col]}`,front:false,row,col
    }))),
    ...front.map((z,col)=>({
      id:`${alliance}-ship-front-${z}`,label:`Front ${col===0?'right':'left'}`,front:true,row:0,col
    }))
  ];
}
export function normalizeShipPresets(input,mode='match'){
  const result={};for(const alliance of ['red','blue'])for(const bay of shipBays(alliance)){
    const value=input?.[bay.id];
    result[bay.id]=mode==='match'&&bay.front?'cargo':['hatch','cargo',...(mode==='sandbox'?['empty']:[])].includes(value)?value:mode==='match'&&value==='empty'?'cargo':bay.front?(mode==='match'?'cargo':'empty'):'hatch';
  }return result;
}
export function applyShipPresets(ports,mode,selection){
  const presets=normalizeShipPresets(selection,mode),score={red:0,blue:0};
  for(const p of ports){if(p.structure!=='ship')continue;p.hatch=presets[p.id]==='hatch';p.nullHatch=p.hatch;p.cargo=presets[p.id]==='cargo';p.presetCargo=p.cargo;p.cargoScored=false;}
  return score;
}
