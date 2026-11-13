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
