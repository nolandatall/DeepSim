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
