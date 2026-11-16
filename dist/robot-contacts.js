// Upright bumper OBBs. The narrow phase uses each robot's actual heading;
// chassis at different elevations do not collide across an empty vertical gap.
const W=.445,L=.505;
const axes=r=>[{x:Math.cos(r.heading),z:-Math.sin(r.heading)},{x:Math.sin(r.heading),z:Math.cos(r.heading)}];
export function bumperContact(a,b){
 if(Math.min(a.y+.25,b.y+.25)<=Math.max(a.y+.025,b.y+.025))return null;
 const aa=axes(a),bb=axes(b),dx=b.x-a.x,dz=b.z-a.z;let depth=Infinity,normal;
 for(const n of [...aa,...bb]){
  const radius=q=>W*Math.abs(n.x*q[0].x+n.z*q[0].z)+L*Math.abs(n.x*q[1].x+n.z*q[1].z);
  const d=dx*n.x+dz*n.z,overlap=radius(aa)+radius(bb)-Math.abs(d);
  if(overlap<=0)return null;
  if(overlap<depth){depth=overlap;const sign=d<0?-1:1;normal={x:n.x*sign,z:n.z*sign};}
 }
 return {...normal,depth};
}
export const robotMass=r=>Math.max(35,Math.min(85,Number(r.massKg)||60));
export function resolveRobotContacts(bodies,{canMove=()=>true,locked=()=>false}={}){
 for(let iteration=0;iteration<8;iteration++)for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
  const a=bodies[i],b=bodies[j],c=bumperContact(a,b);if(!c)continue;
  let ia=locked(a)?0:1/robotMass(a),ib=locked(b)?0:1/robotMass(b);
  const amount=c.depth+1e-5,total=ia+ib;if(!total)continue;
  let da=amount*ia/total,db=amount*ib/total;
  if(ia&&!canMove(a,a.x-c.x*da,a.z-c.z*da))ia=0;
  if(ib&&!canMove(b,b.x+c.x*db,b.z+c.z*db))ib=0;
  if(!(ia+ib))continue;
  da=amount*ia/(ia+ib);db=amount*ib/(ia+ib);
  if(ia&&canMove(a,a.x-c.x*da,a.z-c.z*da)){a.x-=c.x*da;a.z-=c.z*da;}
  if(ib&&canMove(b,b.x+c.x*db,b.z+c.z*db)){b.x+=c.x*db;b.z+=c.z*db;}
  const rvx=(b.vx||0)-(a.vx||0),rvz=(b.vz||0)-(a.vz||0),speed=rvx*c.x+rvz*c.z;
  if(speed>=0)continue;
  const impulse=-1.05*speed/(ia+ib),tx=-c.z,tz=c.x;
  const friction=Math.max(-impulse*.45,Math.min(impulse*.45,-(rvx*tx+rvz*tz)/(ia+ib)));
  a.vx=(a.vx||0)-(c.x*impulse+tx*friction)*ia;a.vz=(a.vz||0)-(c.z*impulse+tz*friction)*ia;
  b.vx=(b.vx||0)+(c.x*impulse+tx*friction)*ib;b.vz=(b.vz||0)+(c.z*impulse+tz*friction)*ib;
  // Keep tank throttle velocity in sync with the resolved chassis velocity.
  for(const r of [a,b])if('driveVelocity' in r)r.driveVelocity=r.vx*Math.sin(r.heading)+r.vz*Math.cos(r.heading);
 }
}
