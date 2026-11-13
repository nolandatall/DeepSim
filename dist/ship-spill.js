import {shipCargoRest,shipCargoDepth} from './ship-layout.js';
const R=.1651,smooth=t=>t*t*(3-2*t);
export const SHIP_SPILL_DURATION=1.9,SHIP_SPILL_ROLL_SPEED=.22;
export function beginShipSpill(port){
  return {kind:'cargo',...shipCargoRest(port),vx:0,vy:0,vz:0,spin:0,active:true,
    release:{time:0,duration:SHIP_SPILL_DURATION,depth:shipCargoDepth(port),x:port.x,z:port.z,nx:port.nx,nz:port.nz}};
}
export function advanceShipSpill(g,dt){
  const a=g.release;if(!a)return;
  a.time=Math.min(a.duration,a.time+dt);const t=a.time/a.duration;
  // First cross the open hatch at bay height, then settle gently onto carpet.
  const depth=a.depth||.35,along=-depth+(depth+R+.05)*smooth(t),fall=Math.pow(Math.max(0,(along-.02)/(R+.03)),3);
  const previousX=g.x,previousZ=g.z;g.x=a.x+a.nx*along;g.z=a.z+a.nz*along;g.y=.48-(.48-R-.002)*fall;
  g.rx=(g.rx||0)+(g.z-previousZ)/R;g.rz=(g.rz||0)-(g.x-previousX)/R;g.spin=Math.hypot(g.rx,g.rz);
  if(t>=1){g.y=R+.002;g.vx=a.nx*SHIP_SPILL_ROLL_SPEED;g.vz=a.nz*SHIP_SPILL_ROLL_SPEED;g.vy=0;g.wx=g.vz/R;g.wz=-g.vx/R;delete g.release;}
}
