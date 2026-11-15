// Clockwise screen angle from an upward arrow; the reference is the current
// camera's horizontal viewing direction, including smooth camera transitions.
export function targetBearing(robot,anchor,cameraHeading){
 if(!anchor||![robot.x,robot.z,anchor.x,anchor.z,cameraHeading].every(Number.isFinite))return null;
 const dx=anchor.x-robot.x,dz=anchor.z-robot.z;if(Math.hypot(dx,dz)<.02)return null;
 const sin=Math.sin(cameraHeading),cos=Math.cos(cameraHeading);
 return Math.atan2(-cos*dx+sin*dz,sin*dx+cos*dz)*180/Math.PI;
}
import {frozen,nearestPort,portAnchor} from './engine.js';
export function bearingTarget(state){
 if(frozen(state)||state.robot.climb)return null;
 if(state.assist){if(['station','climb','buddy'].includes(state.assist.type))return null;const p=state.ports.find(p=>p.id===state.assist.portId);return p?portAnchor(p,state.robot.held||state.assist.kind):null;}
 return state.robot.held?nearestPort(state)?.anchor||null:null;
}
// Called after the field render, with the very same interpolated robot pose
// and newly rendered camera heading. Cache DOM references and changed values
// so smooth bearing updates do not require rebuilding the rest of the HUD.
export function createTargetIndicator(arrow,distance){
 const svg=arrow.querySelector('svg');let lastTransform,lastDistance;
 return {update(state,cameraHeading){
  const anchor=bearingTarget(state),angle=targetBearing(state.robot,anchor,cameraHeading),hidden=angle===null;
  if(arrow.hidden!==hidden)arrow.hidden=hidden;
  if(!hidden){const transform=`rotate(${angle}deg)`;if(transform!==lastTransform){svg.style.transform=transform;lastTransform=transform;}}
  const text=anchor?Math.hypot(anchor.x-state.robot.x,anchor.z-state.robot.z).toFixed(1)+' M':'';
  if(text!==lastDistance){distance.textContent=text;lastDistance=text;}
 }};
}
