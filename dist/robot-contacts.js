// Upright rigid chassis in the X/Z plane. Positive yaw is rotation about Y,
// matching Three.js: contact velocity is (omega * rz, -omega * rx).
const W=.445,L=.505;
const dot=(a,b)=>a.x*b.x+a.z*b.z;
const cross=(a,b)=>a.z*b.x-a.x*b.z;
const axes=r=>[{x:Math.cos(r.heading),z:-Math.sin(r.heading)},{x:Math.sin(r.heading),z:Math.cos(r.heading)}];
const vertices=r=>{const [u,v]=axes(r);return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z])=>({x:r.x+x*W*u.x+z*L*v.x,z:r.z+x*W*u.z+z*L*v.z}));};
function contactPoint(a,b){
 // Clip the intersecting bumper faces. The overlap centroid locates a centered
 // face contact or a genuine offset/corner contact, without choosing an arbitrary
 // support corner (which would add spurious spin to a head-on collision).
 let poly=vertices(a);const bb=axes(b);
 for(let k=0;k<2;k++)for(const sign of [-1,1]){
  const axis={x:bb[k].x*sign,z:bb[k].z*sign},limit=k?L:W,out=[];
  const distance=q=>limit-((q.x-b.x)*axis.x+(q.z-b.z)*axis.z);
  for(let i=0;i<poly.length;i++){
   const p=poly[i],q=poly[(i+1)%poly.length],dp=distance(p),dq=distance(q);
   if(dp>=-1e-10)out.push(p);
   if((dp>=0)!==(dq>=0)){const t=dp/(dp-dq);out.push({x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t});}
  }
  poly=out;
 }
 let area=0,x=0,z=0;
 for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length],c=p.x*q.z-q.x*p.z;area+=c;x+=(p.x+q.x)*c;z+=(p.z+q.z)*c;}
 if(Math.abs(area)>1e-12)return {x:x/(3*area),z:z/(3*area)};
 return {x:(a.x+b.x)/2,z:(a.z+b.z)/2};
}
function bumperAxis(a,b,clearance=0,checkHeight=true){
 if(Math.abs(a.x-b.x)>1.35||Math.abs(a.z-b.z)>1.35)return null;
 if(checkHeight&&Math.abs(facingHeight(a,b)-facingHeight(b,a))>=.225)return null;
 const aa=axes(a),bb=axes(b),dx=b.x-a.x,dz=b.z-a.z;let depth=Infinity,normal;
 for(const n of [...aa,...bb]){
  const radius=q=>W*Math.abs(dot(n,q[0]))+L*Math.abs(dot(n,q[1]));
  const d=dx*n.x+dz*n.z,overlap=radius(aa)+radius(bb)+clearance-Math.abs(d);
  if(overlap<=0)return null;
  if(overlap<depth){depth=overlap;const sign=d<0?-1:1;normal={x:n.x*sign,z:n.z*sign};}
 }
 return {...normal,depth};
}
export function bumperContact(a,b){const axis=bumperAxis(a,b);return axis&&{...axis,point:contactPoint(a,b)};}
export const bumpersWithin=(a,b,clearance)=>!!bumperAxis(a,b,clearance);
function facingHeight(robot,other){
 if(!robot.pitch&&!robot.roll)return robot.y;
 const [across,forward]=axes(robot),delta={x:other.x-robot.x,z:other.z-robot.z};
 const x=Math.max(-W,Math.min(W,dot(delta,across))),z=Math.max(-L,Math.min(L,dot(delta,forward)));
 const pitch=robot.pitch||0,roll=robot.roll||0;
 return robot.y+x*Math.sin(roll)*Math.cos(pitch)-z*Math.sin(pitch);
}
export function bumpersNearContact(a,b,clearance){
 if(!bumperAxis(a,b,clearance,false))return false;
 return Math.abs(facingHeight(a,b)-facingHeight(b,a))<=.225+clearance;
}
export function bumpersSeparatedBy(a,b,meters){
 if(Math.hypot(a.x-b.x,a.z-b.z)<meters+2*W-1e-8||bumperAxis(a,b,0,false))return false;
 const first=vertices(a),second=vertices(b);
 let nearest=Infinity;
 for(const [corners,edges] of [[first,second],[second,first]])for(const point of corners){
  for(let i=0;i<edges.length;i++){
   const from=edges[i],to=edges[(i+1)%edges.length],dx=to.x-from.x,dz=to.z-from.z;
   const x=point.x-from.x,z=point.z-from.z;
   const t=Math.max(0,Math.min(1,(x*dx+z*dz)/(dx*dx+dz*dz)));
   nearest=Math.min(nearest,(x-t*dx)**2+(z-t*dz)**2);
  }
 }
 return Math.sqrt(nearest)+1e-8>=meters;
}
const chassisMass=r=>Math.max(35,Math.min(85,Number(r.massKg)||60));
export const robotMass=r=>chassisMass(r)+Math.max(0,Math.min(170,r.payloadMassKg||0));
export const robotInertia=r=>chassisMass(r)*(W*W+L*L)/3+Math.max(0,Number(r.payloadInertia)||0);
export const angularVelocity=r=>(r.omega||0)+(r.impactOmega||0);
function velocityAt(r,arm){const omega=angularVelocity(r);return {x:(r.vx||0)+omega*arm.z,z:(r.vz||0)-omega*arm.x};}
function impulse(r,arm,j,im,ii){r.vx=(r.vx||0)+j.x*im;r.vz=(r.vz||0)+j.z*im;r.impactOmega=(r.impactOmega||0)+cross(arm,j)*ii;}
function separatePair(a,b,c,aWeight,bWeight,canMove){
 let ia=aWeight,ib=bWeight;
 const total=ia+ib,amount=c.depth+1e-5;
 if(!total)return {ia,ib};
 const canA=d=>canMove(a,a.x-c.x*d,a.z-c.z*d),canB=d=>canMove(b,b.x+c.x*d,b.z+c.z*d);
 if(ia&&!canA(amount*ia/total))ia=0;
 if(ib&&!canB(amount*ib/total))ib=0;
 if(ia+ib){
  const da=amount*ia/(ia+ib),db=amount*ib/(ia+ib);
  if(ia&&canA(da)){a.x-=c.x*da;a.z-=c.z*da;}
  if(ib&&canB(db)){b.x+=c.x*db;b.z+=c.z*db;}
 }
 return {ia,ib};
}

