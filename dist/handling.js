const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const approach=(v,target,step)=>v+clamp(target-v,-step,step);
export function updateLift(robot,profile,target,dt){
  target=clamp(target,.10,2.45);robot.liftTarget=target;
  const distance=target-robot.lift,acceleration=2.4,maxSpeed=profile.liftSpeed;
  const targetVelocity=Math.sign(distance)*Math.min(maxSpeed,Math.sqrt(2*acceleration*Math.abs(distance)));
  robot.liftVelocity=approach(robot.liftVelocity||0,targetVelocity,acceleration*dt);
  const next=robot.lift+robot.liftVelocity*dt;
  if(Math.abs(distance)<.0008||(target-robot.lift)*(target-next)<=0){robot.lift=target;robot.liftVelocity=0;}
  else robot.lift=next;
}
export function updateDrive(robot,profile,input,speedScale,turnScale,acceleration,driveFrame,dt){
  const targetTurn=(input.turn||0)*profile.turn*turnScale;
  robot.omega=approach(robot.omega||0,targetTurn,(Math.abs(targetTurn)<.01?24:16)*turnScale*dt);
  robot.heading=Math.atan2(Math.sin(robot.heading+robot.omega*dt),Math.cos(robot.heading+robot.omega*dt));
  let forward=clamp(input.forward||0,-1,1),left=profile.drive==='swerve'?clamp(input.strafe||0,-1,1):0;
  const length=Math.max(1,Math.hypot(forward,left));forward/=length;left/=length;
  const speed=profile.speed*speedScale,braking=Math.abs(forward)+Math.abs(left)<.001?1.45:1;
  if(profile.drive==='tank'){
    const current=Number.isFinite(robot.driveVelocity)?robot.driveVelocity:robot.vx*Math.sin(robot.heading)+robot.vz*Math.cos(robot.heading);
    robot.driveVelocity=approach(current,forward*speed,acceleration*braking*dt);
    robot.vx=Math.sin(robot.heading)*robot.driveVelocity;robot.vz=Math.cos(robot.heading)*robot.driveVelocity;
  }else{
    const reference=driveFrame==='robot'?robot.heading:driveFrame==='camera'&&Number.isFinite(input.referenceHeading)?input.referenceHeading:Math.PI;
    const tx=(Math.sin(reference)*forward+Math.cos(reference)*left)*speed;
    const tz=(Math.cos(reference)*forward-Math.sin(reference)*left)*speed;
    const dx=tx-robot.vx,dz=tz-robot.vz,distance=Math.hypot(dx,dz),step=Math.min(distance,acceleration*braking*dt);
    if(distance>0){robot.vx+=dx/distance*step;robot.vz+=dz/distance*step;}
  }
}
