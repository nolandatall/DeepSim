const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function stop(robot){robot.vx=0;robot.vz=0;robot.driveVelocity=0;}
function rotate(robot,heading,limit,dt){
  const error=wrap(heading-robot.heading);
  robot.omega=clamp(error*5,-limit,limit);
  const step=clamp(robot.omega*dt,-Math.abs(error),Math.abs(error));
  robot.heading=wrap(robot.heading+step);
  return Math.abs(wrap(heading-robot.heading));
}
// Tank navigation locks its forward/reverse choice and stops before its final turn.
// Swerve corrects position independently from heading. Neither chases a waypoint
// after reaching it, which avoids the approach/facing oscillation and full spins.
export function stepAlignment(robot,profile,assist,goal,turnScale,dt,move){
  const dx=goal.x-robot.x,dz=goal.z-robot.z,distance=Math.hypot(dx,dz),turn=profile.turn*turnScale;
  if(!assist.navigationStage){
    if(distance<.075)assist.navigationStage='face';
    else{
      assist.navigationStage=profile.drive==='swerve'?'travel':'orient';
      const forward=Math.atan2(dx,dz),reverse=wrap(forward+Math.PI);
      const cost=heading=>Math.abs(wrap(heading-robot.heading))+Math.abs(wrap(goal.heading-heading));
      assist.reverse=cost(reverse)+.001<cost(forward);
    }
  }
  if(assist.navigationStage==='done'){stop(robot);robot.omega=0;return true;}
  if(assist.navigationStage==='face'||distance<.075){
    assist.navigationStage='face';stop(robot);
    if(rotate(robot,goal.heading,turn,dt)<.035){assist.navigationStage='done';robot.omega=0;return true;}
    return false;
  }
  if(profile.drive==='swerve'){
    rotate(robot,goal.heading,turn,dt);
    const speed=Math.min(.85,distance*3),vx=dx/distance*speed,vz=dz/distance*speed;
    robot.vx=vx;robot.vz=vz;move(vx,vz,dt);return false;
  }
  const bearing=wrap(Math.atan2(dx,dz)+(assist.reverse?Math.PI:0));
  const error=rotate(robot,bearing,turn,dt);
  if(assist.navigationStage==='orient'){
    stop(robot);if(error<.055)assist.navigationStage='travel';return false;
  }
  if(error>.18){assist.navigationStage='orient';stop(robot);return false;}
  const speed=Math.min(.85,distance*3)*(assist.reverse?-1:1);
  robot.vx=Math.sin(robot.heading)*speed;robot.vz=Math.cos(robot.heading)*speed;robot.driveVelocity=speed;
  move(robot.vx,robot.vz,dt);return false;
}
