const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function stop(robot){robot.vx=0;robot.vz=0;robot.driveVelocity=0;}
function rotate(robot,heading,limit,dt,canRotate,responseScale=1){
  const error=wrap(heading-robot.heading);
  robot.omega=clamp(error*5*responseScale,-limit,limit);
  const step=clamp(robot.omega*dt,-Math.abs(error),Math.abs(error));
  const next=wrap(robot.heading+step);
  if(canRotate(next))robot.heading=next;else robot.omega=0;
  return Math.abs(wrap(heading-robot.heading));
}
// Translate and turn together. A locked reverse choice prevents direction flips.
function navigateAlignment(robot,profile,assist,goal,turnScale,dt,move,timeScale=1,canRotate=()=>true){
  const rate=1/clamp(timeScale,.5,2);
  const dx=goal.x-robot.x,dz=goal.z-robot.z,distance=Math.hypot(dx,dz),turn=profile.turn*turnScale*rate;
  if(!assist.navigationStage){
    assist.navigationStage='travel';
    const forward=Math.atan2(dx,dz),reverse=wrap(forward+Math.PI);
    const cost=heading=>Math.abs(wrap(heading-robot.heading))+Math.abs(wrap(goal.heading-heading));
    assist.reverse=cost(reverse)+.001<cost(forward);
  }
  if(assist.navigationStage==='done'){stop(robot);robot.omega=0;return true;}
  if(assist.navigationStage==='face'||distance<.045){
    assist.navigationStage='face';stop(robot);
    if(rotate(robot,goal.heading,turn,dt,canRotate,profile.drive==='swerve'?rate:1)<.035){assist.navigationStage='done';robot.omega=0;return true;}
    return false;
  }
  if(profile.drive==='swerve'){
    const error=rotate(robot,goal.heading,turn,dt,canRotate,rate);
    // Give orientation time to finish during translation, before reaching the port.
    const speed=Math.min(1.3*rate,distance*4*rate,Math.abs(error)>.10?distance*turn/Math.abs(error)*.7:1.3*rate);
    robot.vx=dx/distance*speed;robot.vz=dz/distance*speed;move(robot.vx,robot.vz,dt);return false;
  }
  const bearing=wrap(Math.atan2(dx,dz)+(assist.reverse?Math.PI:0));
  const error=rotate(robot,bearing,turn,dt,canRotate);
  // When a riser blocks the pivot, a tank can still creep away at its
  // current heading while that heading has a component toward the clearance goal.
  const steering=assist.stagingGoal&&assist.clearanceGoal&&robot.omega===0&&error>.40?
    Math.max(0,Math.cos(error))*.6:Math.max(0,1-error/.40);
  const speed=Math.min(1.15,distance*3)*rate*steering*(assist.reverse?-1:1);
  robot.vx=Math.sin(robot.heading)*speed;robot.vz=Math.cos(robot.heading)*speed;robot.driveVelocity=speed;
  move(robot.vx,robot.vz,dt);return false;
}
// Use remaining translation/heading error, rather than elapsed time, so a
// blocked approach cannot fill the driver's bar just by waiting.
export function stepAlignment(robot,profile,assist,goal,turnScale,dt,move,timeScale=1,canRotate=()=>true){
 const goalKey=[goal.x,goal.z,goal.heading].join(','),remaining=()=>Math.hypot(goal.x-robot.x,goal.z-robot.z)+.35*Math.abs(wrap(goal.heading-robot.heading));
 if(assist.navigationGoal!==goalKey){assist.navigationGoal=goalKey;assist.navigationWork=Math.max(.001,remaining());assist.navigationProgress=0;}
 const done=navigateAlignment(robot,profile,assist,goal,turnScale,dt,move,timeScale,canRotate);
 assist.navigationProgress=done?1:Math.max(assist.navigationProgress,clamp(1-remaining()/assist.navigationWork,0,.99));return done;
}
