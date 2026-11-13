// Solid envelopes follow the chassis, elevator back and moving manipulator.
// The open intake remains available to the explicit pickup action.
export function robotCargoBoxes(r,p={maxLevel:3}){
 const lift=r.lift??.33,boxes=[{lo:-.444,hi:.444,z0:-.504,z1:.504,bottom:.025,top:.25}];
 const mast=p.model!=='fourbar'&&p.model!=='scoop',height=p.maxLevel>1?1.13:.72;
 if(mast){
  const extension=Math.max(0,lift+.14-(.14+height-.12));
  boxes.push({lo:-.25,hi:.25,z0:-.15,z1:.065,bottom:.205,top:.14+height+extension});
 }
 boxes.push({lo:-.20,hi:.20,z0:-.015,z1:.115,bottom:lift-.10,top:lift+.10});
 boxes.push({lo:-.29,hi:.29,z0:.13,z1:.465,bottom:lift-.13,top:lift+.15});
 return boxes;
}
export function robotCargoFrame(r){
 const h=r.heading,p=r.pitch||0,b=r.roll||0,ch=Math.cos(h),sh=Math.sin(h),cp=Math.cos(p),sp=Math.sin(p),cb=Math.cos(b),sb=Math.sin(b);
 // Columns of the model's YXZ rotation, matching poseRobot.
 const axes=[ch*cb+sh*sp*sb,cp*sb,-sh*cb+ch*sp*sb,-ch*sb+sh*sp*cb,cp*cb,sh*sb+ch*sp*cb,sh*cp,-sp,ch*cp];
 return {point(q){const x=q.x-r.x,y=q.y-r.y,z=q.z-r.z;return {x:x*axes[0]+y*axes[1]+z*axes[2],y:x*axes[3]+y*axes[4]+z*axes[5],z:x*axes[6]+y*axes[7]+z*axes[8]};},normal(x,y,z){return {x:x*axes[0]+y*axes[3]+z*axes[6],y:x*axes[1]+y*axes[4]+z*axes[7],z:x*axes[2]+y*axes[5]+z*axes[8]};}};
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function sphereBoxContact(c,b,radius){
 const bottom=b.bottom??0,px=clamp(c.x,b.lo,b.hi),py=clamp(c.y,bottom,b.top),pz=clamp(c.z,b.z0,b.z1);
 let nx=c.x-px,ny=c.y-py,nz=c.z-pz,d=Math.hypot(nx,ny,nz),depth=radius-d;
 if(depth<=0)return null;
 if(d<1e-8){
  const faces=[[c.x-b.lo,-1,0,0],[b.hi-c.x,1,0,0],[c.y-bottom,0,-1,0],[b.top-c.y,0,1,0],[c.z-b.z0,0,0,-1],[b.z1-c.z,0,0,1]];
  const f=faces.reduce((a,b)=>a[0]<b[0]?a:b);[d,nx,ny,nz]=f;depth=radius+d;
 }else{nx/=d;ny/=d;nz/=d;}
 return {nx,ny,nz,depth};
}
