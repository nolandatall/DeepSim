import {updateLift,updateDrive} from './handling.js';
import {stepAlignment} from './alignment.js';
import {terrainHeight,supportHeight,platformLevel,feetFor,advanceClimb} from './hab.js';
import {makePartners,togglePartners,updatePartners,buddyBonus} from './buddy.js';
export {terrainHeight} from './hab.js';
export const FIELD={length:16.46,width:8.23};
export const CARGO_RADIUS=.1651;
export const PROFILES=[
  {id:'elevator',name:'Elevator Generalist',drive:'tank',maxLevel:3,climbLevel:3,speed:3.3,turn:2.3,liftSpeed:.85,floorCargo:true,color:'#19d8c0',description:'Six-wheel tank drive, elevator, and combined hatch/cargo intake. Reaches all three rocket levels.'},
  {id:'hatch',name:'Hatch Runner',drive:'tank',maxLevel:1,climbLevel:2,speed:4,turn:2.7,liftSpeed:1,color:'#ffbd3e',hatchOnly:true,description:'A quick tank-drive hatch specialist with a low manipulator and a level-two HAB lift.'},
  {id:'swerve',name:'Compact Swerve',drive:'swerve',maxLevel:1,climbLevel:3,speed:3.7,turn:2.5,liftSpeed:1,floorCargo:true,color:'#ac83ff',description:'Camera-relative swerve: translate in any direction while independently rotating. Low scoring and a HAB jack.'},
  {id:'ground-tank',name:'Ground Generalist',drive:'tank',maxLevel:2,climbLevel:2,speed:3.2,turn:2.4,liftSpeed:.7,floorCargo:true,floorHatch:true,color:'#ff8162',description:'Tank-drive ground collector. A folding wrist and low rollers retrieve both flat hatch panels and cargo from the carpet.'},
  {id:'ground-swerve',name:'Ground Swerve',drive:'swerve',maxLevel:1,climbLevel:3,speed:3.5,turn:2.6,liftSpeed:.9,floorCargo:true,floorHatch:true,color:'#65bfff',description:'Swerve drive with a floor-reaching panel scoop and cargo rollers. Low scoring with flexible ground acquisition.'},
  {id:'buddy-lifter',name:'Buddy Lifter',drive:'tank',maxLevel:3,climbLevel:3,speed:3.0,turn:2.4,liftSpeed:.8,floorCargo:true,buddyCapacity:2,color:'#ffb64d',description:'Elevator scorer with two folding partner platforms. Inspired by 2019 cooperative climbers. B loads two practice allies; H lifts the group.'}
];
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const approach=(a,b,amount)=>a+clamp(b-a,-amount,amount);
export const profileFor=s=>PROFILES.find(p=>p.id===s.profileId)||PROFILES[0];
export const portAnchor=(p,kind='hatch')=>kind==='cargo'&&p.structure==='rocket'?{x:Math.sign(p.x)*2.44,z:Math.sign(p.z)*3.55-Math.sign(p.z)*.52,nx:0,nz:-Math.sign(p.z),y:.70+(p.level-1)*.71}:{x:p.x,z:p.z,nx:p.nx,nz:p.nz,y:kind==='cargo'?1.12:p.structure==='ship'?.48:.48+(p.level-1)*.71};
export const validPort=p=>p.structure==='ship'?p.level===1:p.structure==='rocket'&&[1,2,3].includes(p.level);
export const portLabel=(p,kind='hatch')=>(p.structure==='ship'?'Cargo ship':`Rocket L${p.level}`)+(kind==='hatch'?' · hatch':' · cargo');
export function makePorts(){
  const ports=[];
  for(const alliance of ['red','blue']){
    const side=alliance==='red'?-1:1;
    for(const z of [-.82,.82])for(const x of [.55,1.33,2.10])ports.push({id:`${alliance}-ship-${x}-${z}`,alliance,structure:'ship',x:side*x,z,nx:0,nz:Math.sign(z),level:1,hatch:true,cargo:false,cooldown:0});
    for(const z of [-.37,.37])ports.push({id:`${alliance}-ship-front-${z}`,alliance,structure:'ship',x:side*2.62,z,nx:side,nz:0,level:1,hatch:false,cargo:false,cooldown:0});
    for(const rz of [-3.55,3.55])for(const face of [-1,1])for(let level=1;level<=3;level++){
      const nx=face*.8,nz=-Math.sign(rz)*.6;
      ports.push({id:`${alliance}-rocket-${rz}-${face}-${level}`,alliance,structure:'rocket',x:side*2.44+nx*.55,z:rz+nz*.55,nx,nz,level,hatch:false,cargo:false,cooldown:0});
    }
  }return ports;
}
export function newPiece(kind,x,z,y=kind==='cargo'?CARGO_RADIUS:.009){return {kind,x,y,z,vx:0,vy:0,vz:0,spin:0,active:true};}
export function createState(profileId='elevator',alliance='red',speedScale=1,mode='sandbox',options={}){
  const profile=PROFILES.find(p=>p.id===profileId)||PROFILES[0],side=alliance==='red'?-1:1;
  const startingLevel=options.startingLevel===2?2:1;
  const preload=options.preload==='cargo'&&!profile.hatchOnly?'cargo':options.preload==='none'?null:'hatch';
  return {version:4,profileId:profile.id,alliance,speedScale,turnScale:clamp(Number(options.turnScale)||1.35,.75,2),acceleration:clamp(Number(options.acceleration)||9.6,4.8,14.4),mode,elapsed:0,phase:mode==='match'?'sandstorm':'sandbox',matchTime:0,sandstormView:options.sandstormView==='blind'?'blind':'robot',
    robot:{x:side*(startingLevel===2?7.25:6.32),z:profile.buddyCapacity&&startingLevel===1?0:-1.12,y:startingLevel===2?.23:.08,heading:-side*Math.PI/2,vx:0,vz:0,driveVelocity:0,level:1,lift:.48,liftTarget:.48,liftVelocity:0,held:mode==='match'?preload:null,omega:0,climb:null},
    ports:makePorts(),pieces:[...[-2.65,0,2.65].flatMap(z=>[-1,1].map(side=>newPiece('cargo',side*5.28,z))),...(mode==='sandbox'?[-1,1].flatMap(side=>[-1.85,1.85].map(z=>newPiece('hatch',side*4.7,z))):[])],
    score:{red:mode==='match'?12:0,blue:mode==='match'?12:0},scored:{hatch:0,cargo:0},breakdown:{pieces:0,sandstorm:0,hab:0,buddy:0},
    selectedPiece:profile.hatchOnly?'hatch':options.preload==='cargo'?'cargo':'hatch',events:[],notice:'',noticeId:0,assist:null,action:null,flights:[],startingLevel,sandstormAwarded:false,exitedHab:mode!=='match',climbTarget:profile.climbLevel,driveFrame:['robot','field'].includes(options.driveFrame)?options.driveFrame:'camera',transitionDone:false,
    partners:profile.buddyCapacity&&mode==='match'?makePartners(alliance,true):[],buddyArmed:false,buddyRaised:false,buddyDeployment:0};
}
function announce(s,text){s.notice=text;s.noticeId++;}
function event(s,type,details={}){s.events.push({time:s.elapsed,type,...details});if(s.events.length>250)s.events.shift();}
export function phaseAt(s){
  if(s.mode==='finished')return 'finished';
  if(s.mode!=='match')return 'sandbox';
  if(s.elapsed<15)return 'sandstorm';
  if(s.elapsed<18)return 'field-reset';
  if(s.elapsed<123)return 'teleop';
  if(s.elapsed<153)return 'endgame';
  return 'finished';
}
export const frozen=s=>s.phase==='field-reset'||s.mode==='finished';
export function blocked(x,z,radius=.43){
  if(Math.abs(x)>FIELD.length/2-radius||Math.abs(z)>FIELD.width/2-radius)return true;
  if(Math.abs(x)<2.68+radius&&Math.abs(z)<.71+radius)return true;
  for(const rx of [-2.44,2.44])for(const rz of [-3.55,3.55])if(Math.hypot(x-rx,z-rz)<.51+radius)return true;
  return false;
}
function moveRobot(s,vx,vz,dt){
  const r=s.robot;
  const nx=r.x+vx*dt,nz=r.z+vz*dt;
  if(profileFor(s).drive==='tank'&&(blocked(nx,nz)||supportHeight(nx,nz,r.heading)>r.y+.105)){r.vx=0;r.vz=0;r.driveVelocity=0;return;}
  if(!blocked(nx,r.z)&&supportHeight(nx,r.z,r.heading)<=r.y+.105)r.x=nx;else r.vx=0;
  if(!blocked(r.x,nz)&&supportHeight(r.x,nz,r.heading)<=r.y+.105)r.z=nz;else r.vz=0;
  const support=supportHeight(r.x,r.z,r.heading);r.y=Math.max(support,approach(r.y,support,dt*1.8));
}
function addPiece(s,p){const index=s.pieces.findIndex(p=>!p.active);if(index>=0)s.pieces[index]=p;else if(s.pieces.length<120)s.pieces.push(p);}
function eligible(s,p,kind){
  if(!validPort(p)||p.alliance!==s.alliance||p.level!==s.robot.level||p.cooldown>0)return false;
  if(kind==='hatch')return s.mode==='sandbox'||!p.hatch;
  if(kind==='cargo')return (s.mode==='sandbox'||!p.cargo)&&(p.hatch||(p.structure==='ship'&&s.phase==='sandstorm'));
  return true;
}
export function nearestPort(s,kind=s.robot.held||s.selectedPiece,onlyEligible=false){
  const candidates=s.ports.filter(p=>validPort(p)&&p.alliance===s.alliance&&p.level===s.robot.level&&(!onlyEligible||eligible(s,p,kind)));
  return candidates.map(port=>{const anchor=portAnchor(port,kind);return {port,anchor,distance:Math.hypot(s.robot.x-anchor.x,s.robot.z-anchor.z)};}).sort((a,b)=>a.distance-b.distance)[0];
}
export function targetStatus(s){
  if(frozen(s))return {ready:false,message:s.phase==='field-reset'?'Field reset — controls resume in a moment.':'Match complete.'};
  if(s.robot.climb)return {ready:false,message:'HAB climb in progress.'};
  if(s.assist){if(s.assist.type==='station')return {ready:false,highlight:false,message:s.assist.stage==='transfer'?'Human player feeding piece…':'Aligning with loading station…'};const p=s.ports.find(p=>p.id===s.assist.portId);return {ready:false,highlight:!!p&&validPort(p),port:p,anchor:portAnchor(p,s.robot.held||s.assist.kind),distance:Math.hypot(s.robot.x-p.x,s.robot.z-p.z),message:s.assist.stage==='transfer'?'Transferring game piece…':'Auto-aligning: drive to cancel.'};}
  if(!s.robot.held)return {ready:false,highlight:false,message:s.robot.level>1?`Level ${s.robot.level} scoring is on the rockets. Collect a piece with E.`:'Collect a game piece with E.'};
  const result=nearestPort(s,s.robot.held||s.selectedPiece,true)||nearestPort(s);
  if(!result||!eligible(s,result.port,s.robot.held))return {...result,ready:false,highlight:false,message:'No eligible port at this height. Change level or place a hatch first.'};
  if(result.distance>1.65)return {...result,ready:false,highlight:false,message:s.robot.level>1?`L${s.robot.level}: rocket targets only. Move closer before releasing.`:'Out of reach. Move closer; releasing here will drop the piece.'};
  const a=result.anchor,r=s.robot;
  if((r.x-a.x)*a.nx+(r.z-a.z)*a.nz<.1||!clearApproach(s,a))return {...result,ready:false,highlight:false,message:'Approach the open face of the structure.'};
  return {...result,ready:true,highlight:true,message:'Press Space to align and score.'};
}
function clearApproach(s,anchor){
  const x=anchor.x+anchor.nx*.91,z=anchor.z+anchor.nz*.91;
  for(let i=1;i<=20;i++){const t=i/20;if(blocked(s.robot.x+(x-s.robot.x)*t,s.robot.z+(z-s.robot.z)*t))return false;}
  return true;
}
export function place(s){
  if(frozen(s)||s.action||s.robot.climb)return 'Robot is busy or stopped.';
  if(s.assist){s.assist=null;return 'Auto-alignment cancelled.';}
  const status=targetStatus(s);if(!status.ready){if(s.robot.held){drop(s);event(s,'miss',{reason:status.message});return 'Placement missed — the piece fell to the field.';}return status.message;}
  s.assist={portId:status.port.id,kind:s.robot.held,stage:'approach',time:0,stageTime:0};
  return 'Auto-align engaged. Drive to cancel.';
}
export function collect(s){
  const r=s.robot,p=profileFor(s);
  if(frozen(s)||s.assist||s.action||r.climb)return 'Robot is busy or stopped.';
  if(r.held)return 'One piece at a time. Press Q to drop.';
  if(s.selectedPiece==='cargo'&&p.hatchOnly)return 'This robot carries hatch panels only.';
  const stationX=s.alliance==='red'?-7.85:7.85;
  const atStation=Math.abs(r.x-stationX)<1.85&&Math.abs(Math.abs(r.z)-2.85)<1.05;
  if(atStation){s.assist={type:'station',kind:s.selectedPiece,stationZ:Math.sign(r.z||1)*2.85,time:0,stage:'approach',stageTime:0};return 'Aligning with the human player station…';}
  if(s.selectedPiece==='hatch'&&!p.floorHatch)return 'This intake cannot retrieve flat hatches. Use a loading station or choose a ground-intake robot.';
  const index=s.pieces.findIndex(g=>{
    const dx=g.x-r.x,dz=g.z-r.z,dist=Math.hypot(dx,dz);
    return g.active&&g.kind===s.selectedPiece&&dist<1.02&&((dx*Math.sin(r.heading)+dz*Math.cos(r.heading))/Math.max(.01,dist))>-.15;
  });
  if(index>=0){s.action={type:'collect',kind:s.selectedPiece,time:0,duration:.42,source:'floor',pieceIndex:index};return 'Intaking floor piece…';}
  return 'Move the intake near floor cargo or your loading station, then press E.';
}
export function drop(s){
  if(frozen(s)||s.robot.climb)return;
  s.assist=null;s.action=null;const r=s.robot;if(!r.held)return;
  const p=newPiece(r.held,r.x+Math.sin(r.heading)*.72,r.z+Math.cos(r.heading)*.72,r.y+r.lift);
  p.vx=r.vx+Math.sin(r.heading)*.65;p.vz=r.vz+Math.cos(r.heading)*.65;
  addPiece(s,p);event(s,'drop',{piece:r.held});r.held=null;
}
export function changeLevel(s,level){if(frozen(s)||s.robot.climb)return;s.assist=null;s.robot.level=clamp(level,1,profileFor(s).maxLevel);s.robot.liftTarget=.48+(s.robot.level-1)*.71;}
export function startClimb(s){
  const r=s.robot,p=profileFor(s),side=s.alliance==='red'?-1:1,target=clamp(s.climbTarget,2,p.climbLevel);
  if(frozen(s)||s.phase==='sandstorm'||s.action||s.assist)return 'Climb is unavailable right now.';
  if(r.climb)return 'Climb already in progress.';
  if(side*r.x<5.85||side*r.x>6.35)return 'Stop at the front of your HAB (before the tall step) to climb.';
  const width=.43*Math.abs(Math.sin(r.heading))+ .49*Math.abs(Math.cos(r.heading));
  if(target===3&&Math.abs(r.z)>.61-width-.015)return 'Level 3: line up with the center of your HAB.';
  if(target===2&&Math.abs(Math.abs(r.z)-1.12)>.51-width-.015)return 'Level 2: center on either outer HAB platform.';
  const heading=side*Math.PI/2;
  if(Math.abs(wrap(r.heading-heading))>.20)return 'Face your alliance wall before climbing.';
  const buddy=!!s.buddyArmed;
  if(buddy&&(target!==3||s.partners.length!==2||s.partners.some(p=>!p.loaded)))return 'Wait for both partners to board, and select HAB level 3.';
  r.climb={time:0,duration:8,stageTime:0,fromX:r.x,fromY:r.y,fromHeading:r.heading,heading,targetX:side*7.51,targetY:target===3?.56:.23,target,stage:'prepare',feet:feetFor(r),buddy};
  r.vx=0;r.vz=0;r.driveVelocity=0;r.omega=0;event(s,'climb-start',{level:target});return `Level ${target} climb: lift, traverse, retract.`;
}
export function habLevel(s){return platformLevel(s.robot,s.alliance);}
export function deployBuddies(s){return togglePartners(s,profileFor(s));}
function scorePiece(s,p,kind){
  const points=kind==='hatch'?2:3;
  p[kind]=true;p.cooldown=s.mode==='sandbox'?.85:0;s.score[s.alliance]+=points;s.scored[kind]++;s.breakdown.pieces+=points;
  event(s,'score',{piece:kind,portId:p.id,points});announce(s,`${kind==='hatch'?'Hatch attached':'Cargo retained'} · +${points}`);
}
function updateAssist(s,dt){
  if(s.assist.type==='station'){updateStationAssist(s,dt);return;}
  const a=s.assist,r=s.robot,p=profileFor(s),port=s.ports.find(p=>p.id===a.portId),anchor=portAnchor(port,a.kind);
  a.time+=dt;if(a.time>10){s.assist=null;announce(s,'Auto-align timed out. Approach from the port’s open face.');return;}
  const aligned=stepAlignment(r,p,a,{x:anchor.x+anchor.nx*.91,z:anchor.z+anchor.nz*.91,heading:Math.atan2(-anchor.nx,-anchor.nz)},s.turnScale||1.35,dt,(vx,vz,step)=>moveRobot(s,vx,vz,step));
  const height=anchor.y-r.y;updateLift(r,p,height,dt);
  if(aligned&&Math.abs(r.lift-height)<.025){
    a.stage='transfer';a.stageTime+=dt;r.vx=0;r.vz=0;r.driveVelocity=0;
    if(a.stageTime>=(a.kind==='hatch'?.62:.28)){
      if(a.kind==='hatch'){scorePiece(s,port,'hatch');r.held=null;}
      else{
        const start={x:r.x+Math.sin(r.heading)*.61,y:r.y+r.lift,z:r.z+Math.cos(r.heading)*.61};
        const goal={x:anchor.x-anchor.nx*.15,y:anchor.y-(port.structure==='ship'?.22:.04),z:anchor.z-anchor.nz*.15};
        const duration=.38;
        s.flights.push({kind:'cargo',...start,vx:(goal.x-start.x)/duration,vy:(goal.y-start.y+4.905*duration*duration)/duration,vz:(goal.z-start.z)/duration,time:0,duration,portId:port.id});r.held=null;
      }s.assist=null;
    }
  }else{a.stageTime=0;a.stage='approach';}
}
function updateStationAssist(s,dt){
  const a=s.assist,r=s.robot,p=profileFor(s),side=s.alliance==='red'?-1:1;
  a.time+=dt;if(a.time>10){s.assist=null;announce(s,'Station alignment timed out. Approach from the open field.');return;}
  const aligned=stepAlignment(r,p,a,{x:side*7.14,z:a.stationZ,heading:side*Math.PI/2},s.turnScale||1.35,dt,(vx,vz,step)=>moveRobot(s,vx,vz,step));
  const height=(a.kind==='cargo'?.93:.48)-r.y;updateLift(r,p,height,dt);
  if(aligned&&Math.abs(r.lift-height)<.025){
    a.stage='transfer';a.stageTime+=dt;r.vx=0;r.vz=0;r.driveVelocity=0;
    if(a.stageTime>=.65){r.held=a.kind;event(s,'collect',{piece:a.kind,source:'station'});announce(s,`${a.kind==='hatch'?'Hatch panel':'Cargo'} collected from human player station`);s.assist=null;}
  }else{a.stage='approach';a.stageTime=0;}
}
function updateFlights(s,dt){
  for(const f of s.flights){f.time+=dt;f.x+=f.vx*dt;f.y+=f.vy*dt;f.z+=f.vz*dt;f.vy-=9.81*dt;
    if(f.time>=f.duration){const p=s.ports.find(p=>p.id===f.portId);if(p&&(p.hatch||(p.structure==='ship'&&s.phase==='sandstorm'))&&(s.mode==='sandbox'||!p.cargo))scorePiece(s,p,'cargo');else {const g=newPiece('cargo',f.x,f.z,f.y);g.vx=f.vx*.25;g.vz=f.vz*.25;g.vy=f.vy;addPiece(s,g);announce(s,'Cargo fell out: the bay needs a hatch.');}}
  }s.flights=s.flights.filter(f=>f.time<f.duration);
}
function resolveBallStructure(g){
  const radius=CARGO_RADIUS;
  if(Math.abs(g.x)<2.68+radius&&Math.abs(g.z)<.71+radius){
    const dx=2.68+radius-Math.abs(g.x),dz=.71+radius-Math.abs(g.z);
    if(dx<dz){g.x=Math.sign(g.x||1)*(2.68+radius);g.vx*=-.45;}else{g.z=Math.sign(g.z||1)*(.71+radius);g.vz*=-.45;}
  }
  for(const x of [-2.44,2.44])for(const z of [-3.55,3.55]){const dx=g.x-x,dz=g.z-z,d=Math.hypot(dx,dz);if(d<.51+radius){const nx=dx/(d||1),nz=dz/(d||1);g.x=x+nx*(.51+radius);g.z=z+nz*(.51+radius);const v=g.vx*nx+g.vz*nz;if(v<0){g.vx-=1.45*v*nx;g.vz-=1.45*v*nz;}}}
}
function updatePieces(s,dt){
  const r=s.robot,sin=Math.sin(r.heading),cos=Math.cos(r.heading);
  for(const g of s.pieces){
    if(!g.active)continue;
    const cargo=g.kind==='cargo',radius=cargo?CARGO_RADIUS:.2413;
    g.vy-=9.81*dt;g.x+=g.vx*dt;g.z+=g.vz*dt;g.y+=g.vy*dt;
    const floor=(cargo?radius:.009)+terrainHeight(g.x,g.z);
    if(g.y<floor){g.y=floor;g.vy=Math.abs(g.vy)>.55?-g.vy*.44:0;g.vx*=Math.exp(-dt*2.3);g.vz*=Math.exp(-dt*2.3);}
    for(const axis of ['x','z']){const limit=(axis==='x'?FIELD.length:FIELD.width)/2-radius;if(Math.abs(g[axis])>limit){g[axis]=Math.sign(g[axis])*limit;g['v'+axis]*=-.5;}}
    if(cargo){
      resolveBallStructure(g);
      if(g.y<r.y+.44&&g.y>r.y-.1){
        const dx=g.x-r.x,dz=g.z-r.z,lx=dx*cos-dz*sin,lz=dx*sin+dz*cos;
        const cx=clamp(lx,-.43,.43),cz=clamp(lz,-.49,.49);let nx=lx-cx,nz=lz-cz,d=Math.hypot(nx,nz);
        if(d<radius){if(d<.001){if(.43-Math.abs(lx)<.49-Math.abs(lz)){nx=Math.sign(lx||1);nz=0;}else{nx=0;nz=Math.sign(lz||1);}d=0;}else{nx/=d;nz/=d;}
          const wx=nx*cos+nz*sin,wz=-nx*sin+nz*cos;
          g.x+=wx*(radius-d+.002);g.z+=wz*(radius-d+.002);
          const rvx=r.vx+r.omega*dz,rvz=r.vz-r.omega*dx,closing=(rvx-g.vx)*wx+(rvz-g.vz)*wz;
          if(closing>0){g.vx+=closing*1.1*wx;g.vz+=closing*1.1*wz;}
        }
      }
      g.spin+=Math.hypot(g.vx,g.vz)*dt/radius;
    }
  }
  const balls=s.pieces.filter(g=>g.active&&g.kind==='cargo');
  for(let i=0;i<balls.length;i++)for(let j=i+1;j<balls.length;j++){
    const a=balls[i],b=balls[j],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz),min=CARGO_RADIUS*2;
    if(d>0&&d<min&&Math.abs(a.y-b.y)<.25){const nx=dx/d,nz=dz/d,correction=(min-d)/2;a.x-=nx*correction;a.z-=nz*correction;b.x+=nx*correction;b.z+=nz*correction;const v=(a.vx-b.vx)*nx+(a.vz-b.vz)*nz;if(v>0){const impulse=v*.78;a.vx-=impulse*nx;a.vz-=impulse*nz;b.vx+=impulse*nx;b.vz+=impulse*nz;}}
  }
}
function updateClimb(s,dt){
  const r=s.robot,c=r.climb;updateLift(r,profileFor(s),Math.max(.76-r.y,.48),dt);
  if(c.stage==='prepare'&&r.lift+r.y>=.73){c.stage='lift';c.stageTime=0;}
  if(advanceClimb(r,c,dt)){if(c.buddy)s.buddyRaised=true;event(s,'climb-complete',{level:c.target,buddy:c.buddy});announce(s,`HAB level ${c.target} reached${c.buddy?' with both partners supported':''}.`);r.climb=null;}
}
function beginReset(s){
  s.transitionDone=true;s.robot.vx=0;s.robot.vz=0;s.robot.omega=0;s.robot.driveVelocity=0;s.robot.liftVelocity=0;
  // At Sandstorm's end uncovered cargo-ship bays tip and release their cargo.
  for(const p of s.ports)if(p.structure==='ship'&&p.cargo&&!p.hatch){p.cargo=false;s.score[p.alliance]-=3;if(p.alliance===s.alliance){s.breakdown.pieces-=3;s.scored.cargo=Math.max(0,s.scored.cargo-1);}const a=portAnchor(p,'cargo');addPiece(s,newPiece('cargo',a.x+a.nx*.45,a.z+a.nz*.45,.75));event(s,'cargo-spill',{portId:p.id,points:-3});}
  announce(s,'Field reset · 3 seconds · robots stopped');
}
function finish(s){
  const level=habLevel(s),points=s.exitedHab?[0,3,6,12][level]:0,buddy=buddyBonus(s);s.breakdown.hab=points;s.breakdown.buddy=buddy;s.score[s.alliance]+=points+buddy;s.mode='finished';s.phase='finished';s.robot.vx=0;s.robot.vz=0;
  s.robot.driveVelocity=0;s.robot.liftVelocity=0;event(s,'match-end',{habLevel:level,habPoints:points});announce(s,`Match complete · HAB +${points}`);
}
export function tick(s,input={},dt=1/60){
  if(s.mode==='finished')return;
  dt=clamp(dt,0,1/30);s.elapsed+=dt;s.phase=phaseAt(s);s.matchTime=s.mode==='match'?Math.min(150,s.elapsed-Math.min(3,Math.max(0,s.elapsed-15))):s.elapsed;
  if(s.phase==='finished'){s.elapsed=153;s.matchTime=150;finish(s);return;}
  if(s.phase==='field-reset'){
    if(!s.transitionDone)beginReset(s);s.robot.vx=0;s.robot.vz=0;s.robot.omega=0;updateFlights(s,dt);updatePieces(s,dt);return;
  }
  const r=s.robot,p=profileFor(s);
  for(const port of s.ports)port.cooldown=Math.max(0,port.cooldown-dt);
  const manual=Math.abs(input.forward||0)+Math.abs(input.strafe||0)+Math.abs(input.turn||0)>.01;
  if(manual&&s.buddyArmed&&!s.robot.climb&&!s.buddyRaised){s.buddyArmed=false;for(const partner of s.partners){partner.loaded=false;partner.stage='exit';}announce(s,'Partners unloading for manual driving.');}
  if(manual&&s.assist){const transferring=s.assist.type!=='station'&&s.assist.stage==='transfer'&&s.assist.stageTime>.25;s.assist=null;if(transferring)drop(s);announce(s,transferring?'Transfer interrupted — piece dropped.':'Manual control — auto-align cancelled.');}
  if(r.climb)updateClimb(s,dt);
  else if(s.assist)updateAssist(s,dt);
  else if(s.buddyRaised){r.vx=0;r.vz=0;r.driveVelocity=0;r.omega=0;}
  else{
    const oldHeading=r.heading;updateDrive(r,p,input,s.speedScale,s.turnScale||1.35,s.acceleration||9.6,s.driveFrame,dt);
    if(supportHeight(r.x,r.z,r.heading)>r.y+.105){r.heading=oldHeading;r.omega=0;}
    moveRobot(s,r.vx,r.vz,dt);
    const desiredLift=s.action?.source==='floor'?(s.action.kind==='hatch'?.12:.19):.48+(r.level-1)*.71;updateLift(r,p,desiredLift,dt);
  }
  if(s.action){const a=s.action;if(a.source!=='floor'||Math.abs(r.lift-r.liftTarget)<.04||a.time>0)a.time+=dt;
    if(a.time>=a.duration){const piece=a.pieceIndex===undefined?null:s.pieces[a.pieceIndex];
      if(!piece||piece.active&&Math.hypot(piece.x-r.x,piece.z-r.z)<1.3){r.held=a.kind;if(piece)piece.active=false;event(s,'collect',{piece:a.kind,source:a.source});announce(s,`${a.kind==='hatch'?'Hatch panel':'Cargo'} collected`);}else announce(s,'Piece moved out of the intake.');s.action=null;
    }
  }
  if(s.mode==='match'&&s.phase==='sandstorm'&&!s.sandstormAwarded&&Math.abs(r.x)<5.35){const points=s.startingLevel===2?6:3;s.sandstormAwarded=true;s.breakdown.sandstorm+=points;s.score[s.alliance]+=points;event(s,'hab-exit',{points});}
  if(Math.abs(r.x)<5.31)s.exitedHab=true;updatePartners(s,p,dt);
  updateFlights(s,dt);updatePieces(s,dt);
}
export const snapshot=s=>JSON.parse(JSON.stringify(s));
export function validateReplay(data){
  if(!['deepspacesim-replay-v1','deepspacesim-replay-v2'].includes(data?.format)||!Array.isArray(data.frames)||!data.frames.length||data.frames.length>4600)throw Error('Choose a DeepSpaceSim replay file.');
  let previous=-1;
  const frames=data.frames.map(frame=>{
    const s=frame.state,r=s?.robot;
    if(!Number.isFinite(frame.time)||frame.time<previous||frame.time>1e7||!s||!PROFILES.some(p=>p.id===s.profileId)||!['red','blue'].includes(s.alliance))throw Error('Invalid replay frame.');
    previous=frame.time;
    if(!r||!['x','z','heading'].every(k=>Number.isFinite(r[k]))||Math.abs(r.x)>10||Math.abs(r.z)>6||![1,2,3].includes(r.level)||![null,'hatch','cargo'].includes(r.held))throw Error('Invalid replay robot.');
    if(!Array.isArray(s.ports)||s.ports.length!==40||!Array.isArray(s.pieces)||s.pieces.length>500||!s.pieces.every(g=>Number.isFinite(g.x)&&Number.isFinite(g.z)&&Math.abs(g.x)<20&&Math.abs(g.z)<10))throw Error('Invalid replay field.');
    const clean=createState(s.profileId,s.alliance,clamp(Number(s.speedScale)||1,.7,1.25));
    clean.turnScale=clamp(Number(s.turnScale)||1.35,.75,2);clean.acceleration=clamp(Number(s.acceleration)||9.6,2.4,14.4);clean.driveFrame=['camera','robot','field'].includes(s.driveFrame)?s.driveFrame:'field';clean.buddyArmed=!!s.buddyArmed;clean.buddyRaised=!!s.buddyRaised;clean.buddyDeployment=clamp(Number(s.buddyDeployment)||0,0,1);
    Object.assign(clean.robot,{x:r.x,z:r.z,heading:r.heading,level:r.level,held:r.held,y:clamp(Number(r.y)||0,0,1),lift:clamp(Number(r.lift)||.48,.10,2.5),liftTarget:clamp(Number(r.liftTarget)||Number(r.lift)||.48,.10,2.5),liftVelocity:clamp(Number(r.liftVelocity)||0,-2,2)});
    for(let i=0;i<40;i++){clean.ports[i].hatch=!!s.ports[i].hatch;clean.ports[i].cargo=!!s.ports[i].cargo;}
    clean.pieces=s.pieces.map(g=>({...newPiece(g.kind==='hatch'?'hatch':'cargo',g.x,g.z),y:clamp(Number(g.y)||CARGO_RADIUS,.005,4),spin:Number(g.spin)||0,active:!!g.active}));
    if(r.climb&&['time','duration','fromX','fromY','targetX','targetY','target'].every(k=>Number.isFinite(r.climb[k]))&&r.climb.duration>0&&r.climb.duration<20&&[2,3].includes(r.climb.target)&&['prepare','lift','traverse','land','retract'].includes(r.climb.stage))clean.robot.climb={time:clamp(r.climb.time,0,20),duration:r.climb.duration,fromX:clamp(r.climb.fromX,-9,9),fromY:clamp(r.climb.fromY,0,1),targetX:clamp(r.climb.targetX,-9,9),targetY:clamp(r.climb.targetY,0,1),target:r.climb.target,stage:r.climb.stage,stageTime:clamp(Number(r.climb.stageTime)||0,0,20),heading:clamp(Number(r.climb.heading)||r.heading,-10,10),fromHeading:clamp(Number(r.climb.fromHeading)||r.heading,-10,10),buddy:!!r.climb.buddy,feet:Array.isArray(r.climb.feet)&&r.climb.feet.length===4?r.climb.feet.map(f=>({x:clamp(Number(f.x)||0,-.4,.4),z:clamp(Number(f.z)||0,-.4,.4),y:clamp(Number(f.y)||0,0,1.2)})):feetFor(clean.robot)};
    if(Array.isArray(s.flights)&&s.flights.length<=20)clean.flights=s.flights.filter(f=>['x','y','z','vx','vy','vz','time','duration'].every(k=>Number.isFinite(f[k]))&&clean.ports.some(p=>p.id===f.portId)).map(f=>({kind:'cargo',x:clamp(f.x,-10,10),y:clamp(f.y,0,5),z:clamp(f.z,-6,6),vx:clamp(f.vx,-20,20),vy:clamp(f.vy,-20,20),vz:clamp(f.vz,-20,20),time:clamp(f.time,0,10),duration:clamp(f.duration,.01,10),portId:f.portId}));
    if(profileFor(clean).buddyCapacity&&Array.isArray(s.partners)&&s.partners.length<=2)clean.partners=s.partners.filter(p=>['x','y','z','heading'].every(k=>Number.isFinite(p[k]))).map((p,i)=>({id:`partner-${i}`,x:clamp(p.x,-9,9),z:clamp(p.z,-5,5),y:clamp(p.y,0,1),heading:wrap(p.heading),loaded:!!p.loaded,exited:!!p.exited,stage:'idle'}));
    const a=s.assist;
    if(a&&['hatch','cargo'].includes(a.kind)&&Number.isFinite(a.stageTime)&&Number.isFinite(a.time)){
      if(a.type==='station'&&[-2.85,2.85].includes(a.stationZ))clean.assist={type:'station',kind:a.kind,stationZ:a.stationZ,time:clamp(a.time,0,20),stage:a.stage==='transfer'?'transfer':'approach',stageTime:clamp(a.stageTime,0,1)};
      else if(clean.ports.some(p=>p.id===a.portId))clean.assist={kind:a.kind,portId:a.portId,time:clamp(a.time,0,20),stage:a.stage==='transfer'?'transfer':'approach',stageTime:clamp(a.stageTime,0,1)};
    }
    clean.score={red:clamp(Number(s.score?.red)||0,0,99999),blue:clamp(Number(s.score?.blue)||0,0,99999)};clean.scored={hatch:clamp(Number(s.scored?.hatch)||0,0,9999),cargo:clamp(Number(s.scored?.cargo)||0,0,9999)};
    clean.elapsed=frame.time;clean.phase=s.phase||'sandbox';clean.breakdown=s.breakdown&&Object.values(s.breakdown).every(Number.isFinite)?s.breakdown:clean.breakdown;
    return {time:frame.time,state:clean};
  });return {format:'deepspacesim-replay-v2',frames};
}
