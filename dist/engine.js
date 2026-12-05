import {autoInput,normalizeAutoPlan} from './auto-plan.js';
import {SCORING_TIMING,hatchStrokeProgress} from './scoring-timing.js';
import {bumperContact,resolveRobotContacts,separateRobotBumpers,stepImpactRotation,robotInertia} from './robot-contacts.js';
import {supportedPartner,BUDDY_CRAWL_SPEED,BUDDY_DECK,buddyDeckHeight,BUDDY_FRAME,buddyWorld,deckSlot,buddySweepBlocked,buddyFrameSegments} from './buddy-platforms.js';
import {loadingStationOverlap,loadingStationBlocked,STATION_APPROACH_X} from './loading-stations.js';
import {normalizeHandling} from './handling-presets.js';
import {launchShipCargo,stepShipCargo} from './ship-shots.js';
import {intakeTarget,floorPickupReach} from './intake-target.js';
import {oppositeRocketPort} from './rocket-routing.js';
import {SHIP_SIDE_IDS,SHIP_SIDE_CENTERS,SHIP_SIDE_Z,SHIP_FRONT_Z,SHIP_FRONT,shipCargoRest} from './ship-layout.js';
import {beginShipSpill} from './ship-spill.js';
import {depotCargo,DEPOTS} from './depots.js';
import {routeRocketCargo,nextShotRandom,rocketRest,rocketExit} from './rocket-routing.js';
import {updateLift,updateDrive} from './handling.js';
import {stepAlignment} from './alignment.js';
import {rankingPoints} from './match-results.js';
import {descriptions as foulDescriptions,inDefenseZone,judgeCargoLaunch,judgeMatch,newMatchRules} from './match-rules.js';
import {terrainHeight,supportHeight,platformLevel,feetFor,advanceClimb,canTraverse,groundPose,habDriveAllowed,crossedHabLine} from './hab.js';
import {applyShipPresets} from './ship-presets.js';
import {resolveStart} from './starts.js';
import {assignedStarts,roomOptions,roomStart} from './room-lineup.js';
import {previewCargoPush,updateGamePieces} from './cargo-physics.js';
import {makePartners,togglePartners,updatePartners,securePartners,buddyBonus} from './buddy.js';
export {terrainHeight} from './hab.js';
export const FIELD={length:16.46,width:8.23};
export const SIDE_RAIL={z:FIELD.width/2,baseWidth:.09};
const sideRailInside=SIDE_RAIL.z-SIDE_RAIL.baseWidth/2;
export const CARGO_RADIUS=.1651;
export const PROFILES=[
  {id:'elevator',handling:{massKg:61,speedScale:1,turnScale:1.45,alignTimeScale:1.25,acceleration:12},accuracy:.92,hab2Drop:true,model:'telescoping',name:'Tank',drive:'tank',maxLevel:3,climbLevel:3,speed:2.64,turn:2.3,liftSpeed:.85,floorCargo:true,color:'#19d8c0',description:'Six-wheel tank with an elevator and hatch/cargo intake.'},
  {id:'hatch',handling:{massKg:49,speedScale:1.05,turnScale:1.65,alignTimeScale:0.95,acceleration:15.6},accuracy:.95,model:'fourbar',name:'Hatch',drive:'tank',maxLevel:1,climbLevel:2,speed:3.2,turn:2.7,liftSpeed:1,color:'#ffbd3e',hatchOnly:true,description:'Fast tank with a low hatch manipulator.'},
  {id:'swerve',handling:{massKg:58,speedScale:1.1,turnScale:1.6,alignTimeScale:1.15,acceleration:14.4},accuracy:.88,hab2Drop:true,model:'compact',name:'Swerve',drive:'swerve',maxLevel:1,climbLevel:3,speed:2.96,turn:2.5,liftSpeed:1,floorCargo:true,color:'#ac83ff',description:'Compact swerve with a low scorer and HAB jack.'},
  {id:'mid-swerve',handling:{massKg:62,speedScale:.90,turnScale:1.70,alignTimeScale:1.20,acceleration:10.8},accuracy:.90,model:'telescoping',name:'L2 Swerve',drive:'swerve',maxLevel:2,climbLevel:2,speed:3.12,turn:2.7,liftSpeed:.95,floorCargo:true,color:'#60d9aa',description:'Swerve with a two-level elevator and floor cargo intake.'},
  {id:'high-swerve',handling:{massKg:68,speedScale:.80,turnScale:1.50,alignTimeScale:1.60,acceleration:9},accuracy:.93,model:'telescoping',name:'L3 Swerve',drive:'swerve',maxLevel:3,climbLevel:3,speed:2.96,turn:2.5,liftSpeed:.78,floorCargo:true,color:'#eb9aff',description:'Tall elevator with slower drive and alignment.'},
  {id:'ground-tank',handling:{massKg:60,speedScale:0.95,turnScale:1.4,alignTimeScale:1.45,acceleration:10.2},accuracy:.85,model:'angled',name:'Ground Tank',drive:'tank',maxLevel:2,climbLevel:2,speed:2.56,turn:2.4,liftSpeed:.7,floorCargo:true,floorHatch:true,color:'#ff8162',description:'Tank with a folding intake for floor hatches and cargo.'},
  {id:'ground-swerve',handling:{massKg:56,speedScale:1.15,turnScale:1.55,alignTimeScale:1.40,acceleration:13.2},accuracy:.78,model:'scoop',name:'Ground Swerve',drive:'swerve',maxLevel:1,climbLevel:3,speed:2.8,turn:2.6,liftSpeed:.9,floorCargo:true,floorHatch:true,color:'#65bfff',description:'Swerve with a floor scoop for hatches and cargo.'},
  {id:'swerve-buddy',handling:{massKg:72,speedScale:.82,turnScale:1.38,alignTimeScale:1.85,acceleration:8.8},accuracy:.88,name:'L2 Swerve Buddy',drive:'swerve',model:'telescoping',maxLevel:2,climbLevel:3,speed:2.5,turn:2.4,liftSpeed:.8,floorCargo:true,buddyCapacity:2,color:'#62cfc3',description:'Swerve with two folding partner-lift frames.'},
  {id:'buddy-lifter',handling:{massKg:74,speedScale:0.85,turnScale:1.35,alignTimeScale:1.65,acceleration:8.4},accuracy:.90,name:'Buddy',drive:'tank',maxLevel:3,climbLevel:3,speed:2.4,turn:2.4,liftSpeed:.8,floorCargo:true,buddyCapacity:2,color:'#ffb64d',description:'Tank with an elevator and two folding partner-lift frames.'}
];
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const multiplayerDrivers=new WeakMap();
const scoringDriver=(state,alliance)=>(state.alliance===alliance?state:multiplayerDrivers.get(state)?.find(driver=>driver.alliance===alliance))||state;
const approach=(a,b,amount)=>a+clamp(b-a,-amount,amount);
export const profileFor=s=>PROFILES.find(p=>p.id===s.profileId)||PROFILES[0];
export const normalizePreload=(preload,profile)=>preload==='cargo'&&!profile.hatchOnly?'cargo':preload==='none'?'none':'hatch';
export const portAnchor=(p,kind='hatch')=>kind==='cargo'&&p.structure==='rocket'?{x:Math.sign(p.x)*2.44+Math.sign(p.nx)*.025,z:Math.sign(p.z)*3.55-Math.sign(p.z)*.52,nx:0,nz:-Math.sign(p.z),y:.70+(p.level-1)*.71}:{x:p.x,z:p.z,nx:p.nx,nz:p.nz,y:kind==='cargo'?1.04:p.structure==='ship'?.48:.48+(p.level-1)*.71};
export const validPort=p=>p.structure==='ship'?p.level===1:p.structure==='rocket'&&[1,2,3].includes(p.level);
export const portLabel=(p,kind='hatch')=>(p.structure==='ship'?'Cargo ship':`Rocket L${p.level}`)+(kind==='hatch'?' · hatch':' · cargo');
export function makePorts(){
  const ports=[];
  for(const alliance of ['red','blue']){
    const side=alliance==='red'?-1:1;
    for(const z of SHIP_SIDE_Z)for(const [i,key] of SHIP_SIDE_IDS.entries())ports.push({id:`${alliance}-ship-${key}-${z}`,alliance,structure:'ship',x:side*SHIP_SIDE_CENTERS[i],z,nx:0,nz:Math.sign(z),level:1,hatch:true,cargo:false,cooldown:0});
    for(const z of SHIP_FRONT_Z)ports.push({id:`${alliance}-ship-front-${z}`,alliance,structure:'ship',x:side*SHIP_FRONT,z,nx:side,nz:0,level:1,hatch:false,cargo:false,cooldown:0});
    for(const rz of [-3.55,3.55])for(const face of [-1,1])for(let level=1;level<=3;level++){
      const nx=face*.8,nz=-Math.sign(rz)*.6;
      ports.push({id:`${alliance}-rocket-${rz}-${face}-${level}`,alliance,structure:'rocket',x:side*2.44+nx*.55,z:rz+nz*.55,nx,nz,level,hatch:false,cargo:false,cooldown:0});
    }
  }return ports;
}
export function newPiece(kind,x,z,y=kind==='cargo'?CARGO_RADIUS:.009){return {kind,x,y,z,vx:0,vy:0,vz:0,spin:0,active:true};}
export function createState(profileId='elevator',alliance='red',speedScale=undefined,mode='sandbox',options={}){
  const profile=PROFILES.find(p=>p.id===profileId)||PROFILES[0],side=alliance==='red'?-1:1;
  const handling=normalizeHandling(profile,{...options,speedScale});
  const start=resolveStart(profile,alliance,options),startingLevel=start.level;
  const preload=normalizePreload(options.preload,profile);
  const ports=makePorts(),score=applyShipPresets(ports,mode,options.shipPresets);
  return {version:12,matchType:mode==='sandbox'?'practice':options.matchType==='playoff'?'playoff':'qualification',habPoints:{red:0,blue:0},rankingPoints:null,alignTimeScale:handling.alignTimeScale,shotSeed:(Number(options.shotSeed)>>>0)||((Math.random()*4294967295)>>>0)||1,profileId:profile.id,alliance,...handling,autoPlan:normalizeAutoPlan(options.autoPlan),autoHeading:start.heading,mode,elapsed:0,phase:mode==='match'?'sandstorm':'sandbox',matchTime:0,sandstormView:options.sandstormView==='blind'?'blind':'robot',
    robot:{x:start.x,z:start.z,y:startingLevel===2?.23:.08,heading:start.heading,pitch:0,roll:0,vy:0,vx:0,vz:0,driveVelocity:0,level:1,lift:.48,liftTarget:.48,liftVelocity:0,held:mode==='match'&&preload!=='none'?preload:null,omega:0,impactOmega:0,massKg:handling.massKg,climb:null},
    ports,pieces:[...depotCargo(),...(mode==='sandbox'?[-1,1].flatMap(side=>[-1.85,1.85].map(z=>newPiece('hatch',side*4.7,z))):[])],
    score,rules:mode==='match'?newMatchRules():null,scored:{hatch:0,cargo:0},breakdown:{preset:score[alliance],pieces:0,sandstorm:0,hab:0,buddy:0},
    selectedPiece:preload==='cargo'?'cargo':'hatch',events:[],notice:'',noticeId:0,assist:null,action:null,flights:[],startingLevel,l2StartDescent:mode==='match'&&startingLevel===2,sandstormAwarded:false,exitedHab:mode!=='match',climbTarget:profile.climbLevel,driveFrame:'camera',transitionDone:false,
    partners:profile.buddyCapacity?makePartners(alliance,mode==='match'):[],buddyArmed:false,buddyRaised:false,buddyDeployment:0,buddyRampFold:0,buddyUnloading:false};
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
  return s.habEvaluationAt&&s.elapsed<s.habEvaluationAt?'settling':'finished';
}
export const frozen=s=>['field-reset','settling'].includes(s.phase)||s.mode==='finished';
export function blocked(x,z,radius=.43){
  if(loadingStationBlocked(x,z,radius))return true;
  if(Math.abs(x)>FIELD.length/2-radius||Math.abs(z)>FIELD.width/2-radius)return true;
  if(Math.abs(x)<2.68+radius&&Math.abs(z)<.71+radius)return true;
  for(const rx of [-2.44,2.44])for(const rz of [-3.55,3.55])if(Math.hypot(x-rx,z-rz)<.51+radius)return true;
  return false;
}
function wallHalfExtents(heading){
  const sn=Math.abs(Math.sin(heading)),cs=Math.abs(Math.cos(heading));
  // The rounded bumper support point includes the bevel of the rendered pad.
  return {x:.355*cs+.415*sn+.089,z:.355*sn+.415*cs+.089};
}
export function guardrailSafeZ(z,heading){
  if(Math.abs(z)<sideRailInside-.65)return z;
  const limit=sideRailInside-wallHalfExtents(heading).z;
  return clamp(z,-limit,limit);
}
function wallClearCenter(r,x,z,heading){
  const extent=wallHalfExtents(heading);
  let hiX=FIELD.length/2-extent.x,hiZ=sideRailInside-extent.z,loX=-hiX,loZ=-hiZ;
  if(r.held==='cargo'){
    const bottom=r.y+r.lift+.025-CARGO_RADIUS;
    const dx=Math.sin(heading)*.44,dz=Math.cos(heading)*.44;
    if(bottom<1.05){loX=Math.max(loX,-8.221+CARGO_RADIUS-dx);hiX=Math.min(hiX,8.221-CARGO_RADIUS-dx);}
    if(bottom<.56){loZ=Math.max(loZ,-4.106+CARGO_RADIUS-dz);hiZ=Math.min(hiZ,4.106-CARGO_RADIUS-dz);}
  }
  return {x:clamp(x,loX,hiX),z:clamp(z,loZ,hiZ)};
}
export function robotOverlap(x,z,heading){
  const sin=Math.sin(heading),cos=Math.cos(heading),as=Math.abs(sin),ac=Math.abs(cos),ex=.43*ac+.49*as,ez=.43*as+.49*ac;
  const wall=wallHalfExtents(heading);
  let overlap=Math.max(0,Math.abs(x)+wall.x-FIELD.length/2)+Math.max(0,Math.abs(z)+wall.z-sideRailInside);
  const ship=Math.min(2.68+ex-Math.abs(x),.71+ez-Math.abs(z),.43+2.68*ac+.71*as-Math.abs(x*cos-z*sin),.49+2.68*as+.71*ac-Math.abs(x*sin+z*cos));
  overlap+=Math.max(0,ship);
  for(const rx of [-2.44,2.44])for(const rz of [-3.55,3.55]){const dx=rx-x,dz=rz-z,lx=dx*cos-dz*sin,lz=dx*sin+dz*cos;overlap+=Math.max(0,.51-Math.hypot(lx-clamp(lx,-.43,.43),lz-clamp(lz,-.49,.49)));}
  return overlap+loadingStationOverlap(x,z,heading);
}
export const robotBlocked=(x,z,heading)=>robotOverlap(x,z,heading)>1e-9;
function heldCargoBlocked(r,x,z,heading){
  if(r.held!=='cargo')return false;
  const cx=x+Math.sin(heading)*.44,cz=z+Math.cos(heading)*.44,bottom=r.y+r.lift+.025-CARGO_RADIUS;
  return Math.abs(cx)+CARGO_RADIUS>8.221+1e-9&&bottom<1.05||Math.abs(cz)+CARGO_RADIUS>4.106+1e-9&&bottom<.56;
}
function moveRobot(s,vx,vz,dt,slideAtWalls=false){
  const r=s.robot,controlledDescent=s.mode==='sandbox'&&r.y>.081;
  if(s.l2StartDescent&&r.y<=.095&&supportHeight(r.x,r.z,r.heading)<=.081)s.l2StartDescent=false;
  // Crawl off the elevated Sandstorm start; release the cap on reaching L1.
  const speedLimit=s.buddyDeployment>.02?BUDDY_CRAWL_SPEED:s.l2StartDescent&&s.mode==='match'&&s.phase==='sandstorm'?.45:controlledDescent&&r.y>.27?.9:Infinity;
  if(Number.isFinite(speedLimit)){const scale=Math.min(1,speedLimit/(Math.hypot(vx,vz)||1));vx*=scale;vz*=scale;r.vx=vx;r.vz=vz;r.driveVelocity=clamp(r.driveVelocity,-speedLimit,speedLimit);}
  let nx=r.x+vx*dt,nz=r.z+vz*dt;
  if(slideAtWalls&&(Math.abs(nx)>FIELD.length/2-.75||Math.abs(nz)>FIELD.width/2-.75)){
    const clear=wallClearCenter(r,nx,nz,r.heading);
    if(clear.x!==nx)r.vx=0;
    if(clear.z!==nz)r.vz=0;
    nx=clear.x;nz=clear.z;
  }
  const canMove=(x,z)=>(!robotBlocked(x,z,r.heading)||robotOverlap(x,z,r.heading)<robotOverlap(r.x,r.z,r.heading)-1e-8)&&!heldCargoBlocked(r,x,z,r.heading)&&habDriveAllowed(s,{...r,x,z})&&canTraverse(r,{...r,x,z})&&assemblyFits(s,{...r,x,z});
  if(profileFor(s).drive==='tank'&&!canMove(nx,nz)){r.vx=0;r.vz=0;r.driveVelocity=0;groundPose(r,dt,{controlledDescent});return;}
  if(canMove(nx,r.z))r.x=nx;else r.vx=0;
  if(canMove(r.x,nz))r.z=nz;else r.vz=0;
  groundPose(r,dt,{controlledDescent});
}
function assemblyFits(s,pose){
 if(s.buddyDeployment>.02)for(const [a,b] of buddyFrameSegments(pose,s.buddyDeployment,s.buddyRampFold||0))for(let i=0;i<=16;i++){const t=i/16,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,y=a.y+(b.y-a.y)*t;if(terrainHeight(x,z)>y-BUDDY_FRAME.tube/2)return false;}

 if(s.buddyDeployment>.02&&s.buddyDeployment<.999&&buddySweepBlocked({...s,robot:pose}))return false;
 if(s.buddyDeployment>=.999&&buddySweepBlocked({...s,robot:pose,partners:s.partners.filter(body=>body.stage==='idle')}))return false;
 return s.partners.every((body,i)=>{
  if(!body.loaded)return true;
  const target={...body,...buddyWorld(pose,deckSlot(s,i),BUDDY_DECK.z),heading:pose.heading,y:pose.y+buddyDeckHeight({...s,robot:pose},i)};
  return !robotBlocked(target.x,target.z,target.heading)&&supportHeight(target.x,target.z,target.heading)<=target.y+.018;
 });
}
function partnerCanMove(r,x,z,heading=r.heading){
 const candidate={...r,x,z,heading};
 return (!robotBlocked(x,z,heading)||robotOverlap(x,z,heading)<robotOverlap(r.x,r.z,r.heading)-1e-8)&&canTraverse(r,candidate);
}
const roomImpactDamping=9.5;
const diagonal=Math.SQRT1_2;
const pivotDirections=[[1,0],[-1,0],[0,1],[0,-1],[diagonal,diagonal],[-diagonal,diagonal],[diagonal,-diagonal],[-diagonal,-diagonal]];
function roomContactRules(stateFor){
 return {
  canMove:(r,x,z)=>partnerCanMove(r,x,z)&&habDriveAllowed(stateFor(r),{...r,x,z},r),
  locked:r=>!!r.climb,
  multiplayer:true
 };
}
export function keepRoomBumpersApart(s,robot,peers){
 // Blending a heading separately from its center can put a corner over the rail.
 robot.z=guardrailSafeZ(robot.z,robot.heading);
 for(const peer of peers)peer.z=guardrailSafeZ(peer.z,peer.heading);
 return separateRobotBumpers([robot,...peers],roomContactRules(r=>r===robot?s:{mode:s.mode,alliance:r.alliance}));
}
function resolveRobots(s){
 if(!s.partners.length)return;
 s.robot.massKg=s.massKg;
 s.robot.payloadMassKg=s.partners.filter(b=>b.loaded).reduce((sum,b)=>sum+b.massKg,0);
 s.robot.payloadInertia=s.partners.filter(b=>b.loaded).reduce((sum,b)=>sum+robotInertia(b)+b.massKg*BUDDY_DECK.offset**2,0);
 resolveRobotContacts([s.robot,...s.partners],{
  canMove:(r,x,z)=>partnerCanMove(r,x,z)&&(r!==s.robot||habDriveAllowed(s,{...r,x,z})),
  locked:r=>r===s.robot?!!r.climb||s.buddyUnloading||s.buddyRaised:!!r.loaded
 });
}
function addPiece(s,p){
 const index=s.pieces.findIndex(p=>!p.active);
 if(index>=0){p.id=(s.pieces[index].id||0)+1;s.pieces[index]=p;}
 else if(s.pieces.length<120)s.pieces.push(p);
}
export const ALIGN_RANGE=1.05;
const cargoFull=(s,p)=>!!p&&(p.cargo||s.flights.some(f=>f.portId===p.id));
function cargoOpening(s,p){
  if(p.structure!=='rocket')return !cargoFull(s,p);
  const other=oppositeRocketPort(s.ports,p);return !cargoFull(s,p)||!!other&&!cargoFull(s,other);
}
function eligible(s,p,kind){
  if(!validPort(p)||p.alliance!==s.alliance||p.level!==s.robot.level||p.cooldown>0)return false;
  if(kind==='hatch')return !p.hatch;
  if(kind==='cargo')return p.structure==='rocket'||cargoOpening(s,p)&&(p.hatch||s.phase==='sandstorm');
  return true;
}
export function nearestPort(s,kind=s.robot.held||s.selectedPiece,onlyEligible=false){
  const candidates=s.ports.filter(p=>validPort(p)&&p.alliance===s.alliance&&p.level===s.robot.level&&(!onlyEligible||eligible(s,p,kind)));
  return candidates.map(port=>{const anchor=portAnchor(port,kind);return {port,anchor,distance:Math.hypot(s.robot.x-anchor.x,s.robot.z-anchor.z)};}).sort((a,b)=>a.distance-b.distance)[0];
}
export function manualShipTarget(s,result=nearestPort(s)){
  if(s.robot.held!=='cargo'||s.robot.level<2)return null;
  let ship=null;
  for(const p of s.ports){if(p.structure!=='ship'||p.alliance!==s.alliance)continue;const distance=Math.hypot(s.robot.x-p.x,s.robot.z-p.z);if(!ship||distance<ship.distance)ship={anchor:portAnchor(p,'cargo'),distance};}
  return ship&&ship.distance<1.65&&(!result||ship.distance<result.distance)?ship:null;
}
export function targetStatus(s){
  if(frozen(s))return {ready:false,message:s.phase==='field-reset'?'Field reset — controls resume in a moment.':'Match complete.'};
  if(s.robot.climb)return {ready:false,message:'HAB climb in progress.'};
  if(s.assist){if(['climb','buddy'].includes(s.assist.type))return {ready:false,highlight:false,message:'Aligning to HAB climb position.'};if(s.assist.type==='station')return {ready:false,highlight:false,message:s.assist.stage==='transfer'?'Human player feeding piece…':'Aligning with loading station…'};const p=s.ports.find(p=>p.id===s.assist.portId);return {ready:false,highlight:!!p&&validPort(p),port:p,anchor:portAnchor(p,s.robot.held||s.assist.kind),distance:Math.hypot(s.robot.x-p.x,s.robot.z-p.z),willReject:s.assist.kind==='cargo'&&p.structure==='rocket'&&!cargoOpening(s,p),message:s.assist.stage==='transfer'?'Transferring game piece…':'Auto-aligning: drive to cancel.'};}
  if(!s.robot.held)return {ready:false,highlight:false,message:'Collect a game piece with E.'};
  if(s.rules&&s.robot.held==='cargo'&&inDefenseZone(s))
    return {ready:false,defenseShot:true,message:'G11 · Launching cargo here gives the other alliance 3 points.'};
  const result=nearestPort(s);
  // Elevator presets select rocket alignment height, not a ban on high ship shots.
  const ship=manualShipTarget(s,result);if(ship)return {ready:false,highlight:false,manualShip:true,distance:ship.distance,anchor:ship.anchor,message:'Aim over an open cargo-ship bay; Space to release.'};
  const willReject=!!result&&s.robot.held==='cargo'&&result.port.structure==='rocket'&&!cargoOpening(s,result.port);
  if(result&&!willReject&&(s.robot.held==='hatch'?result.port.hatch:!cargoOpening(s,result.port)))return {...result,reason:'occupied',ready:false,highlight:false,message:'Bay already full · choose another bay.'};
  if(!result||!eligible(s,result.port,s.robot.held))return {...result,ready:false,highlight:false,message:'No eligible port at this height. Change level or place a hatch first.'};
  if(result.distance>ALIGN_RANGE)return {...result,ready:false,highlight:false,message:s.robot.level>1?(s.robot.held==='cargo'?`Move closer to align with rocket L${s.robot.level}, or aim a manual cargo release.`:`Move closer to align with rocket L${s.robot.level}.`):'Out of reach. Move closer; releasing here will drop the piece.'};
  const a=result.anchor,r=s.robot;
  if((r.x-a.x)*a.nx+(r.z-a.z)*a.nz<.1||!clearApproach(s,a))return {...result,ready:false,highlight:false,message:'Approach the open face of the structure.'};
  return {...result,ready:true,highlight:true,willReject,message:willReject?'Rocket level full · Space to attempt a release':r.held==='cargo'&&result.port.structure==='ship'?'Press Space to shoot. Aim the robot; no auto-align.':'Press Space to align and score.'};
}
function clearApproach(s,anchor){
  const x=anchor.x+anchor.nx*.91,z=anchor.z+anchor.nz*.91;
  for(let i=1;i<=20;i++){const t=i/20;if(blocked(s.robot.x+(x-s.robot.x)*t,s.robot.z+(z-s.robot.z)*t))return false;}
  return true;
}
function scoreApproach(s,status){
  return {portId:status.port.id,kind:s.robot.held,stage:'approach',time:0,stageTime:0,liftDistance:Math.abs(status.anchor.y-s.robot.y-s.robot.lift)};
}
export function predictScoreApproach(s){
  if(s.assist||s.action||s.robot.climb||frozen(s))return null;
  const status=targetStatus(s);
  if(!status.ready||s.robot.held==='cargo'&&status.port.structure==='ship')return null;
  return scoreApproach(s,status);
}
export function place(s,{keepMissedHatch=false}={}){
  if(frozen(s)||s.action||s.robot.climb)return 'Robot is busy or stopped.';
  if(s.assist){s.assist=null;return 'Auto-alignment cancelled.';}
  if(s.rules&&s.robot.held==='cargo'&&inDefenseZone(s)){
    fireShipCargo(s,null);
    return 'Cargo launched on defense · G11 foul.';
  }
  const status=targetStatus(s);if(status.reason==='occupied')return status.message;
  if(s.robot.held==='cargo'&&status.port?.structure==='ship'){
    if(Math.abs(s.robot.lift-(1.04-s.robot.y))<.03)fireShipCargo(s,status.port.id);
    else s.action={type:'shoot',kind:'cargo',source:'ship-shot',portId:status.port.id,time:0,duration:.12,stage:'raise'};
    return 'Cargo shot — aim with the robot.';
  }
  if(!status.ready){if(s.robot.held){const kind=s.robot.held;if(kind==='hatch'&&keepMissedHatch)return status.message;const g=drop(s);if(kind==='cargo'&&g){g.pendingScore=true;g.sourceAlliance=s.alliance;g.sourceId=s.playerId;return 'Cargo released.';}event(s,'miss',{reason:status.message});return 'Placement missed — the piece fell to the field.';}return status.message;}
  s.assist=scoreApproach(s,status);
  return 'Auto-align engaged. Drive to cancel.';
}
function fireShipCargo(s,portId){judgeCargoLaunch(s);s.flights.push({...launchShipCargo(s.robot,portId),sourceAlliance:s.alliance,sourceId:s.playerId});s.robot.held=null;s.action=null;event(s,'cargo-shot',{portId,physics:true});}
export function collect(s){
  const r=s.robot,p=profileFor(s);
  if(frozen(s)||s.assist||s.action||r.climb)return 'Robot is busy or stopped.';
  if(r.held)return 'One piece at a time. Press Q to drop.';
  if(s.selectedPiece==='cargo'&&p.hatchOnly)return 'This robot carries hatch panels only.';
  const target=intakeTarget(s,p);
  if(target?.type==='floor'){
    const drivers=multiplayerDrivers.get(s);
    if(drivers?.some(driver=>driver!==s&&driver.action?.pieceIndex===target.pieceIndex))return 'The other robot is intaking this piece.';
    s.action={type:'collect',kind:target.kind,time:0,duration:.62,stage:'lower',fromLift:r.lift,source:'floor',pieceIndex:target.pieceIndex};return 'Intaking floor piece…';}
  if(target?.type==='station'){s.assist={type:'station',kind:target.kind,stationZ:target.stationZ,time:0,stage:'approach',stageTime:0};return 'Aligning with the human player station…';}
  if(s.selectedPiece==='hatch'&&!p.floorHatch)return 'This intake cannot retrieve flat hatches. Use a loading station or choose a ground-intake robot.';
  return 'Move the intake near floor cargo or your loading station, then press E.';
}
export function drop(s){
  if(frozen(s)||s.robot.climb)return;
  s.assist=null;s.action=null;const r=s.robot;if(!r.held)return;
  const reach=r.held==='cargo'?.44:.72;
  const p=newPiece(r.held,r.x+Math.sin(r.heading)*reach,r.z+Math.cos(r.heading)*reach,r.y+r.lift);
  const placement=r.held==='hatch'&&r.placementProgress>=.999&&s.ports.find(p=>p.id===r.placementPortId);
  if(placement){const a=portAnchor(placement);Object.assign(p,{x:a.x+a.nx*.025,y:a.y,z:a.z+a.nz*.025});}
  p.vx=r.vx+Math.sin(r.heading)*.65;p.vz=r.vz+Math.cos(r.heading)*.65;
  if(placement){p.vx=placement.nx*.5;p.vz=placement.nz*.5;p.vy=.12;}
  addPiece(s,p);event(s,'drop',{piece:r.held});r.held=null;return p;
}
export function changeLevel(s,level){if(frozen(s)||s.robot.climb)return;s.assist=null;s.robot.level=clamp(level,1,profileFor(s).maxLevel);s.robot.liftTarget=.48+(s.robot.level-1)*.71;}
export function cycleClimbMode(s){
  if(frozen(s)||s.robot.climb||s.assist?.type==='climb'||s.buddyArmed||s.buddyRaised)return;
  s.climbTarget=profileFor(s).climbLevel>=3?(s.climbTarget===3?2:3):2;
}
export function climbZone(s){
  const p=profileFor(s),side=s.alliance==='red'?-1:1,target=clamp(s.climbTarget,2,p.climbLevel),z=target===3?0:(s.robot.z<0?-1.12:1.12);
  const goal={x:side*(s.mode==='match'?6.37:6.24),z,heading:side*Math.PI/2};
  return {...goal,target,near:Math.hypot(s.robot.x-goal.x,s.robot.z-z)<1.45&&side*s.robot.x>5.15&&side*s.robot.x<6.80&&s.robot.y<.18};
}
function beginClimb(s,zone){
  const r=s.robot,side=s.alliance==='red'?-1:1,buddy=!!s.buddyArmed;
  r.pitch=0;r.roll=0;r.vy=0;
  r.climb={time:0,duration:12,stageTime:0,fromX:r.x,fromY:r.y,fromHeading:r.heading,heading:zone.heading,targetX:side*7.51,targetY:zone.target===3?.56:.23,target:zone.target,stage:'prepare',feet:feetFor(r),buddy};
  r.vx=0;r.vz=0;r.driveVelocity=0;r.omega=0;event(s,'climb-start',{level:zone.target});
  // The carrier levels immediately at climb start. Update supported bodies
  // in that same event so the frames never move ahead of their passengers.
  if(buddy)updatePartners(s,profileFor(s),0);
}
export function startClimb(s){
  const r=s.robot;
  if(s.assist?.type==='climb'){s.assist=null;return;}
  if(frozen(s)||s.phase==='sandstorm'||s.action||s.assist||s.buddyRaised)return 'Climb unavailable right now.';
  if(r.climb)return;
  if(s.buddyUnloading||!s.buddyArmed&&s.buddyDeployment>.001)return 'Wait for the platforms and ramps to finish folding.';
  const zone=climbZone(s);if(!zone.near)return 'Climb unavailable — move within the highlighted HAB approach area.';
  if(s.buddyArmed&&(zone.target!==3||s.partners.length!==2||s.partners.some((p,i)=>!p.loaded||!supportedPartner(s,p,i))))return 'Climb unavailable — wait for both partners and select level 3.';
  if(Math.hypot(r.x-zone.x,r.z-zone.z)<.05&&Math.abs(wrap(r.heading-zone.heading))<.04){beginClimb(s,zone);return;}
  s.assist={type:'climb',goal:zone,time:0,stage:'approach',stageTime:0};
  const side=s.alliance==='red'?-1:1;
  const tank=profileFor(s).drive==='tank';
  // Turn and center the tank out on the ramp, then drive straight to the riser.
  if(tank&&s.mode==='match')s.assist.stagingGoal={x:side*6.13,z:zone.z,heading:zone.heading};
  if(side*r.x>6.30)s.assist.clearanceGoal={x:side*(s.assist.stagingGoal?6.13:6.24),z:r.z,heading:r.heading};
}
export function habLevel(s){return platformLevel(s.robot,s.alliance);}
export function deployBuddies(s){
  const p=profileFor(s);if(!p.buddyCapacity||s.buddyArmed)return togglePartners(s,p);
  if(s.assist?.type==='buddy'){s.assist=null;return;}
  if(s.assist||s.robot.climb||frozen(s)||s.phase==='sandstorm'||s.buddyRaised)return 'Buddy loading unavailable right now.';
  const goal={...climbZone(s),z:0,target:3};
  if(!goal.near||Math.abs(s.robot.z)>.7)return 'Buddy loading unavailable — approach the center HAB area.';
  if(Math.hypot(s.robot.x-goal.x,s.robot.z)<.05&&Math.abs(wrap(s.robot.heading-goal.heading))<.04)return togglePartners(s,p);
  s.assist={type:'buddy',goal,time:0,stage:'approach',stageTime:0};
}
function scorePiece(s,p,kind){
  if(p[kind])return false;
  s=scoringDriver(s,p.alliance);
  const points=kind==='hatch'?2:3;
  p[kind]=true;p.cooldown=0;s.score[p.alliance]+=points;if(p.alliance===s.alliance){s.scored[kind]++;s.breakdown.pieces+=points;}
  if(kind==='cargo')p.cargoScored=true;
  if(kind==='hatch'){
    p.nullHatch=false;
    if(s.mode==='match'&&s.phase==='sandstorm'&&p.presetCargo&&p.cargo&&!p.cargoScored){p.cargoScored=true;s.score[p.alliance]+=3;s.breakdown.preset+=3;event(s,'preset-cargo-secured',{portId:p.id,points:3});}
  }
  event(s,'score',{piece:kind,portId:p.id,points});announce(s,`${kind==='hatch'?'Hatch attached':'Cargo retained'} · +${points}`);
}
function aimAtScorePort(s,a,anchor,p,dt){
  const r=s.robot,height=anchor.y-r.y;
  const aligned=stepAlignment(r,p,a,{x:anchor.x+anchor.nx*.91,z:anchor.z+anchor.nz*.91,heading:Math.atan2(-anchor.nx,-anchor.nz)},s.turnScale||1,dt,(vx,vz,step)=>moveRobot(s,vx,vz,step),s.alignTimeScale||1);
  updateLift(r,p,height,dt);
  return aligned&&Math.abs(r.lift-height)<.025;
}
function updateAssist(s,dt){
  if(['climb','buddy'].includes(s.assist.type)){
    const a=s.assist;a.time+=dt;
    if(a.time>10){s.assist=null;announce(s,'Climb alignment timed out — approach the highlighted box again.');return;}
    const r=s.robot,goal=a.clearanceGoal||a.stagingGoal||a.goal;
    const canRotate=heading=>canTraverse(r,{...r,heading})&&habDriveAllowed(s,{...r,heading})&&(!robotBlocked(r.x,r.z,heading)||robotOverlap(r.x,r.z,heading)<robotOverlap(r.x,r.z,r.heading)-1e-8);
    const done=stepAlignment(r,profileFor(s),a,goal,s.turnScale||1,dt,(vx,vz,step)=>moveRobot(s,vx,vz,step),s.alignTimeScale||1,canRotate);
    if(done&&(a.clearanceGoal||a.stagingGoal)){
      if(a.clearanceGoal){delete a.clearanceGoal;a.clearanceComplete=true;}
      else delete a.stagingGoal;
      delete a.navigationStage;delete a.reverse;a.navigationProgress=0;
    }
    else if(done){s.assist=null;if(a.type==='buddy')togglePartners(s,profileFor(s));else beginClimb(s,a.goal);}return;
  }
  if(s.assist.type==='station'){updateStationAssist(s,dt);return;}
  const a=s.assist,r=s.robot,p=profileFor(s),port=s.ports.find(p=>p.id===a.portId),anchor=portAnchor(port,a.kind);
  if(!eligible(s,port,a.kind)){s.assist=null;r.vx=0;r.vz=0;r.driveVelocity=0;announce(s,'Bay already full · choose another bay.');return;}
  a.time+=dt;if(a.time>10){s.assist=null;announce(s,'Auto-align timed out. Approach from the port’s open face.');return;}
  if(aimAtScorePort(s,a,anchor,p,dt)){
    a.stage='transfer';a.stageTime+=dt;r.vx=0;r.vz=0;r.driveVelocity=0;
    if(a.kind==='hatch'){
      r.placementPortId=port.id;
      r.placementProgress=hatchStrokeProgress(a.stageTime);
      r.placementFrame={x:r.x,y:r.y,z:guardrailSafeZ(r.z,r.heading),heading:r.heading,pitch:r.pitch||0,roll:r.roll||0,lift:r.lift};
    }
    if(a.stageTime>=SCORING_TIMING[a.kind]){
      if(a.kind==='hatch'){
        if(nextShotRandom(s)<p.accuracy){scorePiece(s,port,'hatch');r.held=null;}
        else{drop(s);event(s,'mechanism-miss',{piece:'hatch',portId:port.id});announce(s,'Not scored');}
      }
      else if(port.structure==='rocket'&&!cargoOpening(s,port)){
        // Run the same approach/elevator/release, then let enclosure contact
        // bounce the extra ball out of the front. Existing scored cargo stays.
        judgeCargoLaunch(s);
        const g=newPiece('cargo',r.x+Math.sin(r.heading)*.61,r.z+Math.cos(r.heading)*.61,r.y+r.lift);
        g.vx=-anchor.nx*1.8+anchor.nz*.18;g.vz=-anchor.nz*1.8-anchor.nx*.18;g.vy=.35;
        addPiece(s,g);r.held=null;event(s,'cargo-rejected-full',{portId:port.id});announce(s,'Not scored');
      }
      else{
        judgeCargoLaunch(s);
        const start={x:r.x+Math.sin(r.heading)*.61,y:r.y+r.lift,z:r.z+Math.cos(r.heading)*.61};
        const destination=port.structure==='rocket'?routeRocketCargo(s.ports,port,nextShotRandom(s),s.flights.map(f=>f.portId)):port;
        const accurate=nextShotRandom(s)<p.accuracy,duration=accurate?(port.structure==='ship'?.50:.38):.50;
        const depth=port.structure==='ship'?.40:.15;
        const goal=accurate?(port.structure==='ship'?shipCargoRest(port):{x:anchor.x-anchor.nx*depth,y:anchor.y-.04,z:anchor.z-anchor.nz*depth}):{x:anchor.x+anchor.nx*.34+anchor.nz*.24,y:.18+r.y,z:anchor.z+anchor.nz*.34-anchor.nx*.24};
        const final=accurate&&port.structure==='rocket'?(destination.hatch?rocketRest(destination):rocketExit(destination)):goal;
        event(s,'cargo-route',{intendedPortId:port.id,destinationPortId:destination.id,opposite:destination.id!==port.id,accurate});
        s.flights.push({kind:'cargo',sourceAlliance:s.alliance,sourceId:s.playerId,accurate,...start,entryDuration:duration,entry:goal,destination:final,intendedPortId:port.id,vx:(goal.x-start.x)/duration,vy:(goal.y-start.y+4.905*duration*duration)/duration,vz:(goal.z-start.z)/duration,time:0,duration:duration+(accurate&&port.structure==='rocket'?.45:0),portId:destination.id});r.held=null;
      }s.assist=null;
    }
  }else{a.stageTime=0;a.stage='approach';}
}
function aimAtStation(s,dt){
  const a=s.assist,r=s.robot,p=profileFor(s),side=s.alliance==='red'?-1:1;
  const canRotate=heading=>(!robotBlocked(r.x,r.z,heading)||robotOverlap(r.x,r.z,heading)<robotOverlap(r.x,r.z,r.heading)-1e-8);
  // A tank pinned against the shelf needs room for its corners before turning.
  // Back along the current wheel direction until every heading clears the frame.
  if(p.drive==='tank'&&side*r.x>STATION_APPROACH_X+.005&&Math.abs(Math.sin(r.heading))>.25){
    const speed=-side*Math.sign(Math.sin(r.heading))*Math.min(.8/(s.alignTimeScale||1),(side*r.x-STATION_APPROACH_X)/Math.abs(Math.sin(r.heading))/dt);
    r.vx=Math.sin(r.heading)*speed;r.vz=Math.cos(r.heading)*speed;r.driveVelocity=speed;r.omega=0;
    moveRobot(s,r.vx,r.vz,dt);updateLift(r,p,(a.kind==='cargo'?.93:.48)-r.y,dt);return;
  }
  const aligned=stepAlignment(r,p,a,{x:side*STATION_APPROACH_X,z:a.stationZ,heading:side*Math.PI/2},s.turnScale||1,dt,(vx,vz,step)=>moveRobot(s,vx,vz,step),s.alignTimeScale||1,canRotate);
  const height=(a.kind==='cargo'?.93:.48)-r.y;updateLift(r,p,height,dt);
  return aligned&&Math.abs(r.lift-height)<.025;
}
function updateStationAssist(s,dt){
  const a=s.assist,r=s.robot;
  a.time+=dt;
  if(a.time>10){s.assist=null;announce(s,'Station alignment timed out. Approach from the open field.');return;}
  if(aimAtStation(s,dt)){
    a.stage='transfer';a.stageTime+=dt;r.vx=0;r.vz=0;r.driveVelocity=0;
    if(a.stageTime>=.65){r.held=a.kind;event(s,'collect',{piece:a.kind,source:'station'});announce(s,`${a.kind==='hatch'?'Hatch panel':'Cargo'} collected from human player station`);s.assist=null;}
  }else{a.stage='approach';a.stageTime=0;}
}
function updateFlights(s,dt){
  for(const f of s.flights){
    const shooter=multiplayerDrivers.get(s)?.find(driver=>driver.playerId===f.sourceId)||scoringDriver(s,f.sourceAlliance);
    if(f.physics==='ship'){
      const outcome=stepShipCargo(s,f,dt);if(!outcome)continue;f.done=true;
      if(outcome.type==='retained'&&!outcome.port.cargo)scorePiece(shooter,outcome.port,'cargo');
      else{
        const p=outcome.port,g=outcome.type==='rollout'?newPiece('cargo',p.x+p.nx*.23,p.z+p.nz*.23,.48):newPiece('cargo',f.x,f.z,Math.max(CARGO_RADIUS,f.y));
        g.vx=p?p.nx*.35:f.vx;g.vz=p?p.nz*.35:f.vz;g.vy=Math.min(0,f.vy);addPiece(s,g);
        if(outcome.type==='loose'){g.pendingScore=true;g.sourceAlliance=f.sourceAlliance;g.sourceId=f.sourceId;}
        else{event(shooter,'cargo-physical-miss',{portId:f.portId});announce(shooter,'Not scored');}
      }
      continue;
    }
    f.time+=dt;
    if(f.accurate!==false&&f.entry&&f.destination&&f.time>f.entryDuration){
      const t=clamp((f.time-f.entryDuration)/(f.duration-f.entryDuration),0,1),e=t*t*(3-2*t);
      f.x=f.entry.x+(f.destination.x-f.entry.x)*e;f.y=f.entry.y+(f.destination.y-f.entry.y)*e;f.z=f.entry.z+(f.destination.z-f.entry.z)*e;
    }else{f.x+=f.vx*dt;f.y+=f.vy*dt;f.z+=f.vz*dt;f.vy-=9.81*dt;}
    if(f.time>=f.duration){
      const p=s.ports.find(p=>p.id===f.portId);
      if(f.accurate!==false&&p&&!p.cargo&&(p.hatch||(p.structure==='ship'&&s.phase==='sandstorm')))scorePiece(shooter,p,'cargo');
      else{
        // Start beyond the chosen face, so enclosure contact cannot shove the
        // rejected ball back through the center or out of the intended face.
        const out=f.accurate===false?{x:f.x,y:f.y,z:f.z}:p?.structure==='rocket'?rocketExit(p):{x:f.x,z:f.z,y:f.y};
        const g=newPiece('cargo',out.x,out.z,out.y);g.vx=f.accurate===false?f.vx*.55:p?.nx*.9||f.vx*.25;g.vz=f.accurate===false?f.vz*.55:p?.nz*.9||f.vz*.25;g.vy=f.accurate===false?f.vy:0;addPiece(s,g);
        event(shooter,f.accurate===false?'mechanism-miss':'cargo-rollout',{piece:'cargo',portId:f.portId,intendedPortId:f.intendedPortId||f.portId});announce(shooter,'Not scored');
      }
    }
  }
  for(let i=s.flights.length-1;i>=0;i--)if(s.flights[i].done||s.flights[i].time>=s.flights[i].duration)s.flights.splice(i,1);
}
function updatePieces(s,dt,previousBodies,drivers){
 updateGamePieces(s,dt,drivers?profileFor:profileFor(s),previousBodies,drivers);
 for(const g of s.pieces)if(g.pendingScore){
  // A raised release can still fall through an upper ship opening. Only a
  // retained flight or an actual return to carpet resolves that attempt.
  if(!g.active)delete g.pendingScore;
  else if(g.y<=CARGO_RADIUS+.015||g.grounded&&Math.hypot(g.vx,g.vy,g.vz)<.025){delete g.pendingScore;const shooter=multiplayerDrivers.get(s)?.find(driver=>driver.playerId===g.sourceId)||scoringDriver(s,g.sourceAlliance);event(shooter,'cargo-physical-miss');announce(shooter,'Not scored');}
 }
}
function updateClimbPose(s,dt){
  const r=s.robot,c=r.climb;updateLift(r,profileFor(s),Math.max(.76-r.y,.48),dt);
  if(c.stage==='prepare'&&r.lift+r.y>=.73&&(!c.buddy||s.buddyRampFold>=.999)){c.stage='lift';c.stageTime=0;}
  return advanceClimb(r,c,dt);
}
function updateClimb(s,dt){
  const r=s.robot,c=r.climb;
  if(updateClimbPose(s,dt)){if(c.buddy)s.buddyRaised=true;event(s,'climb-complete',{level:c.target,buddy:c.buddy});announce(s,`HAB level ${c.target} reached${c.buddy?' with both partners supported':''}.`);r.climb=null;}
}
function stopForReset(s){
  s.transitionDone=true;
  for(const robot of [s.robot,...s.partners]){
    robot.vx=0;robot.vz=0;robot.omega=0;robot.impactOmega=0;
    if(robot.bumpCoast)robot.bumpCoast=0;
  }
  s.robot.driveVelocity=0;s.robot.liftVelocity=0;
}
function beginReset(s){
  stopForReset(s);
  // At Sandstorm's end uncovered cargo-ship bays tip and release their cargo.
  for(const port of s.ports){
    if(port.structure!=='ship'||!port.cargo||port.hatch)continue;
    const points=port.presetCargo&&!port.cargoScored?0:3;
    const owner=scoringDriver(s,port.alliance);
    s.score[port.alliance]-=points;
    if(port.alliance===owner.alliance){
      if(port.presetCargo)owner.breakdown.preset-=points;
      else{
        owner.breakdown.pieces-=points;
        owner.scored.cargo=Math.max(0,owner.scored.cargo-1);
      }
    }
    port.cargo=false;
    port.presetCargo=false;
    port.cargoScored=false;
    addPiece(s,beginShipSpill(port));
    event(owner,'cargo-spill',{portId:port.id,points:-points});
  }
  announce(s,'Field reset · 3 seconds · robots stopped');
}
function settleMatch(s,dt){
  const r=s.robot;
  if(!s.habEvaluationAt){
    const moving=!!r.climb||Math.hypot(r.vx,r.vz,r.vy||0,r.omega||0,r.impactOmega||0)>.02||s.partners.some(p=>Math.hypot(p.vx||0,p.vz||0,p.impactOmega||0)>.02)||s.flights.length>0||s.pieces.some(g=>g.active&&Math.hypot(g.vx||0,g.vz||0,g.vy||0)>.02);
    if(!moving)return false;
    s.habEvaluationAt=158;s.assist=null;s.action=null;r.liftVelocity=0;
    event(s,'match-disabled');announce(s,'Time expired · assessing final position');
  }
  if(s.elapsed>=s.habEvaluationAt-1e-8)return false;
  s.phase='settling';
  coastRobot(s,dt);resolveRobots(s);updateFlights(s,dt);updatePieces(s,dt);return true;
}
function coastRobot(s,dt){
  const r=s.robot;
  // Disable powered climbing/steering. The deployed lift holds its physical
  // pose; it must not finish a climb or retract low supports after the horn.
  if(!r.climb){r.vx*=Math.exp(-dt*12);r.vz*=Math.exp(-dt*12);moveRobot(s,r.vx,r.vz,dt);}
  else {r.vx=0;r.vz=0;r.driveVelocity=0;}
  r.omega=0;r.liftVelocity=0;
  for(const body of [r,...s.partners])if(body!==r&&!body.loaded){body.omega=0;body.vx=(body.vx||0)*Math.exp(-dt*10);body.vz=(body.vz||0)*Math.exp(-dt*10);const x=body.x+body.vx*dt,z=body.z+body.vz*dt;if(partnerCanMove(body,x,z)){body.x=x;body.z=z;}else{body.vx=0;body.vz=0;}}
  for(const body of [r,...s.partners])if(!(body===r?r.climb:body.loaded))stepImpactRotation(body,dt,heading=>partnerCanMove(body,body.x,body.z,heading));
  updatePartners(s,profileFor(s),0,partnerCanMove);
}
function finish(s){
  const awarded=!!s.rules?.habAwards[s.playerId],level=awarded?3:habLevel(s),points=s.exitedHab||awarded?[0,3,6,12][level]:0,buddy=buddyBonus(s);s.breakdown.hab=points;s.breakdown.buddy=buddy;s.habPoints??={red:0,blue:0};s.habPoints[s.alliance]=(multiplayerDrivers.has(s)?s.habPoints[s.alliance]:0)+points+buddy;s.score[s.alliance]+=points+buddy;s.mode='finished';s.phase='finished';s.robot.vx=0;s.robot.vz=0;
  s.robot.driveVelocity=0;s.robot.liftVelocity=0;s.rankingPoints=rankingPoints(s);event(s,'match-end',{habLevel:level,habPoints:points});announce(s,`Match complete · HAB +${points}`);
}
export function finishPractice(s){if(s.mode==='sandbox'){s.matchType='practice';finish(s);}}
export function tick(s,input={},dt=1/60){
  if(s.mode==='finished')return;
  dt=clamp(dt,0,1/30);s.elapsed+=dt;s.phase=phaseAt(s);s.matchTime=s.mode==='match'?Math.min(150,s.elapsed-Math.min(3,Math.max(0,s.elapsed-15))):s.elapsed;
  if(s.phase==='finished'||s.phase==='settling'){s.matchTime=150;if(settleMatch(s,dt))return;s.elapsed=s.habEvaluationAt||153;finish(s);return;}
  if(s.phase==='field-reset'){
    if(!s.transitionDone)beginReset(s);s.robot.vx=0;s.robot.vz=0;s.robot.omega=0;updateFlights(s,dt);updatePieces(s,dt);return;
  }
  const previousBodies=[s.robot,...s.partners].map(bodyPose);
  for(const port of s.ports)port.cooldown=Math.max(0,port.cooldown-dt);
  input=autoInput(s,input,dt,applyDuelAction);
  advanceRobot(s,input,dt);
  if(dt>0&&s.rules)judgeMatch([s],previousBodies,{[s.playerId]:input},[],profileFor,robotBlocked,dt);
  updateFlights(s,dt);updatePieces(s,dt,previousBodies);
}
function bodyPose({x,y,z,heading,pitch=0,roll=0}){return {x,y,z,heading,pitch,roll};}
function tryDriveHeading(s,r,heading){
  const angle=Math.abs(wrap(heading-r.heading));
  if(angle<1e-10)return true;
  const fits=(x,z)=>{
    const pose={...r,x,z,heading},overlap=robotOverlap(x,z,heading);
    return (overlap<=1e-9||overlap<robotOverlap(r.x,r.z,r.heading)-1e-8)&&!heldCargoBlocked(r,x,z,heading)&&
      habDriveAllowed(s,pose,r)&&canTraverse(r,pose)&&assemblyFits(s,pose);
  };
  if(fits(r.x,r.z)){r.heading=heading;return true;}
  // As a corner reaches the rail, shift just far enough inward to keep turning.
  const clear=wallClearCenter(r,r.x,r.z,heading);
  const shift=Math.hypot(clear.x-r.x,clear.z-r.z);
  if(shift<=1e-9||shift>.68*angle+.018||!fits(clear.x,clear.z))return false;
  Object.assign(r,clear,{heading});
  return true;
}
function manualDrive(s,p,input,dt){
  const r=s.robot,oldHeading=r.heading;
  const bumped=r.bumpCoast>0;
  let neutralBrake=bumped?1.55:1.8;
  if(bumped){
    r.bumpCoast=Math.max(0,r.bumpCoast-dt);
    // Let the ramp carry a bump's downhill momentum while the wheels coast.
    if(r.y<.23&&(r.pitch||r.roll)){
      const sin=Math.sin(oldHeading),cos=Math.cos(oldHeading);
      const descent=r.pitch*(r.vx*sin+r.vz*cos)-r.roll*(r.vx*cos-r.vz*sin);
      if(descent>.02)neutralBrake=.85;
    }
  }
  updateDrive(r,p,input,s.speedScale,s.turnScale||1,s.acceleration||12,s.driveFrame,dt,neutralBrake);
  if(s.buddyDeployment>.02){const delta=wrap(r.heading-oldHeading);r.heading=oldHeading+clamp(delta,-.35*dt,.35*dt);r.omega=clamp(r.omega,-.35,.35);}
  const heading=r.heading;r.heading=oldHeading;
  if(!tryDriveHeading(s,r,heading))r.omega=0;
  if(p.drive==='tank'){
    r.vx=Math.sin(r.heading)*r.driveVelocity;
    r.vz=Math.cos(r.heading)*r.driveVelocity;
  }
  moveRobot(s,r.vx,r.vz,dt,p.drive==='swerve');
}
function impactTurn(s,r,dt,{driven,room=false}){
  stepImpactRotation(r,dt,heading=>{
    const fits=(x,z)=>partnerCanMove(r,x,z,heading)&&(r!==s.robot||habDriveAllowed(s,{...r,x,z,heading}));
    if(fits(r.x,r.z))return true;
    if(!room)return false;
    // When a corner sweeps into a wall or HAB riser, the center can shift
    // just far enough to pivot around that contact instead of losing all yaw.
    let clearance=Math.min(.05,.68*Math.abs(wrap(heading-r.heading))+.002),direction;
    for(const [dx,dz] of pivotDirections){
      if(!fits(r.x+dx*clearance,r.z+dz*clearance))continue;
      let lo=0,hi=clearance;
      for(let i=0;i<6;i++){
        const mid=(lo+hi)/2;
        if(fits(r.x+dx*mid,r.z+dz*mid))hi=mid;else lo=mid;
      }
      clearance=hi;direction=[dx,dz];
    }
    if(!direction)return false;
    r.x+=direction[0]*clearance;r.z+=direction[1]*clearance;
    return true;
  },{driven,passiveDamping:room?roomImpactDamping:7});
}
function previewPeerMotion(peer,dt){
  if(peer.climb)return;
  const s={mode:'match',alliance:peer.alliance,robot:peer,partners:[]};
  impactTurn(s,peer,dt,{driven:Math.abs(peer.omega||0)>.15,room:true});
  tryDriveHeading(s,peer,wrap(peer.heading+(peer.omega||0)*dt));
  const x=peer.x+(peer.vx||0)*dt,z=peer.z+(peer.vz||0)*dt;
  if(partnerCanMove(peer,x,z)&&habDriveAllowed(s,{...peer,x,z})){peer.x=x;peer.z=z;}
}
// Predict local poses. Only the room can attach a hatch, release a shot or award points.
export function predictRoomDrive(s,input,dt){
  const r=s.robot;
  if(frozen(s)||s.assist?.type&&s.assist.type!=='station')return;
  if(r.climb){
    if(!s.predictedClimbDone)s.predictedClimbDone=updateClimbPose(s,dt);
    return;
  }
  const previous={...r};
  const p=profileFor(s);
  impactTurn(s,r,dt,{driven:Math.abs(input.turn||0)>.08,room:true});
  if(s.assist){
    const a=s.assist;
    if(a.stage!=='approach')return;
    a.time+=dt;
    if(a.type==='station')aimAtStation(s,dt);
    else{
      const port=s.ports.find(port=>port.id===a.portId);
      if(port)aimAtScorePort(s,a,portAnchor(port,a.kind),p,dt);
    }
  }else{
    manualDrive(s,p,input,dt);
    if(s.action?.type==='shoot')updateLift(r,p,1.04-r.y,dt);
  }
  if(s.predictPeers){
    s.peerPreviewTime=(s.peerPreviewTime||0)+dt;
    const nearby=s.remoteRobots.filter(other=>Math.abs(other.x-r.x)<1.85&&Math.abs(other.z-r.z)<1.85);
    if(s.peerPreviewTime<.15)for(const other of nearby)previewPeerMotion(other,dt);
    resolveRobotContacts([r,...nearby],roomContactRules(body=>body===r?s:{mode:s.mode,alliance:body.alliance}));
  }else{
    for(const other of s.remoteRobots){
      const contact=bumperContact(r,other);
      if(contact&&contact.depth>(bumperContact(previous,other)?.depth||0)+1e-5){
        Object.assign(r,previous,{vx:0,vz:0,omega:0,driveVelocity:0});
        break;
      }
    }
  }
  if(s.predictCargo)previewCargoPush(s,previous,p,dt);
}
function advanceRobot(s,input,dt){
  const r=s.robot,p=profileFor(s);
  if(!(s.assist?.kind==='hatch'&&s.assist.stage==='transfer')&&r.placementProgress){
    r.placementProgress=Math.max(0,r.placementProgress-dt/SCORING_TIMING.hatchRetract);
    if(!r.placementProgress){delete r.placementPortId;delete r.placementFrame;}
  }
  r.massKg=s.massKg;
  for(const body of [r,...s.partners]){
   const held=body===r?!!r.climb||s.buddyUnloading||s.buddyRaised:!!body.loaded;
   if(held)body.impactOmega=0;
   else{
    const roomDriver=body===r&&multiplayerDrivers.has(s);
    impactTurn(s,body,dt,{driven:body===r&&(!roomDriver||Math.abs(input.turn||0)>.08),room:roomDriver});
   }
  }
  const manual=Math.abs(input.forward||0)+Math.abs(input.strafe||0)+Math.abs(input.turn||0)>.01;
  if(manual&&s.assist){const transferring=s.assist.type!=='station'&&s.assist.stage==='transfer'&&s.assist.stageTime>.25;s.assist=null;if(transferring)drop(s);announce(s,transferring?'Transfer interrupted — piece dropped.':'Manual control — auto-align cancelled.');}
  if(r.climb)updateClimb(s,dt);
  else if(s.assist)updateAssist(s,dt);
  else if(s.buddyRaised||s.buddyUnloading){r.vx=0;r.vz=0;r.driveVelocity=0;r.omega=0;}
  else{
    manualDrive(s,p,input,dt);
    const desiredLift=s.action?.type==='shoot'?1.04-r.y:s.action?.source==='floor'?(s.action.kind==='hatch'?(s.action.stage==='lower'?.12:.33):.19):.48+(r.level-1)*.71;updateLift(r,p,desiredLift,dt);
  }
  if(s.action?.source==='floor'&&!floorPickupReach(r,s.pieces[s.action.pieceIndex])){
    const a=s.action,g=s.pieces[a.pieceIndex];
    if(g?.active&&a.stage==='transfer'){
      const t=clamp(a.time/a.duration,0,1);g.x+=(r.x+Math.sin(r.heading)*.59-g.x)*t;g.z+=(r.z+Math.cos(r.heading)*.59-g.z)*t;g.y=Math.max(g.y,g.y+(r.y+r.lift-g.y)*t);g.vx=r.vx*.2;g.vz=r.vz*.2;g.vy=0;
    }
    s.action=null;announce(s,'Piece moved out of the intake.');
  }
  if(s.action?.type==='shoot'){const a=s.action;if(Math.abs(r.lift-r.liftTarget)<.025){a.time+=dt;if(a.time>=a.duration)fireShipCargo(s,a.portId);}}
  else if(s.action){const a=s.action;
    if(a.source==='floor'&&a.stage==='lower'){if(Math.abs(r.lift-r.liftTarget)<.025){a.stage='transfer';a.time=0;}}
    else a.time+=dt;
    if(a.time>=a.duration){const piece=a.pieceIndex===undefined?null:s.pieces[a.pieceIndex];
      if(piece&&floorPickupReach(r,piece)){r.held=a.kind;if(piece)piece.active=false;event(s,'collect',{piece:a.kind,source:a.source});announce(s,`${a.kind==='hatch'?'Hatch panel':'Cargo'} collected`);}else announce(s,'Piece moved out of the intake.');s.action=null;
    }
  }
  if(s.mode==='match'&&s.phase==='sandstorm'&&!s.sandstormAwarded&&crossedHabLine(r,s.alliance)){const points=s.startingLevel===2?6:3;s.sandstormAwarded=true;s.breakdown.sandstorm+=points;s.score[s.alliance]+=points;event(s,'hab-exit',{points});announce(s,`Sandstorm bonus · +${points}`);}
  if(crossedHabLine(r,s.alliance))s.exitedHab=true;updatePartners(s,p,dt,partnerCanMove);resolveRobots(s);securePartners(s);
}
// Every driver owns a robot and mechanism state. The room contains one field.
const sharedKeys=['ports','pieces','score','flights','habPoints','rules'];
export function linkMatch(field,drivers){
  for(const driver of drivers){
    Object.assign(driver,field);
    multiplayerDrivers.set(driver,drivers);
  }
  return drivers;
}
export function createRoomMatch(players,settings){
  const starts=assignedStarts(players),options=roomOptions(settings);
  const drivers=players.map(player=>{
    const profile=profileFor(player);
    const startPose=roomStart(profile,player,starts.get(player.id));
    const driver=createState(player.profileId,player.alliance,player.handling?.speedScale,settings?.practice?'sandbox':'match',{
      ...options,matchType:settings?.matchType??options.matchType,...player.handling,autoPlan:player.autoPlan,preload:player.preload??settings?.preload,shipPresets:settings?.shipPresets,startingLevel:startPose.level,startPose
    });
    driver.playerId=player.id;
    if(settings?.practice&&player.preload!=='none')driver.robot.held=normalizePreload(player.preload??settings.preload,profile);
    driver.partners=[];
    return driver;
  });
  const field=Object.fromEntries(sharedKeys.map(key=>[key,drivers[0][key]]));
  linkMatch(field,drivers);
  return {field,drivers};
}
export function serializeRoomMatch({field,drivers}){
  return {field,drivers:drivers.map(driver=>{
    const copy={...driver,events:[]};
    for(const key of sharedKeys)delete copy[key];
    return copy;
  })};
}
export function tickRoomMatch(drivers,inputs,dt=1/60){
  const world=drivers[0];
  if(world.mode==='finished')return;
  world.elapsed+=dt;
  const phase=phaseAt(world);
  for(const driver of drivers){
    driver.elapsed=world.elapsed;
    driver.phase=phase;
    driver.matchTime=Math.min(150,world.elapsed-Math.min(3,Math.max(0,world.elapsed-15)));
  }
  const previous=drivers.map(driver=>bodyPose(driver.robot));
  if(world.mode==='match'&&phase!=='sandstorm'&&!world.transitionDone){
    beginReset(world);
    for(const driver of drivers.slice(1)){stopForReset(driver);announce(driver,world.notice);}
  }
  if(phase==='finished'||phase==='settling'){
    if(!world.habEvaluationAt){
      for(const driver of drivers){
        driver.habEvaluationAt=158;
        driver.assist=null;
        driver.action=null;
        announce(driver,'Time expired · assessing final position');
      }
    }
    if(world.elapsed>=158-1e-8){
      for(const driver of drivers){driver.elapsed=158;finish(driver);}
      const finalRanking=rankingPoints(world);
      for(const driver of drivers)driver.rankingPoints=finalRanking;
      return;
    }
    for(const driver of drivers){driver.phase='settling';coastRobot(driver,dt);}
  }else if(phase!=='field-reset'){
    for(const port of world.ports)port.cooldown=Math.max(0,port.cooldown-dt);
    inputs={...inputs};
    for(const driver of drivers){
      inputs[driver.playerId]=autoInput(driver,inputs[driver.playerId]||{},dt,applyDuelAction);
      advanceRobot(driver,inputs[driver.playerId],dt);
    }
  }
  const bodies=drivers.map(driver=>driver.robot),rules=roomContactRules(robot=>drivers.find(driver=>driver.robot===robot));
  if(phase!=='field-reset'){
    const contacts=[];
    if(world.rules&&phase!=='settling')rules.onContact=(i,j,contact)=>contacts.push([i,j,contact]);
    resolveRobotContacts(bodies,rules);
    if(dt>0&&rules.onContact)judgeMatch(drivers,previous,inputs,contacts,profileFor,robotBlocked,dt);
  }
  updateFlights(world,dt);
  updatePieces(world,dt,previous,drivers);
  if(phase!=='field-reset'&&!separateRobotBumpers(bodies,rules)){
    // A pin against the field can have no legal separating translation.
    // Keep the last legal footprint instead of carrying overlap into the next tick.
    for(let i=0;i<bodies.length;i++){
      const robot=bodies[i];
      if(!robot.climb&&bodies.some(other=>other!==robot&&bumperContact(robot,other))){
        Object.assign(robot,previous[i],{vx:0,vz:0,omega:0,driveVelocity:0});
      }
    }
    separateRobotBumpers(bodies,rules);
  }
}
export function applyDuelAction(driver,action){
  if(frozen(driver))return;
  const commands={intake:collect,score:s=>place(s,{keepMissedHatch:true}),drop,climb:startClimb,'climb-mode':cycleClimbMode};
  if(Object.hasOwn(commands,action)){
    const message=commands[action](driver);
    if(typeof message==='string')announce(driver,message);
  }else if(['level-1','level-2','level-3'].includes(action)){
    changeLevel(driver,Number(action.at(-1)));
  }else if(['piece-hatch','piece-cargo','piece-toggle'].includes(action)){
    const piece=action==='piece-toggle'?(driver.selectedPiece==='hatch'?'cargo':'hatch'):action.slice(6);
    if(piece==='cargo'&&profileFor(driver).hatchOnly)announce(driver,'This robot only handles hatch panels.');
    else driver.selectedPiece=piece;
  }
}
export const snapshot=s=>JSON.parse(JSON.stringify(s));
export function validateReplay(data){
  if(!['deepspacesim-replay-v1','deepspacesim-replay-v2'].includes(data?.format)||!Array.isArray(data.frames)||!data.frames.length||data.frames.length>4600)throw Error('Choose a DeepSim replay file.');
  let previous=-1;
  const frames=data.frames.map(frame=>{
    const s=frame.state,r=s?.robot;
    if(!Number.isFinite(frame.time)||frame.time<previous||frame.time>1e7||!s||!PROFILES.some(p=>p.id===s.profileId)||!['red','blue'].includes(s.alliance))throw Error('Invalid replay frame.');
    previous=frame.time;
    if(!r||!['x','z','heading'].every(k=>Number.isFinite(r[k]))||Math.abs(r.x)>10||Math.abs(r.z)>6||![1,2,3].includes(r.level)||![null,'hatch','cargo'].includes(r.held))throw Error('Invalid replay robot.');
    if(!Array.isArray(s.ports)||s.ports.length!==40||!Array.isArray(s.pieces)||s.pieces.length>500||!s.pieces.every(g=>Number.isFinite(g.x)&&Number.isFinite(g.z)&&Math.abs(g.x)<20&&Math.abs(g.z)<10))throw Error('Invalid replay field.');
    const clean=createState(s.profileId,s.alliance,clamp(Number(s.speedScale)||1,.7,1.25));
    clean.climbTarget=s.climbTarget===2?2:profileFor(clean).climbLevel;
    clean.alignTimeScale=clamp(Number(s.alignTimeScale)||1,.5,2);clean.turnScale=clamp(Number(s.turnScale)||1,.75,2);clean.acceleration=clamp(Number(s.acceleration)||12,2.4,18);clean.massKg=normalizeHandling(profileFor(clean),s).massKg;clean.driveFrame='camera';clean.buddyUnloading=!!s.buddyUnloading;clean.buddyArmed=!!s.buddyArmed;clean.buddyRaised=!!s.buddyRaised;clean.buddyRampFold=Number.isFinite(s.buddyRampFold)?clamp(s.buddyRampFold,0,1):(s.robot?.climb?.buddy||s.buddyRaised?1:0);clean.buddyDeployment=clamp(Number(s.buddyDeployment)||0,0,1);
    Object.assign(clean.robot,{x:r.x,z:r.z,heading:r.heading,level:r.level,held:r.held,pitch:clamp(Number(r.pitch)||0,-.75,.75),roll:clamp(Number(r.roll)||0,-.7,.7),impactOmega:clamp(Number(r.impactOmega)||0,-20,20),omega:clamp(Number(r.omega)||0,-10,10),y:clamp(Number(r.y)||0,0,1),lift:clamp(Number(r.lift)||.48,.10,2.5),liftTarget:clamp(Number(r.liftTarget)||Number(r.lift)||.48,.10,2.5),liftVelocity:clamp(Number(r.liftVelocity)||0,-2,2)});
    clean.robot.placementProgress=clamp(Number(r.placementProgress)||0,0,1);if(clean.ports.some(p=>p.id===r.placementPortId))clean.robot.placementPortId=r.placementPortId;
    const placement=r.placementFrame;
    if(clean.robot.placementPortId&&placement&&['x','y','z','heading','pitch','roll','lift'].every(key=>Number.isFinite(placement[key]))){
      clean.robot.placementFrame={x:clamp(placement.x,-10,10),y:clamp(placement.y,0,1),z:clamp(placement.z,-6,6),
        heading:wrap(placement.heading),pitch:clamp(placement.pitch,-.75,.75),roll:clamp(placement.roll,-.7,.7),lift:clamp(placement.lift,.1,2.5)};
    }
    for(let i=0;i<40;i++){clean.ports[i].hatch=!!s.ports[i].hatch;clean.ports[i].cargo=!!s.ports[i].cargo;for(const flag of ['presetCargo','cargoScored','nullHatch'])clean.ports[i][flag]=!!s.ports[i][flag];}
    clean.pieces=s.pieces.map(g=>({...newPiece(g.kind==='hatch'?'hatch':'cargo',g.x,g.z),y:clamp(Number(g.y)||CARGO_RADIUS,.005,4),spin:Number(g.spin)||0,rx:Number(g.rx)||0,ry:Number(g.ry)||0,rz:Number(g.rz)||0,active:!!g.active,staged:!!g.staged&&DEPOTS.some(d=>d.id===g.depotId),depotId:DEPOTS.some(d=>d.id===g.depotId)?g.depotId:undefined,depotSquash:g.depotSquash===.86?.86:1,...(g.kind==='cargo'&&g.pendingScore===true?{pendingScore:true}:{})}));
    s.pieces.forEach((g,i)=>{
      const squash=Math.hypot(g.squashX,g.squashY,g.squashZ);
      if(g.kind==='cargo'&&squash>0&&squash<=.12)Object.assign(clean.pieces[i],{squashX:g.squashX,squashY:g.squashY,squashZ:g.squashZ});
    });
    if(r.climb&&['time','duration','fromX','fromY','targetX','targetY','target'].every(k=>Number.isFinite(r.climb[k]))&&r.climb.duration>0&&r.climb.duration<20&&[2,3].includes(r.climb.target)&&['prepare','lift','traverse','land','retract'].includes(r.climb.stage))clean.robot.climb={time:clamp(r.climb.time,0,20),duration:r.climb.duration,fromX:clamp(r.climb.fromX,-9,9),fromY:clamp(r.climb.fromY,0,1),targetX:clamp(r.climb.targetX,-9,9),targetY:clamp(r.climb.targetY,0,1),target:r.climb.target,stage:r.climb.stage,stageTime:clamp(Number(r.climb.stageTime)||0,0,20),heading:clamp(Number(r.climb.heading)||r.heading,-10,10),fromHeading:clamp(Number(r.climb.fromHeading)||r.heading,-10,10),buddy:!!r.climb.buddy,feet:Array.isArray(r.climb.feet)&&r.climb.feet.length===4?r.climb.feet.map(f=>({x:clamp(Number(f.x)||0,-.4,.4),z:clamp(Number(f.z)||0,-.4,.4),y:clamp(Number(f.y)||0,0,1.2)})):feetFor(clean.robot)};
    if(Array.isArray(s.flights)&&s.flights.length<=20)clean.flights=s.flights.filter(f=>['x','y','z','vx','vy','vz','time','duration'].every(k=>Number.isFinite(f[k]))&&(clean.ports.some(p=>p.id===f.portId)||f.physics==='ship'&&f.portId===null)).map(f=>({kind:'cargo',x:clamp(f.x,-10,10),y:clamp(f.y,0,5),z:clamp(f.z,-6,6),vx:clamp(f.vx,-20,20),vy:clamp(f.vy,-20,20),vz:clamp(f.vz,-20,20),time:clamp(f.time,0,10),duration:clamp(f.duration,.01,10),accurate:f.accurate!==false,portId:f.portId,physics:f.physics==='ship'?'ship':undefined,fromLoose:f.fromLoose===true||undefined,enteredPortId:clean.ports.some(p=>p.id===f.enteredPortId)?f.enteredPortId:undefined}));
    if(profileFor(clean).buddyCapacity&&Array.isArray(s.partners)&&s.partners.length<=2)clean.partners=s.partners.filter(p=>['x','y','z','heading'].every(k=>Number.isFinite(p[k]))).map((p,i)=>({id:`partner-${i}`,x:clamp(p.x,-9,9),z:clamp(p.z,-5,5),y:clamp(p.y,0,1),heading:wrap(p.heading),loaded:!!p.loaded,exited:!!p.exited,massKg:clamp(Number(p.massKg)||(i===0?64:68),35,85),impactOmega:clamp(Number(p.impactOmega)||0,-20,20),omega:clamp(Number(p.omega)||0,-10,10),vx:clamp(Number(p.vx)||0,-6,6),vz:clamp(Number(p.vz)||0,-6,6),pitch:clamp(Number(p.pitch)||0,-.75,.75),roll:clamp(Number(p.roll)||0,-.7,.7),supportHostY:clamp(Number(p.supportHostY)||0,0,1),stage:p.loaded?'loaded':'idle'}));
    if(s.action?.source==='floor'&&['hatch','cargo'].includes(s.action.kind)&&Number.isInteger(s.action.pieceIndex)&&s.action.pieceIndex>=0&&s.action.pieceIndex<clean.pieces.length)clean.action={type:'collect',kind:s.action.kind,source:'floor',stage:s.action.stage==='lower'?'lower':'transfer',fromLift:clamp(Number(s.action.fromLift)||.48,.10,2.5),time:clamp(Number(s.action.time)||0,0,2),duration:clamp(Number(s.action.duration)||.62,.01,2),pieceIndex:s.action.pieceIndex};
    if(s.action?.type==='shoot'&&clean.ports.some(p=>p.id===s.action.portId&&p.structure==='ship'))clean.action={type:'shoot',kind:'cargo',source:'ship-shot',stage:'raise',time:clamp(Number(s.action.time)||0,0,.12),duration:.12,portId:s.action.portId};
    const a=s.assist;
    if(a?.type==='climb'&&a.goal&&['x','z','heading','target'].every(k=>Number.isFinite(a.goal[k]))&&[2,3].includes(a.goal.target))clean.assist={type:'climb',goal:{x:clamp(a.goal.x,-8,8),z:clamp(a.goal.z,-1.2,1.2),heading:wrap(a.goal.heading),target:a.goal.target},time:clamp(Number(a.time)||0,0,10),stage:'approach',stageTime:0};
    if(a&&['hatch','cargo'].includes(a.kind)&&Number.isFinite(a.stageTime)&&Number.isFinite(a.time)){
      if(a.type==='station'&&[-2.85,2.85].includes(a.stationZ))clean.assist={type:'station',kind:a.kind,stationZ:a.stationZ,time:clamp(a.time,0,20),stage:a.stage==='transfer'?'transfer':'approach',stageTime:clamp(a.stageTime,0,1)};
      else if(clean.ports.some(p=>p.id===a.portId))clean.assist={kind:a.kind,portId:a.portId,time:clamp(a.time,0,20),stage:a.stage==='transfer'?'transfer':'approach',stageTime:clamp(a.stageTime,0,1)};
    }
    if(clean.assist&&a){clean.assist.navigationProgress=clamp(Number(a.navigationProgress)||0,0,1);clean.assist.liftDistance=clamp(Number(a.liftDistance)||0,0,3);if(a.clearanceGoal)clean.assist.clearanceGoal={...clean.assist.goal};clean.assist.clearanceComplete=!!a.clearanceComplete;}
    clean.score={red:clamp(Number(s.score?.red)||0,0,99999),blue:clamp(Number(s.score?.blue)||0,0,99999)};clean.scored={hatch:clamp(Number(s.scored?.hatch)||0,0,9999),cargo:clamp(Number(s.scored?.cargo)||0,0,9999)};
    if(s.rules){
      clean.rules=newMatchRules();
      for(const team of ['red','blue']){
        clean.rules.points[team]=clamp(Number(s.rules.points?.[team])||0,0,99999);
        clean.rules.rocketRP[team]=s.rules.rocketRP?.[team]===true;
      }
      const last=s.rules.latest;
      if(last&&Object.hasOwn(foulDescriptions,last.rule)&&['red','blue'].includes(last.team)&&[3,10].includes(last.points)&&Number.isFinite(last.time))
        clean.rules.latest={rule:last.rule,team:last.team,beneficiary:last.team==='red'?'blue':'red',points:last.points,time:last.time};
    }
    clean.mode=['match','finished','sandbox'].includes(s.mode)?s.mode:'sandbox';clean.matchType=['qualification','playoff','practice'].includes(s.matchType)?s.matchType:clean.mode==='sandbox'?'practice':'qualification';clean.habPoints={red:clamp(Number(s.habPoints?.red)||0,0,100),blue:clamp(Number(s.habPoints?.blue)||0,0,100)};clean.rankingPoints=clean.mode==='finished'?rankingPoints(clean):null;clean.habEvaluationAt=Number.isFinite(s.habEvaluationAt)?clamp(s.habEvaluationAt,153,158):undefined;clean.matchTime=clamp(Number(s.matchTime)||0,0,150);clean.elapsed=frame.time;clean.phase=s.phase||'sandbox';clean.breakdown=s.breakdown&&Object.values(s.breakdown).every(Number.isFinite)?s.breakdown:clean.breakdown;
    return {time:frame.time,state:clean};
  });return {format:'deepspacesim-replay-v2',frames};
}
