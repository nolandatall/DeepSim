export const DRIVER_CAMERAS=['follow','stable','robot'];
export const DRIVER_CAMERA_LABELS={follow:'Follow',stable:'Stable follow',robot:'Robot camera'};
export function effectiveCamera(s,screen='game',selected='follow'){
  if(screen!=='game')return 'overview';
  if(s.mode==='match'&&s.phase==='sandstorm')return 'robot';
  return DRIVER_CAMERAS.includes(selected)?selected:'follow';
}
export function firstPersonPose(r){
  const sin=Math.sin(r.heading),cos=Math.cos(r.heading),height=r.y+r.lift+.32;
  return {position:{x:r.x+sin*.08,y:height,z:r.z+cos*.08},target:{x:r.x+sin*6,y:height-.18,z:r.z+cos*6}};
}
// Ordinary Follow always tracks the robot's orientation, including while scoring.
export function followPose(r){
 return {position:{x:r.x-Math.sin(r.heading)*3.6,y:r.y+2.7,z:r.z-Math.cos(r.heading)*3.6},target:{x:r.x+Math.sin(r.heading)*.8,y:r.y+.45,z:r.z+Math.cos(r.heading)*.8}};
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
 let side=0,yaw=null,alliance=null;
 const reset=()=>{side=0;yaw=null;alliance=null;};
 return {reset,pose(s,dt=1/60){
  if(alliance!==s.alliance){reset();alliance=s.alliance;}
  const r=s.robot;
  if(!side)side=Math.sign(r.x)||(s.alliance==='red'?-1:1);
  else if(r.x>.30)side=1;else if(r.x<-.30)side=-1;
  // Driving past scoring structures never changes this viewing direction.
  const targetYaw=Math.atan2(-side*4.05,1.89),radius=Math.hypot(4.05,1.89);
  if(yaw===null)yaw=targetYaw;
  else{const error=Math.atan2(Math.sin(targetYaw-yaw),Math.cos(targetYaw-yaw));yaw+=error*(1-Math.exp(-Math.max(0,Math.min(.1,dt))*12));}
  const error=Math.atan2(Math.sin(targetYaw-yaw),Math.cos(targetYaw-yaw)),turning=Math.abs(error)>.001;
  if(!turning)yaw=targetYaw;
  const x=Math.sin(yaw)*radius,z=Math.cos(yaw)*radius;
  return {position:{x:r.x+x,y:r.y+4.05,z:r.z+z},target:{x:r.x-x/9,y:r.y+.25,z:r.z},facing:side<0?'red':'blue',turning};
 }};
}

const angleWrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const SCORING_CAMERA_MAX_TURN=Math.PI/6;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),ease=t=>t*t*(3-2*t);
// A scoring request is explicit intent, never a proximity/selection change.
function scoringRequest(s){
 const source=s.assist?.portId?s.assist:s.action?.type==='shoot'?s.action:(s.flights||[]).find(f=>f.physics==='ship'&&!f.fromLoose&&f.time<.12);
 if(!source)return null;const port=s.ports?.find(p=>p.id===source.portId);if(!port)return null;
 const kind=source.kind||(source.physics==='ship'?'cargo':s.robot.held||s.selectedPiece||'cargo');
 const inboard=-Math.sign(port.z),rocket=port.structure==='rocket',anchor=rocket&&kind==='cargo'?{x:Math.sign(port.x)*2.44,y:.70+(port.level-1)*.71,z:Math.sign(port.z)*3.55+inboard*.52,nx:0,nz:inboard}:{x:port.x,y:kind==='cargo'?1.04:rocket?.48+(port.level-1)*.71:.48,z:port.z,nx:port.nx,nz:port.nz};
 return {key:port.id+':'+kind,portId:port.id,structure:port.structure,kind,anchor,rocketView:rocket?{x:Math.sign(port.x)*2.44,z:Math.sign(port.z)*3.55,anchor}:null};
}
export function createScoringCamera(){
 let active=null,yaw=null,focus=null,transition=null,away=0,lastElapsed=null;
 const reset=()=>{active=null;yaw=null;focus=null;transition=null;away=0;lastElapsed=null;};
 return {reset,adjust(s,base,dt=1/60){
  const r=s.robot,step=clamp(dt,0,.1),elapsed=s.elapsed;
  if(Number.isFinite(elapsed)&&lastElapsed!==null&&elapsed<lastElapsed-.25)reset();
  if(Number.isFinite(elapsed))lastElapsed=elapsed;
  const radius=Math.hypot(base.position.x-r.x,base.position.z-r.z),baseYaw=Math.atan2(base.position.x-r.x,base.position.z-r.z),baseFocus={x:base.target.x-r.x,y:base.target.y-r.y,z:base.target.z-r.z};
  const request=scoringRequest(s);
  if(request&&(request.key!==active?.key||active?.phase==='leaving')){
   const normal=Math.atan2(request.anchor.nx,request.anchor.nz),cone=Math.PI/4;
   const desired=normal+clamp(angleWrap(baseYaw-normal),-cone,cone),bounded=baseYaw+clamp(angleWrap(desired-baseYaw),-SCORING_CAMERA_MAX_TURN,SCORING_CAMERA_MAX_TURN),fromYaw=yaw??baseYaw,goal=fromYaw+clamp(angleWrap(bounded-fromYaw),-SCORING_CAMERA_MAX_TURN,SCORING_CAMERA_MAX_TURN);
   const correction=angleWrap(goal-baseYaw),cos=Math.cos(correction),sin=Math.sin(correction);
   // Rotate camera and horizontal focus together: the 30-degree limit also
   // bounds the actual viewing/drive direction, not just the orbit position.
   active={...request,goalYaw:goal,goalFocus:{x:baseFocus.x*cos+baseFocus.z*sin,y:(.25+request.anchor.y-r.y)/2,z:-baseFocus.x*sin+baseFocus.z*cos},phase:'entering'};
   transition={time:0,duration:.7,fromYaw:yaw??baseYaw,fromFocus:focus?{...focus}:{...baseFocus}};away=0;
  }
  if(!active)return {...base,turning:false,rocketView:null,scoringTarget:null};
  const requested=request?.key===active.key;
  if(active.phase!=='leaving'){
   if(!requested&&Math.hypot(r.x-active.anchor.x,r.z-active.anchor.z)>2.4)away+=step;else away=0;
   if(away>=.55){active.phase='leaving';transition={time:0,duration:.85,fromYaw:yaw??baseYaw,fromFocus:focus?{...focus}:{...baseFocus}};}
  }
  const leaving=active.phase==='leaving',goalYaw=leaving?baseYaw:active.goalYaw,goalFocus=leaving?baseFocus:active.goalFocus;
  if(transition){transition.time=Math.min(transition.duration,transition.time+step);const t=ease(transition.time/transition.duration);
   yaw=transition.fromYaw+angleWrap(goalYaw-transition.fromYaw)*t;focus={x:transition.fromFocus.x+(goalFocus.x-transition.fromFocus.x)*t,y:transition.fromFocus.y+(goalFocus.y-transition.fromFocus.y)*t,z:transition.fromFocus.z+(goalFocus.z-transition.fromFocus.z)*t};
   if(transition.time>=transition.duration){transition=null;if(leaving){reset();return {...base,turning:false,rocketView:null,scoringTarget:null};}active.phase='held';}
  }else{yaw=goalYaw;focus={...goalFocus};}
  return {...base,position:{x:r.x+Math.sin(yaw)*radius,y:base.position.y,z:r.z+Math.cos(yaw)*radius},target:{x:r.x+focus.x,y:r.y+focus.y,z:r.z+focus.z},turning:!!transition||away>0,rocketView:active.rocketView,scoringTarget:{portId:active.portId,kind:active.kind,structure:active.structure,phase:active.phase}};
 }};
}
// Fade only after a real obstruction; a short clear delay prevents flashing
// when an edge repeatedly grazes the line of sight.
export function advanceCameraFade(state,blocked,dt){
 const step=clamp(dt,0,.1);state.clearTime=blocked?0:(state.clearTime??1)+step;
 const target=blocked||state.clearTime<.25?.22:1;
 state.fade=(state.fade??1)+(target-(state.fade??1))*(1-Math.exp(-step*14));
 const moving=Math.abs(target-state.fade)>.001;if(!moving)state.fade=target;
 return {opacity:state.fade,moving:moving||!blocked&&state.clearTime<.25};
}
// Keep a clearly front-facing scoring surface opaque. Grazing views still
// use fading: adjacent angled panels can hide an opening at those angles.
export function rocketScoringFaceVisible(view,camera,robot,center){
 if(!view||view.x!==center.x||view.z!==center.z)return false;
 const a=view.anchor,front=p=>(p.x-a.x)*a.nx+(p.z-a.z)*a.nz;
 return front(camera)>.25&&front(robot)>.15&&front(camera)/Math.max(.001,Math.hypot(camera.x-a.x,camera.z-a.z))>.60;
}
