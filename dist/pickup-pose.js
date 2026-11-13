import * as THREE from './vendor/three.module.js';
import {terrainHeight} from './hab.js';
export function hatchPickupPose(start,end,endQuaternion,progress){
  const t=THREE.MathUtils.clamp(progress,0,1),position=new THREE.Vector3().lerpVectors(start,end,t),flat=new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI/2,0,0));
  // Translate up first; then rotate from a world-flat panel to the actual grip.
  const turn=THREE.MathUtils.smoothstep(t,.22,1),quaternion=flat.slerp(endQuaternion,turn),normal=new THREE.Vector3(0,0,1).applyQuaternion(quaternion);
  const extent=.2413*Math.sqrt(Math.max(0,1-normal.y*normal.y))+.007;
  position.y=Math.max(position.y,terrainHeight(position.x,position.z)+extent+.008);
  return {position,quaternion};
}
