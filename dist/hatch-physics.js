import {terrainHeight} from './hab.js';
const R=.2413,EPS=.0001,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function rebound(g,nx,nz,depth){
  g.x+=nx*(depth+EPS);g.z+=nz*(depth+EPS);
  const inward=g.vx*nx+g.vz*nz;
  if(inward<0){const impulse=-(1+.38)*inward;g.vx+=impulse*nx;g.vz+=impulse*nz;}
}
function rocketContact(g,x,z){
  if(g.y>3.15)return;
  // A loose panel cannot attach or pass through a rocket opening. Include the
  // wider plinth at floor height and the tapered canopy above the body.
  const radius=g.y<.115?.63:g.y<=2.37?.525:Math.max(.015,.52*(3.15-g.y)/.78);
  const dx=g.x-x,dz=g.z-z,d=Math.hypot(dx,dz),limit=radius+R;
  if(d>=limit)return;
  const speed=Math.hypot(g.vx,g.vz);
  const nx=d>1e-8?dx/d:speed>1e-8?-g.vx/speed:1,nz=d>1e-8?dz/d:speed>1e-8?-g.vz/speed:0;
  rebound(g,nx,nz,limit-d);
  // The gap behind a rocket is too narrow for a flat panel. Keep the contact
  // outside both the rocket and guardrail instead of trapping it between them.
  const wall=4.115-R-.009;
  if(Math.abs(g.z)>wall){g.z=clamp(g.z,-wall,wall);g.x=x+Math.sign(g.x-x||-g.vx||1)*Math.sqrt(Math.max(0,(limit+EPS)**2-(g.z-z)**2));}
}
function shipContact(g){
  if(g.y>1.23)return;
  const px=clamp(g.x,-2.68,2.68),pz=clamp(g.z,-.71,.71),dx=g.x-px,dz=g.z-pz,d=Math.hypot(dx,dz);
  if(d>=R)return;
  if(d>1e-8){rebound(g,dx/d,dz/d,R-d);return;}
  const faces=[[g.x+2.68,-1,0],[2.68-g.x,1,0],[g.z+.71,0,-1],[.71-g.z,0,1]].sort((a,b)=>a[0]-b[0]);
  const [depth,nx,nz]=faces[0];rebound(g,nx,nz,R+depth);
}
export function updateHatchPanels(s,dt,acquiring=new Set([s.action?.pieceIndex])){
  const panels=s.pieces.filter((g,i)=>g.active&&g.kind==='hatch'&&!acquiring.has(i));
  const speed=Math.max(0,...panels.map(g=>Math.hypot(g.vx,g.vz)));
  const steps=Math.max(1,Math.ceil(dt*180),Math.ceil(dt*speed/(R*.45))),step=dt/steps;
  for(let sub=0;sub<steps;sub++)for(const g of panels){
    g.vy-=9.81*step;g.x+=g.vx*step;g.z+=g.vz*step;g.y+=g.vy*step;
    // Two passes resolve contact with a plinth and the adjacent guardrail.
    for(let pass=0;pass<2;pass++){
      for(const x of [-2.44,2.44])for(const z of [-3.55,3.55])rocketContact(g,x,z);
      shipContact(g);
      for(const [axis,limit] of [['x',8.23-R-.009],['z',4.115-R-.009]])if(Math.abs(g[axis])>limit){const n=-Math.sign(g[axis]);rebound(g,axis==='x'?n:0,axis==='z'?n:0,Math.abs(g[axis])-limit);}
    }
    const floor=.009+terrainHeight(g.x,g.z);
    if(g.y<floor){g.y=floor;g.vy=0;g.vx*=Math.exp(-step*5);g.vz*=Math.exp(-step*5);}
  }
}
