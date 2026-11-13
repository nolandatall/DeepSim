import {rocketWingContact} from './rocket-wings.js';
import {HAB_RAMP_TRIANGLES} from './hab-ramps.js';
import {advanceShipSpill} from './ship-spill.js';
import {depotRails} from './depots.js';
import {updateHatchPanels} from './hatch-physics.js';
const R=.1651,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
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
  const impulse=vn<0?-(1+(vn<-.30?e:0))*vn:0;
  g.vx+=impulse*nx;g.vy+=impulse*ny;g.vz+=impulse*nz;
  const cx=g.vx-surface.vx-R*((g.wy||0)*nz-(g.wz||0)*ny),cy=g.vy-surface.vy-R*((g.wz||0)*nx-(g.wx||0)*nz),cz=g.vz-surface.vz-R*((g.wx||0)*ny-(g.wy||0)*nx);
  const normal=cx*nx+cy*ny+cz*nz,tx=cx-normal*nx,ty=cy-normal*ny,tz=cz-normal*nz,tangent=Math.hypot(tx,ty,tz);
  const friction=Math.min(tangent/3.5,impulse*.55),factor=tangent>1e-8?-friction/tangent:0,fx=tx*factor,fy=ty*factor,fz=tz*factor;
  g.vx+=fx;g.vy+=fy;g.vz+=fz;
  g.wx=(g.wx||0)-(ny*fz-nz*fy)/(.4*R);g.wy=(g.wy||0)-(nz*fx-nx*fz)/(.4*R);g.wz=(g.wz||0)-(nx*fy-ny*fx)/(.4*R);
  if(ny>.6)g.grounded=true;
  return impulse;
}
function boxContact(g,b,dt,e=.42,transform=null,surface=null){
  const c=transform?transform.point(g):g;
  const px=clamp(c.x,b.lo,b.hi),py=clamp(c.y,b.bottom||0,b.top),pz=clamp(c.z,b.z0,b.z1);
  let dx=c.x-px,dy=c.y-py,dz=c.z-pz,d=Math.hypot(dx,dy,dz),depth=R-d;
  if(depth<=0)return;
  if(d<1e-8){
    const faces=[[c.x-b.lo,-1,0,0],[b.hi-c.x,1,0,0],[c.y-(b.bottom||0),0,-1,0],[b.top-c.y,0,1,0],[c.z-b.z0,0,0,-1],[b.z1-c.z,0,0,1]].sort((a,b)=>a[0]-b[0]);
    [d,dx,dy,dz]=faces[0];depth=R+d;
  }else{dx/=d;dy/=d;dz/=d;}
  const n=transform?transform.normal(dx,dy,dz):{x:dx,y:dy,z:dz};
  return contact(g,n.x,n.y,n.z,depth,e,dt,surface||undefined);
}
const X_LIMIT=8.23-R-.009,Z_LIMIT=4.115-R-.009;
function arenaWalls(g,dt){
  for(const axis of ['x','z']){const extent=axis==='x'?X_LIMIT:Z_LIMIT;if(Math.abs(g[axis])>extent){const n=-Math.sign(g[axis]),depth=Math.abs(g[axis])-extent;contact(g,axis==='x'?n:0,0,axis==='z'?n:0,depth,.42,dt);g[axis]=clamp(g[axis],-extent,extent);}}
}
function robotContact(g,r,dt){
  const sin=Math.sin(r.heading),cos=Math.cos(r.heading),dx=g.x-r.x,dz=g.z-r.z;
  const surface={vx:r.vx+(r.omega||0)*dz,vy:0,vz:r.vz-(r.omega||0)*dx};
  const transform={point:q=>({x:(q.x-r.x)*cos-(q.z-r.z)*sin,y:q.y-r.y,z:(q.x-r.x)*sin+(q.z-r.z)*cos}),normal:(x,y,z)=>({x:x*cos+z*sin,y,z:-x*sin+z*cos})};
  const j=boxContact(g,{lo:-.43,hi:.43,z0:-.49,z1:.49,bottom:.025,top:.175},dt,.26,transform,surface);
  // A trapped ball takes priority over a robot trying to compress it through a rail.
  const overflowX=g.x-clamp(g.x,-X_LIMIT,X_LIMIT),overflowZ=g.z-clamp(g.z,-Z_LIMIT,Z_LIMIT);
  if(overflowX||overflowZ){r.x-=overflowX;r.z-=overflowZ;if(overflowX&&r.vx*overflowX>0)r.vx=0;if(overflowZ&&r.vz*overflowZ>0)r.vz=0;r.driveVelocity=r.vx*Math.sin(r.heading)+r.vz*Math.cos(r.heading);arenaWalls(g,dt);}
  if(j){const massRatio=.27/55;r.vx-=j*dx/Math.max(.01,Math.hypot(dx,dz))*massRatio;r.vz-=j*dz/Math.max(.01,Math.hypot(dx,dz))*massRatio;}
}
function environment(g,dt){
  if(g.y<R)contact(g,0,1,0,R-g.y,.50,dt);
  for(const deck of decks)boxContact(g,deck,dt);
  for(const rail of depotRails)boxContact(g,rail,dt);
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
  boxContact(g,{lo:-2.68,hi:2.68,z0:-.71,z1:.71,top:1.22},dt);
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
function ballPairs(balls,dt){
  for(let i=0;i<balls.length;i++)for(let j=i+1;j<balls.length;j++){
    const a=balls[i],b=balls[j],dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,d=Math.hypot(dx,dy,dz);if(d>=2*R)continue;
    const nx=d>1e-8?dx/d:1,ny=d>1e-8?dy/d:0,nz=d>1e-8?dz/d:0,depth=(2*R-d+.00001)/2;
    a.x-=nx*depth;a.y-=ny*depth;a.z-=nz*depth;b.x+=nx*depth;b.y+=ny*depth;b.z+=nz*depth;
    const rel=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny+(b.vz-a.vz)*nz;
    if(rel<0){const impulse=-rel*.79;a.vx-=nx*impulse;a.vy-=ny*impulse;a.vz-=nz*impulse;b.vx+=nx*impulse;b.vy+=ny*impulse;b.vz+=nz*impulse;}
  }
}
function touchesRobot(g,r){
  const sin=Math.sin(r.heading),cos=Math.cos(r.heading),dx=g.x-r.x,dz=g.z-r.z;
  const x=dx*cos-dz*sin,z=dx*sin+dz*cos,y=g.y-r.y;
  return Math.hypot(x-clamp(x,-.43,.43),y-clamp(y,.025,.175),z-clamp(z,-.49,.49))<R+.015;
}
export function updateGamePieces(s,dt){
  for(const g of s.pieces)if(g.active&&g.release)advanceShipSpill(g,dt);
  // Sleep the staged pile until a robot, intake, or loose cargo disturbs it.
  const free=s.pieces.filter(g=>g.active&&g.kind==='cargo'&&!g.staged),robots=[s.robot,...(s.partners||[])];
  const wake=new Set(s.pieces.filter((g,i)=>g.active&&g.staged&&(
    robots.some(r=>touchesRobot(g,r))||s.action?.pieceIndex===i||
    free.some(b=>Math.hypot(b.x-g.x,b.y-g.y,b.z-g.z)<2*R+Math.hypot(b.vx,b.vy,b.vz)*dt)
  )).map(g=>g.depotId));
  for(const g of s.pieces)if(wake.has(g.depotId))g.staged=false;
  const balls=s.pieces.filter(g=>g.active&&!g.staged&&!g.release&&g.kind==='cargo'&&s.action?.pieceIndex!==s.pieces.indexOf(g)),steps=Math.max(1,Math.ceil(dt*180)),step=dt/steps;
  for(let sub=0;sub<steps;sub++){
    for(const g of balls){g.grounded=false;g.vy-=9.81*step;g.vx*=Math.exp(-step*.025);g.vz*=Math.exp(-step*.025);g.x+=g.vx*step;g.y+=g.vy*step;g.z+=g.vz*step;}
    for(let iteration=0;iteration<2;iteration++){
      for(const g of balls){environment(g,step);robotContact(g,s.robot,step);for(const partner of s.partners||[])robotContact(g,{...partner,vx:0,vz:0,omega:0},step);}
      ballPairs(balls,step);
      // Positional correction by robots or other cargo must never be the last
      // operation: reassert the static enclosure after every contact pass.
      for(const g of balls){environment(g,step);arenaWalls(g,step);}
    }
    for(const g of balls){
      if(g.grounded){const speed=Math.hypot(g.vx,g.vz),next=Math.max(0,speed-.70*step),factor=speed?next/speed:0;g.vx*=factor;g.vz*=factor;g.wx=(g.wx||0)*factor;g.wz=(g.wz||0)*factor;
        // Contact slip does not resist twist around the floor normal. Rubber
        // deformation supplies this separate torsional friction on carpet.
        g.wy=(g.wy||0)*Math.exp(-step*3.5);if(Math.abs(g.wy)<.02)g.wy=0;}
      g.rx=(g.rx||0)+(g.wx||0)*step;g.ry=(g.ry||0)+(g.wy||0)*step;g.rz=(g.rz||0)+(g.wz||0)*step;g.spin=Math.hypot(g.rx,g.rz);
    }
  }
  updateHatchPanels(s,dt);
}
