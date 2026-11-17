import {containedShipPort} from './ship-occupancy.js';
import {SHIP_AFT,SHIP_FRONT,SHIP_HALF_WIDTH as W,SHIP_SIDE_PITCH} from './ship-layout.js';
const R=.1651;
const faces=[];
for(const side of [-1,1]){
 const alliance=side<0?'red':'blue';
 for(const lane of [-1,1])faces.push({alliance,x:side*(SHIP_AFT+SHIP_FRONT)/2,z:lane*W,nx:0,nz:lane,half:(SHIP_FRONT-SHIP_AFT)/2});
 faces.push({alliance,x:side*SHIP_FRONT,z:0,nx:side,nz:0,half:W},{alliance,x:side*SHIP_AFT,z:0,nx:-side,nz:0,half:W,closed:true});
}
export function launchShipCargo(r,portId){
 return {kind:'cargo',physics:'ship',x:r.x+Math.sin(r.heading)*.59,y:r.y+r.lift+.025,z:r.z+Math.cos(r.heading)*.59,vx:Math.sin(r.heading)*1.8+r.vx*.65+(r.omega||0)*Math.cos(r.heading)*.59,vy:.70+(r.vy||0),vz:Math.cos(r.heading)*1.8+r.vz*.65-(r.omega||0)*Math.sin(r.heading)*.59,time:0,duration:2.5,portId};
}
const depth=(f,p)=>(f.x-p.x)*p.nx+(f.z-p.z)*p.nz;
const lateral=(f,p)=>(f.x-p.x)*p.nz-(f.z-p.z)*p.nx;
function pushNormal(f,p,amount){f.x+=p.nx*amount;f.z+=p.nz*amount;}
function bounce(f,p,d){
 pushNormal(f,p,R-d+.001);const vn=f.vx*p.nx+f.vz*p.nz;
 if(vn<0){f.vx-=1.35*vn*p.nx;f.vz-=1.35*vn*p.nz;}f.bounced=true;
}
// Ballistic release: no destination interpolation, robot translation or turn.
// Only actual aperture passage can claim a bay; lip, frame, net and floor collide.
export function stepShipCargo(s,f,dt){
 const steps=Math.max(1,Math.ceil(dt*180)),h=dt/steps;
 for(let step=0;step<steps;step++){
  const settled=containedShipPort(s,f);if(settled)return {type:settled.hatch||s.phase==='sandstorm'?'retained':'rollout',port:settled};
  f.time+=h;f.vy-=9.81*h;f.vx*=Math.exp(-h*.08);f.vz*=Math.exp(-h*.08);f.x+=f.vx*h;f.y+=f.vy*h;f.z+=f.vz*h;
  const inside=containedShipPort(s,f);if(inside)return {type:inside.hatch||s.phase==='sandstorm'?'retained':'rollout',port:inside};
  let p=s.ports.find(p=>p.id===f.enteredPortId);
  if(p?.cargo){delete f.enteredPortId;p=null;}
  if(!p)for(const face of faces){
   const d=depth(f,face),along=lateral(f,face);if(Math.abs(d)>R||Math.abs(along)>face.half+R||f.y>1.65)continue;
   const candidate=!face.closed&&s.ports.find(q=>q.structure==='ship'&&q.alliance===face.alliance&&q.nx===face.nx&&q.nz===face.nz&&Math.abs(lateral(f,q))<(q.nx?.69:SHIP_SIDE_PITCH)/2);
   const section=Math.sqrt(Math.max(0,R*R-d*d)),occupied=candidate&&(candidate.cargo||s.flights.some(g=>g!==f&&g.enteredPortId===candidate.id));
   const fits=candidate&&Math.abs(lateral(f,candidate))+section<((candidate.nx?.69:SHIP_SIDE_PITCH)/2-.014)&&f.y-section>.80&&f.y+section<1.60;
   if(fits&&!occupied){if(d<=0){f.enteredPortId=candidate.id;f.portId=candidate.id;p=candidate;}break;}
   if(d>=-R)bounce(f,face,d);
  }
  if(p){
   const maxDepth=(p.nx?SHIP_FRONT-1.93:W-.16)-R,wide=(p.nx?.69:SHIP_SIDE_PITCH)/2-R-.014;
   let d=depth(f,p),along=lateral(f,p);
   if(d>R){delete f.enteredPortId;p=null;}
   else{
    if(d< -maxDepth){pushNormal(f,p,-maxDepth-d);const vn=f.vx*p.nx+f.vz*p.nz;if(vn<0){f.vx-=1.15*vn*p.nx;f.vz-=1.15*vn*p.nz;}}
    if(Math.abs(along)>wide){const change=Math.sign(along)*wide-along;f.x+=p.nz*change;f.z-=p.nx*change;const v=f.vx*p.nz-f.vz*p.nx;f.vx-=1.2*v*p.nz;f.vz+=1.2*v*p.nx;}
    if(f.y>1.215-R){f.y=1.215-R;if(f.vy>0)f.vy*=-.2;}
    // A fitted hatch is the front retaining wall, not merely permission for
    // a score event. Stop an outward-moving ball on its interior face.
    const front=-R-.014;
    if(p.hatch&&f.y-R<.80&&depth(f,p)>front){const vn=f.vx*p.nx+f.vz*p.nz;pushNormal(f,p,front-depth(f,p));if(vn>0){f.vx-=1.12*vn*p.nx;f.vz-=1.12*vn*p.nz;}}
    if(f.y<.30+R&&depth(f,p)<-.04){f.y=.30+R;f.vy=Math.max(0,-f.vy*.12);}
    // Scoring is decided only by the shared compartment sensor above.

   }
  }
  for(const [axis,limit] of [['x',8.23-R],['z',4.115-R]])if(Math.abs(f[axis])>limit){f[axis]=Math.sign(f[axis])*limit;f['v'+axis]*=-.35;}
  if(f.y<=R||f.time>=f.duration)return {type:'loose'};
 }
 return null;
}
