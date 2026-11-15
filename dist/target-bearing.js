// Clockwise screen angle from an upward arrow; the reference is the current
// camera's horizontal viewing direction, including smooth camera transitions.
export function targetBearing(robot,anchor,cameraHeading){
 if(!anchor||![robot.x,robot.z,anchor.x,anchor.z,cameraHeading].every(Number.isFinite))return null;
 const dx=anchor.x-robot.x,dz=anchor.z-robot.z;if(Math.hypot(dx,dz)<.02)return null;
 const sin=Math.sin(cameraHeading),cos=Math.cos(cameraHeading);
 return Math.atan2(-cos*dx+sin*dz,sin*dx+cos*dz)*180/Math.PI;
}
