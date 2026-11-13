export const ROBOT_HALF_WIDTH=.43,ROBOT_HALF_LENGTH=.49;
export function terrainHeight(x,z){
  const ax=Math.abs(x),az=Math.abs(z);if(az>1.625||ax<5.80)return 0;
  if(ax<6.09)return (ax-5.80)/.29*.08;if(ax<7)return .08;return az<.61?.56:.23;
}
export function footprint(x,z,heading,hw=ROBOT_HALF_WIDTH,hl=ROBOT_HALF_LENGTH){
  const sin=Math.sin(heading),cos=Math.cos(heading),points=[];
  for(const lx of [-hw,0,hw])for(const lz of [-hl,0,hl])points.push({x:x+lx*cos+lz*sin,z:z-lx*sin+lz*cos});
  return points;
}
export const supportHeight=(x,z,h)=>Math.max(...footprint(x,z,h).map(p=>terrainHeight(p.x,p.z)));
export function platformLevel(robot,alliance){
  const side=alliance==='red'?-1:1,points=footprint(robot.x,robot.z,robot.heading);
  if(robot.climb||points.some(p=>side*p.x<5.80||Math.abs(p.z)>1.625))return 0;
  if(points.every(p=>side*p.x>=7&&Math.abs(p.z)<=.61)&&robot.y>=.555&&robot.y<.60)return 3;
  if(points.every(p=>side*p.x>=7&&Math.abs(p.z)>.61)&&robot.y>=.225&&robot.y<.27)return 2;
  if(points.every(p=>side*p.x<=7)&&robot.y>=supportHeight(robot.x,robot.z,robot.heading)-.005&&robot.y<.13)return 1;
  return 0;
}
export function feetFor(robot){
  return [-.26,.26].flatMap(x=>[-.30,.30].map(z=>({x,z,y:terrainHeight(robot.x+x*Math.cos(robot.heading)+z*Math.sin(robot.heading),robot.z-x*Math.sin(robot.heading)+z*Math.cos(robot.heading))+.018})));
}
const approach=(a,b,amount)=>a+Math.max(-amount,Math.min(amount,b-a));
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export function advanceClimb(robot,climb,dt){
  climb.time+=dt;climb.stageTime=(climb.stageTime||0)+dt;
  const side=Math.sign(climb.targetX),clearance=climb.targetY+.12;
  if(climb.stage==='prepare'){return;}
  if(climb.stage==='lift'){
    const t=smooth(climb.stageTime/(climb.buddy?1.9:1.3));robot.y=climb.fromY+(clearance-climb.fromY)*t;
    const angle=Math.atan2(Math.sin(climb.heading-climb.fromHeading),Math.cos(climb.heading-climb.fromHeading));robot.heading=climb.fromHeading+angle*t;
    if(t>=1){climb.stage='traverse';climb.stageTime=0;}
  }else if(climb.stage==='traverse'){
    const nextX=approach(robot.x,climb.targetX,(climb.buddy?.58:.78)*dt);let clear=true;
    for(const foot of climb.feet){
      const fx=robot.x+foot.x*Math.cos(robot.heading)+foot.z*Math.sin(robot.heading),fz=robot.z-foot.x*Math.sin(robot.heading)+foot.z*Math.cos(robot.heading);
      const target=Math.max(terrainHeight(fx,fz),terrainHeight(fx+side*.30,fz))+.025;
      foot.y=approach(foot.y,target,2*dt);
      const nx=nextX+foot.x*Math.cos(robot.heading)+foot.z*Math.sin(robot.heading);
      if(foot.y<terrainHeight(nx,fz)+.018)clear=false;
    }
    if(clear)robot.x=nextX;robot.y=clearance;
    if(Math.abs(robot.x-climb.targetX)<.001){climb.stage='land';climb.stageTime=0;}
  }else if(climb.stage==='land'){
    robot.y=approach(robot.y,climb.targetY,.30*dt);
    if(Math.abs(robot.y-climb.targetY)<.001){climb.stage='retract';climb.stageTime=0;}
  }else if(climb.stage==='retract'){
    for(const foot of climb.feet)foot.y=approach(foot.y,robot.y+.18,dt);
    if(climb.stageTime>.5){robot.y=climb.targetY;robot.x=climb.targetX;return true;}
  }
  if(climb.stage==='land')for(const foot of climb.feet){const fx=robot.x+foot.x*Math.cos(robot.heading)+foot.z*Math.sin(robot.heading),fz=robot.z-foot.x*Math.sin(robot.heading)+foot.z*Math.cos(robot.heading);foot.y=Math.max(terrainHeight(fx,fz)+.018,Math.min(foot.y,robot.y+.17));}
  return false;
}

// The drive contacts are inside the bumpers; body pitch follows the support plane.
export function canTraverse(from,to){
  const before=footprint(from.x,from.z,from.heading),after=footprint(to.x,to.z,to.heading);
  return after.every((q,i)=>terrainHeight(q.x,q.z)-terrainHeight(before[i].x,before[i].z)<=.10);
}
export function groundPose(robot,dt){
  const samples=footprint(robot.x,robot.z,robot.heading,.29,.34);
  const front=samples.filter((_,i)=>i%3===2),back=samples.filter((_,i)=>i%3===0);
  const left=samples.slice(0,3),right=samples.slice(6,9);
  const average=points=>points.reduce((sum,q)=>sum+terrainHeight(q.x,q.z),0)/points.length;
  const targetY=(average(front)+average(back))/2;
  const pitch=Math.max(-.32,Math.min(.32,-Math.atan2(average(front)-average(back),.68)));
  const roll=Math.max(-.25,Math.min(.25,Math.atan2(average(right)-average(left),.58)));
  robot.pitch=(robot.pitch||0)+(pitch-(robot.pitch||0))*(1-Math.exp(-dt*22));
  robot.roll=(robot.roll||0)+(roll-(robot.roll||0))*(1-Math.exp(-dt*22));
  if(targetY>=robot.y){robot.y=targetY;robot.vy=0;}
  else {robot.vy=(robot.vy||0)-9.81*dt;robot.y=Math.max(targetY,robot.y+robot.vy*dt);if(robot.y===targetY)robot.vy=0;}
}
