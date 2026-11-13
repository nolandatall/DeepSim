import {footprint,terrainHeight,ROBOT_HALF_WIDTH,ROBOT_HALF_LENGTH,ROBOT_CONTACT_MARGIN} from './hab.js';
export const canStartL2=p=>!!p.hab2Drop;
export function legalStart(p,alliance,pose,level=1){
  if(![1,2].includes(level)||level===2&&!canStartL2(p))return false;
  const side=alliance==='red'?-1:1;
  if(!['x','z','heading'].every(k=>Number.isFinite(pose[k])))return false;
  // Include the rounded bumper bevel used by undersideSupport. A tiny seam
  // clearance keeps a valid L1 start from touching the taller deck at x=7.
  const hull=footprint(pose.x,pose.z,pose.heading,ROBOT_HALF_WIDTH+ROBOT_CONTACT_MARGIN,ROBOT_HALF_LENGTH+ROBOT_CONTACT_MARGIN);
  if(hull.some(q=>side*q.x<5.80||side*q.x>8.20||Math.abs(q.z)>1.625))return false;
  if(level===1&&hull.some(q=>side*q.x>=7-.005))return false;
  if(level===2&&hull.some(q=>Math.abs(q.z)<.61+.005))return false;
  const wheels=footprint(pose.x,pose.z,pose.heading,.29,.34);
  const elevation=level===1?.08:.23;
  if(wheels.some(q=>Math.abs(terrainHeight(q.x,q.z)-elevation)>.002))return false;
  // Two practice partners occupy the outer level-one lanes.
  if(p.buddyCapacity&&(Math.abs(pose.z)>.20||level!==1))return false;
  return true;
}
export function defaultStart(p,alliance,level=1,lane=-1){
  const side=alliance==='red'?-1:1;
  level=level===2&&canStartL2(p)?2:1;
  return {x:side*(level===2?7.53:6.46),z:p.buddyCapacity?0:lane*(level===2?1.12:1.10),heading:-side*Math.PI/2,level};
}
export function resolveStart(p,alliance,options={}){
  const level=options.startingLevel===2&&canStartL2(p)?2:1;
  const pose=options.startPose;
  return pose&&legalStart(p,alliance,pose,level)?{...pose,level}:defaultStart(p,alliance,level);
}
