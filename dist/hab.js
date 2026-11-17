import {HAB_RAMP_TRIANGLES,rampHeight} from './hab-ramps.js';
export const ROBOT_HALF_WIDTH=.43,ROBOT_HALF_LENGTH=.49,ROBOT_CONTACT_MARGIN=.014;
export function terrainHeight(x,z){
  const ax=Math.abs(x),az=Math.abs(z);if(az>1.915||ax<5.80)return 0;
  if(ax<7)return rampHeight(ax,z);if(az>1.625)return 0;return az<.61?.56:.23;
}
export function footprint(x,z,heading,hw=ROBOT_HALF_WIDTH,hl=ROBOT_HALF_LENGTH){
  const sin=Math.sin(heading),cos=Math.cos(heading),points=[];
  for(const lx of [-hw,0,hw])for(const lz of [-hl,0,hl])points.push({x:x+lx*cos+lz*sin,z:z-lx*sin+lz*cos});
  return points;
}
export const supportHeight=(x,z,h)=>Math.max(...footprint(x,z,h).map(p=>terrainHeight(p.x,p.z)));
export function crossedHabLine(robot,alliance){const side=alliance==='red'?-1:1;return footprint(robot.x,robot.z,robot.heading,ROBOT_HALF_WIDTH+ROBOT_CONTACT_MARGIN,ROBOT_HALF_LENGTH+ROBOT_CONTACT_MARGIN).every(q=>side*q.x<5.8);}
// Manual §5.3: bumper height and actual support determine HAB level, not
// the animation stage or whether the whole chassis is inside one deck rectangle.
export function platformLevel(robot,alliance){
  const side=alliance==='red'?-1:1,contacts=[];
  undersideSupport(robot,contacts);
  for(const foot of robot.climb?.feet||[]){
    const x=robot.x+foot.x*Math.cos(robot.heading)+foot.z*Math.sin(robot.heading),z=robot.z-foot.x*Math.sin(robot.heading)+foot.z*Math.cos(robot.heading),surface=terrainHeight(x,z);
    if(foot.y-.014<=surface+.02)contacts.push({height:Math.min(surface,foot.y-.014),hab:side*x>=5.80&&Math.abs(z)<=1.915});
  }
  if(side*robot.x<5.80||!contacts.length||contacts.some(c=>!c.hab))return 0;
  const bumperBottom=Math.min(...bodyContacts(robot,ROBOT_HALF_WIDTH+ROBOT_CONTACT_MARGIN,ROBOT_HALF_LENGTH+ROBOT_CONTACT_MARGIN).map(q=>q.y))+.026*Math.cos(robot.pitch||0)*Math.cos(robot.roll||0);
  const support=Math.min(...contacts.map(c=>c.height));
  for(const [level,height] of [[3,.56],[2,.23],[1,.08]])if(bumperBottom>=height-.003&&support>=height-.02)return level;
  return 0;
}
export function feetFor(robot){
  return [-.26,.26].flatMap(x=>[-.30,.30].map(z=>({x,z,y:terrainHeight(robot.x+x*Math.cos(robot.heading)+z*Math.sin(robot.heading),robot.z-x*Math.sin(robot.heading)+z*Math.cos(robot.heading))+.018})));
}
const approach=(a,b,amount)=>a+Math.max(-amount,Math.min(amount,b-a));
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export const CLIMB_HANDLING={solo:{liftSeconds:3,traverseSpeed:.38},buddy:{liftSeconds:4,traverseSpeed:.28}};
export function advanceClimb(robot,climb,dt){
  climb.time+=dt;climb.stageTime=(climb.stageTime||0)+dt;
  const side=Math.sign(climb.targetX),clearance=climb.targetY+.12,handling=CLIMB_HANDLING[climb.buddy?'buddy':'solo'];
  if(climb.stage==='prepare'){return;}
  if(climb.stage==='lift'){
    const t=smooth(climb.stageTime/handling.liftSeconds);robot.y=climb.fromY+(clearance-climb.fromY)*t;
    const angle=Math.atan2(Math.sin(climb.heading-climb.fromHeading),Math.cos(climb.heading-climb.fromHeading));robot.heading=climb.fromHeading+angle*t;
    if(t>=1){climb.stage='traverse';climb.stageTime=0;}
  }else if(climb.stage==='traverse'){
    const nextX=approach(robot.x,climb.targetX,handling.traverseSpeed*dt);let clear=true;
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

// Same YXZ transform as the renderer. Support includes the entire chassis base,
// so an average wheel height can never sink the underside into a HAB riser.
export function bodyContacts(robot,halfWidth=ROBOT_HALF_WIDTH,halfLength=ROBOT_HALF_LENGTH){
  const points=[],cp=Math.cos(robot.pitch||0),sp=Math.sin(robot.pitch||0),cr=Math.cos(robot.roll||0),sr=Math.sin(robot.roll||0),cy=Math.cos(robot.heading),sy=Math.sin(robot.heading);
  for(const lx of [-halfWidth,0,halfWidth])for(const lz of [-halfLength,0,halfLength]){
    const xx=lx*cr,yy=lx*sr,zz=lz,py=yy*cp-zz*sp,pz=yy*sp+zz*cp;
    points.push({x:robot.x+xx*cy+pz*sy,y:robot.y+py,z:robot.z-xx*sy+pz*cy,offsetY:py});
  }return points;
}
// Clip the tilted underside to each terrain patch. Every overlap vertex is a
// contact candidate, including HAB edges that pass between the nine old samples.
function clipToPatch(points,x0,x1,z0,z1){
  let polygon=points;
  for(const [axis,bound,sign] of [['x',x0,1],['x',x1,-1],['z',z0,1],['z',z1,-1]]){
    const output=[];
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i],b=polygon[(i+1)%polygon.length],insideA=sign*(a[axis]-bound)>=-1e-10,insideB=sign*(b[axis]-bound)>=-1e-10;
      if(insideA)output.push(a);
      if(insideA!==insideB){const t=(bound-a[axis])/(b[axis]-a[axis]);output.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,offsetY:a.offsetY+(b.offsetY-a.offsetY)*t});}
    }
    polygon=output;if(!polygon.length)break;
  }
  return polygon;
}
export function undersideSupport(robot,contacts=null){
  const samples=bodyContacts(robot,ROBOT_HALF_WIDTH+ROBOT_CONTACT_MARGIN,ROBOT_HALF_LENGTH+ROBOT_CONTACT_MARGIN),corners=[samples[0],samples[6],samples[8],samples[2]];
  let height=Math.max(0,...samples.map(q=>-q.offsetY));
  const contact=(surface,q,side=1)=>{if(contacts&&Math.abs(robot.y+q.offsetY-surface)<=.008)contacts.push({height:surface,hab:(robot.x<0?-1:1)===side&&q.x>=5.80&&Math.abs(q.z)<=1.915});};
  if(contacts)for(const q of samples)if(terrainHeight(q.x,q.z)===0&&Math.abs(q.y)<=.008)contacts.push({height:0,hab:false});
  for(const side of [-1,1]){
    const local=corners.map(q=>({...q,x:side*q.x}));
    if(Math.max(...local.map(q=>q.x))<5.8||Math.min(...local.map(q=>q.x))>8.4||Math.min(...local.map(q=>q.z))>1.915||Math.max(...local.map(q=>q.z))< -1.915)continue;
    const patches=[[6.09,7,-1.625,1.625,.08],[7,8.4,-1.625,-.61,.23],[7,8.4,-.61,.61,.56],[7,8.4,.61,1.625,.23]];
    for(const [x0,x1,z0,z1,y] of patches)for(const q of clipToPatch(local,x0,x1,z0,z1)){height=Math.max(height,y-q.offsetY);contact(y,q,side);}
    for(const tri of HAB_RAMP_TRIANGLES){
      let polygon=local;const [a,b,c]=tri,orientation=Math.sign((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]));
      for(let i=0;i<3&&polygon.length;i++){
        const u=tri[i],v=tri[(i+1)%3],signed=q=>orientation*((v[0]-u[0])*(q.z-u[2])-(v[2]-u[2])*(q.x-u[0])),out=[];
        for(let j=0;j<polygon.length;j++){const p=polygon[j],q=polygon[(j+1)%polygon.length],dp=signed(p),dq=signed(q);if(dp>=-1e-10)out.push(p);if((dp>=0)!==(dq>=0)){const t=dp/(dp-dq);out.push({x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t,offsetY:p.offsetY+(q.offsetY-p.offsetY)*t});}}
        polygon=out;
      }
      const det=(b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2]);
      for(const q of polygon){const u=((q.x-a[0])*(c[2]-a[2])-(c[0]-a[0])*(q.z-a[2]))/det,v=((b[0]-a[0])*(q.z-a[2])-(q.x-a[0])*(b[2]-a[2]))/det; const surface=a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);height=Math.max(height,surface-q.offsetY);contact(surface,q,side);}
    }
  }
  return height;
}
export function habDriveAllowed(s,to,from=s.robot){
  if(s.mode!=='match'||platformLevel(from,s.alliance)!==3)return true;
  const side=s.alliance==='red'?-1:1;
  return footprint(to.x,to.z,to.heading,ROBOT_HALF_WIDTH+ROBOT_CONTACT_MARGIN,ROBOT_HALF_LENGTH+ROBOT_CONTACT_MARGIN).every(q=>side*q.x>=7&&side*q.x<=8.20&&Math.abs(q.z)<.61);
}
export function canTraverse(from,to){
  const before=footprint(from.x,from.z,from.heading),after=footprint(to.x,to.z,to.heading),body=bodyContacts({...from,y:from.y||0});
  return undersideSupport({...to,pitch:from.pitch,roll:from.roll})<=(from.y||0)+.10&&after.every((q,i)=>terrainHeight(q.x,q.z)-terrainHeight(before[i].x,before[i].z)<=.10||body[i].y>=terrainHeight(q.x,q.z)-.012);
}
export function groundPose(robot,dt,{controlledDescent=false}={}){
  const oldPitch=robot.pitch||0,oldRoll=robot.roll||0;
  const samples=footprint(robot.x,robot.z,robot.heading,.29,.34);
  const front=samples.filter((_,i)=>i%3===2),back=samples.filter((_,i)=>i%3===0),left=samples.slice(0,3),right=samples.slice(6,9);
  const average=points=>points.reduce((sum,q)=>sum+terrainHeight(q.x,q.z),0)/points.length;
  const pitch=Math.max(-.70,Math.min(.70,-Math.atan2(average(front)-average(back),.68)));
  const roll=Math.max(-.65,Math.min(.65,Math.atan2(average(right)-average(left),.58)));
  robot.pitch=(robot.pitch||0)+(pitch-(robot.pitch||0))*(1-Math.exp(-dt*22));
  robot.roll=(robot.roll||0)+(roll-(robot.roll||0))*(1-Math.exp(-dt*22));
  if(Math.abs(robot.pitch)<1e-7)robot.pitch=0;if(Math.abs(robot.roll)<1e-7)robot.roll=0;
  let targetY=undersideSupport(robot);
  // Settling the chassis tilt must not lift it through the edge of a taller deck.
  if(targetY>robot.y+.10){const before=undersideSupport({...robot,pitch:oldPitch,roll:oldRoll});if(before<=robot.y+.10){robot.pitch=oldPitch;robot.roll=oldRoll;targetY=before;}}
  if(targetY>=robot.y){robot.y=targetY;robot.vy=0;}
  else{robot.vy=Math.max(controlledDescent?-.65:-Infinity,(robot.vy||0)-(controlledDescent?3:9.81)*dt);robot.y=Math.max(targetY,robot.y+robot.vy*dt);if(robot.y===targetY)robot.vy=0;}
}
