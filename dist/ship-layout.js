// Stable bay IDs keep existing presets/replay occupancy associated with the
// same bay. Physical side-bay centers leave room for a separate end compartment.
export const SHIP_SIDE_IDS=[.63,1.42,2.21],SHIP_SIDE_CENTERS=[.56,1.09,1.62];
export const SHIP_SIDE_Z=[-.708,.708],SHIP_FRONT_Z=[-.37,.37];
export const SHIP_AFT=.23,SHIP_FRONT=2.66,SHIP_HALF_WIDTH=.708;
export const SHIP_SHOULDER_HEIGHT=.80,SHIP_ROOF_HEIGHT=1.215,SHIP_ROOF_HALF_WIDTH=.23;
export const SHIP_END_BULKHEAD=1.93,SHIP_ROOF_FRONT=2.25,SHIP_SIDE_PITCH=.53;
export const shipCargoDepth=p=>Math.abs(p.nx)>.5?.35:.34;
export const shipCargoRest=p=>({x:p.x-p.nx*shipCargoDepth(p),y:.48,z:p.z-p.nz*shipCargoDepth(p)});
const range=(side,a,b)=>side<0?[-b,-a]:[a,b];
export function shipBayBounds(p){
 const side=p.alliance==='red'?-1:1;
 if(Math.abs(p.nx)>.5){const [x0,x1]=range(side,SHIP_END_BULKHEAD,SHIP_FRONT);return {x0,x1,z0:p.z<0?-SHIP_HALF_WIDTH:0,z1:p.z<0?0:SHIP_HALF_WIDTH};}
 const x0=p.x-SHIP_SIDE_PITCH/2,x1=p.x+SHIP_SIDE_PITCH/2;return {x0,x1,z0:p.z<0?-SHIP_HALF_WIDTH:.16,z1:p.z<0?-.16:SHIP_HALF_WIDTH};
}
