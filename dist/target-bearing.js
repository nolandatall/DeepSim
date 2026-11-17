// Clockwise screen angle from an upward arrow; the reference is the current
// camera's horizontal viewing direction, including smooth camera transitions.
export function targetBearing(robot,anchor,cameraHeading){
 if(!anchor||![robot.x,robot.z,anchor.x,anchor.z,cameraHeading].every(Number.isFinite))return null;
 const dx=anchor.x-robot.x,dz=anchor.z-robot.z;if(Math.hypot(dx,dz)<.02)return null;
 const sin=Math.sin(cameraHeading),cos=Math.cos(cameraHeading);
 return Math.atan2(-cos*dx+sin*dz,sin*dx+cos*dz)*180/Math.PI;
}
import {frozen,nearestPort,portAnchor,manualShipTarget} from './engine.js';
export function bearingTarget(state){
 if(frozen(state)||state.robot.climb)return null;
 if(state.assist){if(['station','climb','buddy'].includes(state.assist.type))return null;const p=state.ports.find(p=>p.id===state.assist.portId);return p?portAnchor(p,state.robot.held||state.assist.kind):null;}
 if(!state.robot.held)return null;const nearest=nearestPort(state);return (manualShipTarget(state,nearest)||nearest)?.anchor||null;
}
// Called after the field render, with the very same interpolated robot pose
// and newly rendered camera heading. Cache DOM references and changed values
// so smooth bearing updates do not require rebuilding the rest of the HUD.
export function createTargetIndicator(arrow,distance){
 const svg=arrow.querySelector('svg');let lastTransform,lastDistance,lastAnchor=null,shownAngle=null,switchOffset=0;
 const wrap=angle=>((angle+180)%360+360)%360-180;
 return {update(state,cameraHeading,dt=1/60){
  const anchor=bearingTarget(state),angle=targetBearing(state.robot,anchor,cameraHeading),hidden=angle===null;
  if(arrow.hidden!==hidden)arrow.hidden=hidden;
  if(!hidden){
   const key=[anchor.x,anchor.y,anchor.z,anchor.nx,anchor.nz].join(',');
   // Normal diagonal driving and camera rotation remain frame-synchronized.
   // Only a change of bay gets a brief shortest-path turn instead of a snap.
   if(shownAngle!==null&&key!==lastAnchor)switchOffset=wrap(shownAngle-angle);
   switchOffset*=Math.exp(-28*Math.max(0,Math.min(.1,Number.isFinite(dt)?dt:1/60)));
   if(Math.abs(switchOffset)<.01)switchOffset=0;
   const desired=angle+switchOffset;
   shownAngle=shownAngle!==null&&Math.abs(desired-shownAngle)>180?shownAngle+wrap(desired-shownAngle):desired;
   lastAnchor=key;const transform=`rotate(${shownAngle}deg)`;if(transform!==lastTransform){svg.style.transform=transform;lastTransform=transform;}
  }else{lastAnchor=null;shownAngle=null;switchOffset=0;}
  const text=anchor?Math.hypot(anchor.x-state.robot.x,anchor.z-state.robot.z).toFixed(1)+' M':'';
  if(text!==lastDistance){distance.textContent=text;lastDistance=text;}
 }};
}
