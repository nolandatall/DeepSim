// Manual section 4.6: the HAB and alliance wall form two sides; low steel
// rails form the front and outer side. The inside is ordinary field carpet.
export const DEPOT_RAIL_WIDTH=.0762,DEPOT_RAIL_HEIGHT=.028575;
const HAB_EDGE=1.625,DEPTH=1.108075,WIDTH=.55245;
export const DEPOTS=[-1,1].flatMap(side=>[-1,1].map(lane=>({
  id:`${side<0?'red':'blue'}-depot-${lane}`,alliance:side<0?'red':'blue',side,lane,
  x:side*(8.23-DEPTH/2),z:lane*(HAB_EDGE+WIDTH/2),length:DEPTH,width:WIDTH
})));
export function depotCargo(){
  // Two compact columns of three. Inflatable cargo is mildly compressed in
  // the narrow staged pack, then regains its round shape when disturbed.
  return DEPOTS.flatMap(d=>[-1,0,1].flatMap(row=>[0,1].map(col=>({
    kind:'cargo',x:d.x+row*.332,z:d.lane*(HAB_EDGE+.1651+col*.29),y:.1651,
    vx:0,vy:0,vz:0,spin:0,active:true,depotId:d.id,staged:true,depotSquash:.86
  }))));
}
const range=(side,lo,hi)=>side<0?[-hi,-lo]:[lo,hi];
export const depotRails=DEPOTS.flatMap(d=>{
  const front=8.23-d.length,outer=HAB_EDGE+d.width,w=DEPOT_RAIL_WIDTH;
  const [flo,fhi]=range(d.side,front-w,front),[slo,shi]=range(d.side,front-w,8.23);
  const [fz0,fz1]=range(d.lane,HAB_EDGE,outer+w),[sz0,sz1]=range(d.lane,outer,outer+w);
  return [{lo:flo,hi:fhi,z0:fz0,z1:fz1,top:DEPOT_RAIL_HEIGHT,alliance:d.alliance,depotId:d.id,edge:'front'},
    {lo:slo,hi:shi,z0:sz0,z1:sz1,top:DEPOT_RAIL_HEIGHT,alliance:d.alliance,depotId:d.id,edge:'outer'}];
});