// Presentation corrections need the same bumper geometry with no new impulse.
export function separateRobotBumpers(bodies,{canMove=()=>true,locked=()=>false}={}){
 for(let iteration=0;iteration<8;iteration++){
  let contact=false;
  for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
   const a=bodies[i],b=bodies[j],c=bumperAxis(a,b);
   if(!c)continue;
   contact=true;
   separatePair(a,b,c,locked(a)?0:1/robotMass(a),locked(b)?0:1/robotMass(b),canMove);
  }
  if(!contact)return true;
 }
 return false;
}
export function resolveRobotContacts(bodies,{canMove=()=>true,locked=()=>false,multiplayer=false,onContact}={}){
 for(let iteration=0;iteration<8;iteration++){
  let contact=false;
  for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
   const a=bodies[i],b=bodies[j],c=bumperContact(a,b);if(!c)continue;
   contact=true;
   if(iteration===0)onContact?.(i,j,c);
   const lockA=locked(a),lockB=locked(b),iia=lockA?0:1/robotInertia(a),iib=lockB?0:1/robotInertia(b);
   if(lockA&&lockB)continue;
   const {ia,ib}=separatePair(a,b,c,lockA?0:1/robotMass(a),lockB?0:1/robotMass(b),canMove);
   const ra={x:c.point.x-a.x,z:c.point.z-a.z},rb={x:c.point.x-b.x,z:c.point.z-b.z},n={x:c.x,z:c.z};
   const relative=()=>{const av=velocityAt(a,ra),bv=velocityAt(b,rb);return {x:bv.x-av.x,z:bv.z-av.z};};
   const massAlong=axis=>ia+ib+cross(ra,axis)**2*iia+cross(rb,axis)**2*iib;
   const speed=dot(relative(),n),denom=massAlong(n);if(speed>=0||denom<1e-12)continue;
   const normalImpulse=-(multiplayer?1.11:1.05)*speed/denom,jNormal={x:n.x*normalImpulse,z:n.z*normalImpulse};
   impulse(a,ra,{x:-jNormal.x,z:-jNormal.z},ia,iia);impulse(b,rb,jNormal,ib,iib);
   const t={x:-n.z,z:n.x},tDenom=massAlong(t);
   const grip=normalImpulse*(multiplayer?.22:.18);
   const friction=tDenom?Math.max(-grip,Math.min(grip,-dot(relative(),t)/tDenom)):0;
   const jt={x:t.x*friction,z:t.z*friction};impulse(a,ra,{x:-jt.x,z:-jt.z},ia,iia);impulse(b,rb,jt,ib,iib);
   if(multiplayer){if(ia)a.bumpCoast=.18;if(ib)b.bumpCoast=.18;}
   for(const r of [a,b])if('driveVelocity' in r)r.driveVelocity=r.vx*Math.sin(r.heading)+r.vz*Math.cos(r.heading);
  }
  if(!contact)return;
 }
}
// Collision spin has its own state: the turn controller cannot erase it on the
// next frame. Carpet/drivetrain resistance dissipates it independently of J/L.
export function stepImpactRotation(r,dt,canRotate=()=>true,{driven=false,passiveDamping=7}={}){
 const omega=r.impactOmega||0;if(!omega||dt<=0)return;
 if(Math.abs(omega)<=.002){r.impactOmega=0;return;}
 const damping=driven?28:passiveDamping,remaining=Math.max(.002,Math.abs(omega)*Math.exp(-damping*dt)),next=r.heading+Math.sign(omega)*(Math.abs(omega)-remaining)/damping;
 if(canRotate(next)){r.heading=Math.atan2(Math.sin(next),Math.cos(next));r.impactOmega=omega*Math.exp(-damping*dt);if(Math.abs(r.impactOmega)<.002)r.impactOmega=0;}
 else r.impactOmega=0;
}
