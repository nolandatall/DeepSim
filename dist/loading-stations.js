// Shared placement and conservative collision bounds for the frame, feed shelf,
// and lights. The shelf projects farther onto the field than the alliance wall.
export const STATION_X=8.12,STATION_Z=2.85,STATION_APPROACH_X=7.14;
export const LOADING_STATIONS=[-1,1].flatMap(side=>[-1,1].map(lane=>({side,z:lane*STATION_Z,x:side*STATION_X})));
export const STATION_COLLIDERS=LOADING_STATIONS.map(p=>({
 lo:p.side<0?-(STATION_X+.06):STATION_X-.22,hi:p.side<0?-(STATION_X-.22):STATION_X+.06,
 z0:p.z-.56,z1:p.z+.56,bottom:0,top:1.23
}));
function boxOverlap(x,z,heading,hw,hl,b){
 const sin=Math.sin(heading),cos=Math.cos(heading),ac=Math.abs(cos),as=Math.abs(sin),bx=(b.lo+b.hi)/2,bz=(b.z0+b.z1)/2,bw=(b.hi-b.lo)/2,bl=(b.z1-b.z0)/2,dx=x-bx,dz=z-bz;
 return Math.max(0,Math.min(bw+hw*ac+hl*as-Math.abs(dx),bl+hw*as+hl*ac-Math.abs(dz),hw+bw*ac+bl*as-Math.abs(dx*cos-dz*sin),hl+bw*as+bl*ac-Math.abs(dx*sin+dz*cos)));
}
export function loadingStationOverlap(x,z,heading){
 let overlap=0;
 for(const b of STATION_COLLIDERS){
  // Include rounded bumper bevels and the front mechanism/game-piece envelope.
  overlap+=boxOverlap(x,z,heading,.444,.504,b);
  overlap+=boxOverlap(x+Math.sin(heading)*.44,z+Math.cos(heading)*.44,heading,.30,.17,b);
 }
 return overlap;
}
export function loadingStationBlocked(x,z,radius){
 return STATION_COLLIDERS.some(b=>Math.hypot(x-Math.max(b.lo,Math.min(b.hi,x)),z-Math.max(b.z0,Math.min(b.z1,z)))<radius);
}
