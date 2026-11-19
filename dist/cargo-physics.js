import {shipCargoContacts,looseShipEntry} from './ship-collision.js';
import {STATION_COLLIDERS} from './loading-stations.js';
import {robotCargoBoxes,robotCargoFrame,sphereBoxContact} from './robot-colliders.js';
import {rocketWingContact} from './rocket-wings.js';
import {HAB_RAMP_TRIANGLES} from './hab-ramps.js';
import {advanceShipSpill} from './ship-spill.js';
import {depotRails} from './depots.js';
import {angularVelocity} from './robot-contacts.js';
import {updateHatchPanels} from './hatch-physics.js';
const R=.1651,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const CARGO_MASS_KG=.42;
const BUMPER_COMPRESSION=.018;
const BALL_PAIR_COMPRESSION=.014;
const squashLength=g=>Math.hypot(g.squashX||0,g.squashY||0,g.squashZ||0);
function squash(g,nx,ny,nz,depth){
  const fraction=Math.min(BUMPER_COMPRESSION,depth)/R;
  if(fraction<=.005||fraction<squashLength(g))return;
  const dot=nx*(g.squashX||0)+ny*(g.squashY||0)+nz*(g.squashZ||0);
  const sign=dot<0?-1:1;
  g.squashX=nx*fraction*sign;g.squashY=ny*fraction*sign;g.squashZ=nz*fraction*sign;
}
function relaxSquash(g,dt){
  if(g.squashX===undefined)return;
  const factor=Math.exp(-dt/.065);
  g.squashX*=factor;g.squashY*=factor;g.squashZ*=factor;
  if(squashLength(g)<.005){delete g.squashX;delete g.squashY;delete g.squashZ;}
}
export function cargoCompressionAlong(g,{x,y,z}){
  const s=squashLength(g);
  if(!s)return 0;
  const along=((x*g.squashX+y*g.squashY+z*g.squashZ)/s)**2;
  const radius=R*Math.sqrt((1-s)**2*along+(1+.3*s)**2*Math.max(0,1-along));
  return Math.max(0,R-radius);
}
function bumperAllowance(g,n,depth){
  if(Math.abs(n.y)>.45)return 0;
  squash(g,n.x,n.y,n.z,depth);
  return Math.min(depth,cargoCompressionAlong(g,n));
}
const decks=[];
for(const side of [-1,1]){
  const range=(a,b)=>side<0?[-b,-a]:[a,b];
  let [lo,hi]=range(6.09,7);decks.push({lo,hi,z0:-1.625,z1:1.625,top:.08});
  [lo,hi]=range(7,8.23);for(const lane of [-1,1])decks.push({lo,hi,z0:lane<0?-1.625:.61,z1:lane<0?-.61:1.625,top:.23});
  decks.push({lo,hi,z0:-.61,z1:.61,top:.56});
}
function contact(g,nx,ny,nz,depth,e,dt,surface={vx:0,vy:0,vz:0}){
  if(depth>0){g.x+=nx*(depth+.00001);g.y+=ny*(depth+.00001);g.z+=nz*(depth+.00001);}
  const vx=g.vx-surface.vx,vy=g.vy-surface.vy,vz=g.vz-surface.vz,vn=vx*nx+vy*ny+vz*nz;
  const massRatio=surface.massRatio||0;
  const impulse=vn<0?-(1+(vn<-.30?e:0))*vn/(1+massRatio):0;
  if(vn<-.35)squash(g,nx,ny,nz,-vn*.0035);
  g.vx+=impulse*nx;g.vy+=impulse*ny;g.vz+=impulse*nz;
  const cx=g.vx-surface.vx-R*((g.wy||0)*nz-(g.wz||0)*ny),cy=g.vy-surface.vy-R*((g.wz||0)*nx-(g.wx||0)*nz),cz=g.vz-surface.vz-R*((g.wx||0)*ny-(g.wy||0)*nx);
  const normal=cx*nx+cy*ny+cz*nz,tx=cx-normal*nx,ty=cy-normal*ny,tz=cz-normal*nz,tangent=Math.hypot(tx,ty,tz);
  const friction=Math.min(tangent/3.5,impulse*(surface.grip??.55)),factor=tangent>1e-8?-friction/tangent:0,fx=tx*factor,fy=ty*factor,fz=tz*factor;
  g.vx+=fx;g.vy+=fy;g.vz+=fz;
  if(massRatio&&dt>0){
    const r=surface.robot;
    r.vx=(r.vx||0)-(impulse*nx+fx)*massRatio;
    r.vz=(r.vz||0)-(impulse*nz+fz)*massRatio;
    r.driveVelocity=r.vx*Math.sin(r.heading)+r.vz*Math.cos(r.heading);
  }
  g.wx=(g.wx||0)-(ny*fz-nz*fy)/(.4*R);g.wy=(g.wy||0)-(nz*fx-nx*fz)/(.4*R);g.wz=(g.wz||0)-(nx*fy-ny*fx)/(.4*R);
  if(ny>.6)g.grounded=true;
  return impulse;
}
function boxContact(g,b,dt,e=.42,transform=null,surface=null,bumper=false){
  const c=transform?transform.point(g):g,hit=sphereBoxContact(c,b,R);if(!hit)return;
  const n=transform?transform.normal(hit.nx,hit.ny,hit.nz):{x:hit.nx,y:hit.ny,z:hit.nz};
  const compression=bumper?bumperAllowance(g,n,hit.depth):0;
  return contact(g,n.x,n.y,n.z,hit.depth-compression,e,dt,surface||undefined);
}
const X_LIMIT=8.23-R-.009,Z_LIMIT=4.115-R-.009;
function arenaWalls(g,dt){
  for(const axis of ['x','z']){const extent=axis==='x'?X_LIMIT:Z_LIMIT;if(Math.abs(g[axis])>extent){const n=-Math.sign(g[axis]),depth=Math.abs(g[axis])-extent;contact(g,axis==='x'?n:0,0,axis==='z'?n:0,depth,.42,dt);g[axis]=clamp(g[axis],-extent,extent);}}
}
function robotContact(g,body,dt){
  const {r:robot,pose:r,frame,boxes,velocity}=body,dx=g.x-r.x,dz=g.z-r.z;
  if(Math.hypot(dx,dz)>1.5+R)return;
  const omega=velocity.omega,surface={vx:velocity.vx+omega*dz,vy:velocity.vy,vz:velocity.vz-omega*dx,grip:.62,robot,
    massRatio:CARGO_MASS_KG/(robot.massKg||60)};
  for(let i=0;i<boxes.length;i++)boxContact(g,boxes[i],dt,.12,frame,surface,i===0);
}
function yieldPinchedRobot(g,body){
  const {r,boxes}=body,frame=robotCargoFrame(r);
  if(Math.hypot(g.x-r.x,g.z-r.z)>1.5+R)return;
  // Let the rubber compress first. A ball trapped against solid geometry
  // still limits the robot's motion once the shell reaches that allowance.
  for(let i=0;i<boxes.length;i++){const hit=sphereBoxContact(frame.point(g),boxes[i],R);if(!hit)continue;
    const n=frame.normal(hit.nx,hit.ny,hit.nz),horizontal=n.x*n.x+n.z*n.z;
    if(horizontal<.5)continue;
    const overlap=hit.depth-(i===0?bumperAllowance(g,n,hit.depth):0);
    if(overlap<=1e-9)continue;
    const depth=Math.min(.12,overlap+.00002)/horizontal;r.x-=n.x*depth;r.z-=n.z*depth;
    const closing=(r.vx||0)*n.x+(r.vz||0)*n.z;if(closing>0){r.vx-=n.x*closing/horizontal;r.vz-=n.z*closing/horizontal;}
    r.driveVelocity=(r.vx||0)*Math.sin(r.heading)+(r.vz||0)*Math.cos(r.heading);
  }
}
function environment(g,dt,s){
  if(g.y<R)contact(g,0,1,0,R-g.y,.50,dt);
  for(const deck of decks)boxContact(g,deck,dt);
  for(const rail of depotRails)boxContact(g,rail,dt);
  for(const station of STATION_COLLIDERS){
    const side=Math.sign(station.lo),front=side<0?-station.hi:station.lo;
    const dz=g.z-clamp(g.z,station.z0,station.z1),dy=g.y-clamp(g.y,station.bottom,station.top),edge=dz*dz+dy*dy;
    if(side*g.x>front&&edge<R*R){const boundary=front-Math.sqrt(R*R-edge);contact(g,-side,0,0,side*g.x-boundary,.30,dt);}
    else boxContact(g,station,dt,.30);
  }
  // Shared ramp triangles keep front, side and mitered corner contacts in sync.
  const side=Math.sign(g.x)||1,ax=Math.abs(g.x);
  if(ax>5.60&&ax<7.20&&Math.abs(g.z)<2.12)for(const tri of HAB_RAMP_TRIANGLES){
    const [a,b,c]=tri,ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const norm=Math.hypot(nx,ny,nz),sign=ny<0?-1:1;nx*=sign/norm;ny*=sign/norm;nz*=sign/norm;
    const distance=(ax-a[0])*nx+(g.y-a[1])*ny+(g.z-a[2])*nz;if(distance>=R||distance<-.03)continue;
    const px=ax-nx*distance,pz=g.z-nz*distance,orientation=Math.sign(ux*vz-uz*vx);
    if(tri.every((u,i)=>{const v=tri[(i+1)%3];return orientation*((v[0]-u[0])*(pz-u[2])-(v[2]-u[2])*(px-u[0]))>=-1e-8;}))contact(g,side*nx,ny,nz,R-distance,.40,dt);
  }
  // Cargo cannot pass through the solid lower spacecraft/rocket structures.
  shipCargoContacts(s,g,dt,boxContact,contact);
  for(const x of [-2.44,2.44])for(const z of [-3.55,3.55]){
    const dx=g.x-x,dz=g.z-z,d=Math.hypot(dx,dz);
    if(d<.51+R&&g.y<2.35){
      contact(g,dx/(d||1),0,dz/(d||1),.51+R-d,.42,dt);
      // A radial correction behind the rocket can point through the guardrail.
      // Resolve sideways around the body as well, then let the wing contact
      // guide the ball back onto the field instead of clamping it in the gap.
      if(Math.abs(g.z)>Z_LIMIT){arenaWalls(g,dt);const lateral=Math.sqrt(Math.max(0,(.51+R+.00001)**2-(g.z-z)**2)),depth=lateral-Math.abs(g.x-x);if(depth>0)contact(g,Math.sign(g.x-x||-g.vx||-Math.sign(x)),0,0,depth,.34,dt);}
    }
    const wing=rocketWingContact(g,x,z,R);if(wing)contact(g,wing.nx,wing.ny,wing.nz,wing.depth,.34,dt);
  }
  arenaWalls(g,dt);
}
function ballPairs(balls){
  for(let i=0;i<balls.length;i++)for(let j=i+1;j<balls.length;j++){
    const a=balls[i],b=balls[j];if(!a.active||!b.active)continue;const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,d=Math.hypot(dx,dy,dz);if(d>=2*R)continue;
    const nx=d>1e-8?dx/d:1,ny=d>1e-8?dy/d:0,nz=d>1e-8?dz/d:0;
    const rel=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny+(b.vz-a.vz)*nz;
    const compression=Math.min(2*R-d,BALL_PAIR_COMPRESSION,Math.max(0,-rel*.025));
    squash(a,nx,ny,nz,compression/2);squash(b,nx,ny,nz,compression/2);
    const depth=Math.max(0,2*R-d-compression+.00001)/2;
    a.x-=nx*depth;a.y-=ny*depth;a.z-=nz*depth;b.x+=nx*depth;b.y+=ny*depth;b.z+=nz*depth;
    if(rel<0){const impulse=-rel*.70;a.vx-=nx*impulse;a.vy-=ny*impulse;a.vz-=nz*impulse;b.vx+=nx*impulse;b.vy+=ny*impulse;b.vz+=nz*impulse;}
  }
}
function touchesRobot(g,r){
  const sin=Math.sin(r.heading),cos=Math.cos(r.heading),dx=g.x-r.x,dz=g.z-r.z;
  const x=dx*cos-dz*sin,z=dx*sin+dz*cos,y=g.y-r.y;
  return Math.hypot(x-clamp(x,-.43,.43),y-clamp(y,.025,.175),z-clamp(z,-.49,.49))<R+.015;
}

