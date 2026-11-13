export const DRIVER_CAMERAS=['follow','stable'];
export function effectiveCamera(s,screen='game',selected='follow'){
  if(screen!=='game')return 'overview';
  if(s.mode==='match'&&s.phase==='sandstorm')return 'robot';
  return DRIVER_CAMERAS.includes(selected)?selected:'follow';
}
export function firstPersonPose(r){
  const sin=Math.sin(r.heading),cos=Math.cos(r.heading),height=r.y+r.lift+.40;
  return {position:{x:r.x+sin*.24,y:height,z:r.z+cos*.24},target:{x:r.x+sin*6,y:height-.18,z:r.z+cos*6}};
}
// Conservative cylinder intersection along the camera-to-subject segment.
export function rocketOccludes(camera,subject,center){
  const dx=subject.x-camera.x,dz=subject.z-camera.z,len=dx*dx+dz*dz;if(len<1e-8)return false;
  const t=Math.max(0,Math.min(.97,((center.x-camera.x)*dx+(center.z-camera.z)*dz)/len));
  const y=camera.y+(subject.y-camera.y)*t;
  return t>.015&&y>-.05&&y<3.25&&Math.hypot(camera.x+dx*t-center.x,camera.z+dz*t-center.z)<.78;
}

// Fixed relative to the field half, independent of the robot's heading.
// Keep the previous facing near midfield so tiny position changes cannot flicker it.
export function createStableFollowCamera(){
 let side=0,shipSide=1,yaw=null,alliance=null;
 const reset=()=>{side=0;shipSide=1;yaw=null;alliance=null;};
 return {reset,pose(s,dt=1/60){
  if(alliance!==s.alliance){reset();alliance=s.alliance;}
  const r=s.robot;
  if(!side)side=Math.sign(r.x)||(s.alliance==='red'?-1:1);
  else if(r.x>.30)side=1;else if(r.x<-.30)side=-1;
  // Keep the existing view on the visible side. Only orbit toward the far
  // cargo-ship face when the robot approaches that scoring lane. Separate
  // enter/leave bounds keep the view from chattering around the lane edge.
  if(Math.abs(r.x)<3.8&&r.z<-.95&&r.z> -2.3)shipSide=-1;
  else if(Math.abs(r.x)>4.25||r.z>-.35||r.z< -2.8)shipSide=1;
  const targetYaw=Math.atan2(-side*4.05,shipSide*1.89),radius=Math.hypot(4.05,1.89);
  if(yaw===null)yaw=targetYaw;
  else{const error=Math.atan2(Math.sin(targetYaw-yaw),Math.cos(targetYaw-yaw));yaw+=error*(1-Math.exp(-Math.max(0,Math.min(.1,dt))*12));}
  const error=Math.atan2(Math.sin(targetYaw-yaw),Math.cos(targetYaw-yaw)),turning=Math.abs(error)>.001;
  if(!turning)yaw=targetYaw;
  const x=Math.sin(yaw)*radius,z=Math.cos(yaw)*radius;
  return {position:{x:r.x+x,y:r.y+4.05,z:r.z+z},target:{x:r.x-x/9,y:r.y+.25,z:r.z},facing:side<0?'red':'blue',turning};
 }};
}

const angleWrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
// Keep the camera on the outside of the scoring face, with a small side view
// of the robot. Proximity works with an empty intake too; heading alone never
// changes which hatch face a stable camera shows.
export function createRocketScoringCamera(){
 let active=null,face=1,yaw=null,weight=0;
 const reset=()=>{active=null;face=1;yaw=null;weight=0;};
 return {reset,adjust(s,base,dt=1/60){
  const r=s.robot,step=Math.max(0,Math.min(.1,dt)),alpha=1-Math.exp(-step*9);
  let near=false;
  if(active){const distance=Math.hypot(r.x-active.x,r.z-active.z);near=distance<2.05&&(r.z-active.z)*active.inboard>.18;}
  if(!near){let nearest=null,best=1.75;
   for(const x of [-2.44,2.44])for(const z of [-3.55,3.55]){const distance=Math.hypot(r.x-x,r.z-z),inboard=-Math.sign(z);if(distance<best&&(r.z-z)*inboard>.25){best=distance;nearest={x,z,inboard};}}
   if(nearest){if(!active||nearest.x!==active.x||nearest.z!==active.z)face=Math.sign(r.x-nearest.x)||1;active=nearest;near=true;}
  }
  const radius=Math.hypot(base.position.x-r.x,base.position.z-r.z),preferred=Math.atan2(base.position.x-r.x,base.position.z-r.z);
  if(!active)return {...base,turning:false,rocketView:null};
  const cargo=(r.held||s.selectedPiece)==='cargo',locked=s.ports?.find(p=>p.id===s.assist?.portId&&p.structure==='rocket');
  if(locked&&Math.hypot(locked.x-active.x,locked.z-active.z)<.8)face=Math.sign(locked.nx)||face;
  else if(r.x-active.x>.20)face=1;else if(r.x-active.x<-.20)face=-1;
  const nx=cargo?0:face*.8,nz=active.inboard*(cargo?1:.6),level=r.level||1;
  const anchor={x:active.x+(cargo?0:face*.44),y:(cargo?.70:.48)+(level-1)*.71,z:active.z+active.inboard*(cargo?.52:.33),nx,nz};
  const normalYaw=Math.atan2(nx,nz),limit=(cargo?35:45)*Math.PI/180,error=angleWrap(preferred-normalYaw);
  const goal=near?normalYaw+Math.max(-limit,Math.min(limit,error)):preferred;
  if(yaw===null)yaw=preferred;
  yaw+=angleWrap(goal-yaw)*alpha;weight+=(Number(near)-weight)*alpha;
  const moving=Math.abs(angleWrap(goal-yaw))>.001||Math.abs(Number(near)-weight)>.001;
  if(!moving){yaw=goal;weight=Number(near);if(!near){reset();return {...base,turning:false,rocketView:null};}}
  const focus={x:(r.x+anchor.x)/2,y:(r.y+.25+anchor.y)/2,z:(r.z+anchor.z)/2};
  return {...base,position:{x:r.x+Math.sin(yaw)*radius,y:base.position.y,z:r.z+Math.cos(yaw)*radius},target:{x:base.target.x+(focus.x-base.target.x)*weight,y:base.target.y+(focus.y-base.target.y)*weight,z:base.target.z+(focus.z-base.target.z)*weight},turning:moving,rocketView:weight>.01?{...active,anchor}:null};
 }};
}
// Once both camera and robot are outside the visible face, no part of the
// convex rocket shell can sit between them. Keep that rocket opaque instead
// of treating its own face-mounted target as an occluder.
export function rocketScoringFaceVisible(view,camera,robot,center){
 if(!view||view.x!==center.x||view.z!==center.z)return false;
 const a=view.anchor,front=p=>(p.x-a.x)*a.nx+(p.z-a.z)*a.nz;
 return front(camera)>.25&&front(robot)>.15;
}