// The preview uses the same swept contacts and ball-to-ball solver as the room.
// Keep it local, and leave capture/scoring transitions to the room.
export function previewCargoPush(s,start,profile,dt){
  const r=s.robot;
  const pieces=s.pieces.filter((g,i)=>g.active&&g.kind==='cargo'&&!g.release&&s.action?.pieceIndex!==i&&Math.hypot(g.x-r.x,g.z-r.z)<2);
  if(!pieces.length)return;
  for(const g of pieces)g.localPush=true;
  updateGamePieces({...s,pieces,action:null,partners:[]},dt,profile,[start],null,{preview:true});
}

// The rendered bumper can differ from the predicted one after reconciliation.
// Give its visible geometry the last contact check, without altering game state.
export function clearRenderedCargo(s,robots,ignored){
  const candidates=s.pieces.filter((g,i)=>g.active&&g.kind==='cargo'&&!ignored.has(i));
  if(!candidates.length)return;
  for(const {robot:r,profile} of robots){
    const near=candidates.filter(g=>Math.abs(g.x-r.x)<1.4&&Math.abs(g.z-r.z)<1.4&&Math.abs(g.y-r.y)<r.lift+.5);
    if(!near.length)continue;
    const frame=robotCargoFrame(r),boxes=robotCargoBoxes(r,profile);
    const body={r,pose:r,frame,boxes,velocity:{vx:0,vy:0,vz:0,omega:0}};
    for(const g of near){
      if(!boxes.some(box=>sphereBoxContact(frame.point(g),box,R)))continue;
      robotContact(g,body,0);
      environment(g,0,s);
      yieldPinchedRobot(g,body);
    }
  }
}

export function updateGamePieces(s,dt,profile,previousBodies,drivers,{preview=false}={}){
  for(const g of s.pieces)if(g.active&&g.release)advanceShipSpill(g,dt);
  // Sleep the staged pile until a robot, intake, or loose cargo disturbs it.
  const free=s.pieces.filter(g=>g.active&&g.kind==='cargo'&&!g.staged),robots=drivers?drivers.map(driver=>driver.robot):[s.robot,...(s.partners||[])];
  const acquiring=new Set((drivers||[s]).map(driver=>driver.action?.pieceIndex));
  const wake=new Set(s.pieces.filter((g,i)=>g.active&&g.staged&&(
    robots.some(r=>touchesRobot(g,r))||acquiring.has(i)||
    free.some(b=>Math.hypot(b.x-g.x,b.y-g.y,b.z-g.z)<2*R+Math.hypot(b.vx,b.vy,b.vz)*dt)
  )).map(g=>g.depotId));
  for(const g of s.pieces)if(wake.has(g.depotId))g.staged=false;
  const bodies=robots.map((r,i)=>{
    const start=previousBodies?.[i]||r,yaw=Math.atan2(Math.sin(r.heading-start.heading),Math.cos(r.heading-start.heading));
    // Sweep the actual accepted motion, including impact yaw. A cancelled turn
    // must not impart its requested motor speed to the ball.
    const velocity=previousBodies&&dt>0?{vx:(r.x-start.x)/dt,vy:(r.y-start.y)/dt,vz:(r.z-start.z)/dt,omega:yaw/dt}:{vx:r.vx||0,vy:r.vy||0,vz:r.vz||0,omega:angularVelocity(r)};
    return {r,start,yaw,velocity,pose:{...r},boxes:robotCargoBoxes(r,drivers?profile(drivers[i]):i?{maxLevel:1,model:'scoop'}:profile)};
  });
  const balls=s.pieces.filter((g,i)=>g.active&&!g.staged&&!g.release&&g.kind==='cargo'&&!acquiring.has(i)),steps=Math.max(1,Math.ceil(dt*180)),step=dt/steps;
  for(let sub=0;sub<steps;sub++){
    const t=(sub+1)/steps;
    for(const body of bodies){const {r,start,pose}=body;pose.x=start.x+(r.x-start.x)*t;pose.y=start.y+(r.y-start.y)*t;pose.z=start.z+(r.z-start.z)*t;pose.heading=start.heading+body.yaw*t;pose.pitch=(start.pitch||0)+((r.pitch||0)-(start.pitch||0))*t;pose.roll=(start.roll||0)+((r.roll||0)-(start.roll||0))*t;body.frame=robotCargoFrame(pose);}
    for(const g of balls){if(!g.active)continue;relaxSquash(g,step);g.grounded=false;g.vy-=9.81*step;g.vx*=Math.exp(-step*.025);g.vz*=Math.exp(-step*.025);g.x+=g.vx*step;g.y+=g.vy*step;g.z+=g.vz*step;}
    for(let iteration=0;iteration<2;iteration++){
      for(const g of balls){if(!g.active)continue;environment(g,step,s);const bay=!preview&&looseShipEntry(s,g,!!drivers);if(bay){g.active=false;s.flights.push({kind:'cargo',physics:'ship',fromLoose:true,x:g.x,y:g.y,z:g.z,vx:g.vx,vy:g.vy,vz:g.vz,time:0,duration:2.5,portId:bay.id,enteredPortId:bay.id});continue;}for(const body of bodies)robotContact(g,body,step);}
      ballPairs(balls);
      // Positional correction by robots or other cargo must never be the last
      // operation: reassert the static enclosure after every contact pass.
      for(const g of balls){if(!g.active)continue;environment(g,step,s);arenaWalls(g,step);if(sub===steps-1)for(const body of bodies)yieldPinchedRobot(g,body);}
    }
    for(const g of balls){
      if(!g.active)continue;
      if(g.grounded){const speed=Math.hypot(g.vx,g.vz),next=Math.max(0,speed-.70*step),factor=speed?next/speed:0;g.vx*=factor;g.vz*=factor;g.wx=(g.wx||0)*factor;g.wz=(g.wz||0)*factor;
        // Contact slip does not resist twist around the floor normal. Rubber
        // deformation supplies this separate torsional friction on carpet.
        g.wy=(g.wy||0)*Math.exp(-step*3.5);if(Math.abs(g.wy)<.02)g.wy=0;}
      g.rx=(g.rx||0)+(g.wx||0)*step;g.ry=(g.ry||0)+(g.wy||0)*step;g.rz=(g.rz||0)+(g.wz||0)*step;g.spin=Math.hypot(g.rx,g.rz);
    }
  }
  if(!preview)updateHatchPanels(s,dt,acquiring);
}
