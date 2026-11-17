import {SCORING_TIMING} from './scoring-timing.js';
import {STATION_Z,STATION_APPROACH_X} from './loading-stations.js';
export const INTAKE_RANGE=.90,STATION_ALIGN_RANGE=.45;
export function floorPickupReach(r,g){
 if(!g?.active)return false;
 const dx=g.x-r.x,dz=g.z-r.z,d=Math.hypot(dx,dz),forward=dx*Math.sin(r.heading)+dz*Math.cos(r.heading);
 const gripX=r.x+Math.sin(r.heading)*.59,gripZ=r.z+Math.cos(r.heading)*.59;
 return d<=.95&&forward/Math.max(.01,d)>.1&&Math.hypot(g.x-gripX,g.z-gripZ)<=.62&&g.y-r.y<.6;
}
export function intakeTarget(s,profile){
  const r=s.robot;if(r.held||r.climb)return null;
  if(s.action?.source==='floor'){const i=s.action.pieceIndex,g=s.pieces[i];return floorPickupReach(r,g)?{type:'floor',pieceIndex:i,kind:g.kind,piece:g}:null;}
  if(s.assist)return s.assist.type==='station'?{type:'station',kind:s.assist.kind,stationZ:s.assist.stationZ}:null;
  const canFloor=s.selectedPiece==='cargo'?profile.floorCargo:profile.floorHatch;
  const candidates=canFloor?s.pieces.flatMap((g,i)=>{
    const dx=g.x-r.x,dz=g.z-r.z,d=Math.hypot(dx,dz),facing=(dx*Math.sin(r.heading)+dz*Math.cos(r.heading))/Math.max(.01,d);
    return g.active&&g.kind===s.selectedPiece&&d<=INTAKE_RANGE&&facing>.15&&g.y-r.y<.6&&floorPickupReach(r,g)?[{type:'floor',kind:g.kind,pieceIndex:i,piece:g,distance:d}]:[];
  }):[];
  if(candidates.length)return candidates.sort((a,b)=>a.distance-b.distance)[0];
  const side=s.alliance==='red'?-1:1,stationZ=Math.sign(r.z||1)*STATION_Z,dx=side*STATION_APPROACH_X-r.x,dz=stationZ-r.z,d=Math.hypot(dx,dz);
  if(d<=STATION_ALIGN_RANGE&&side*r.x<7.65)return {type:'station',kind:s.selectedPiece,stationZ,distance:d};
  return null;
}
export function mechanismProgress(s,profile){
  const r=s.robot,a=s.action?.source==='floor'?s.action:s.assist?.type==='station'?s.assist:null;
  if(a){let progress;
    if(a.source==='floor')progress=a.stage==='lower'?.35*(1-Math.min(1,Math.abs(r.lift-r.liftTarget)/Math.max(.01,Math.abs((a.fromLift??.48)-r.liftTarget)))):.35+.65*Math.min(1,a.time/a.duration);
    else progress=a.stage==='transfer'?.35+.65*Math.min(1,a.stageTime/.65):Math.min(.35,a.time*.12);
    return {visible:true,intaking:true,label:'Intaking…',progress:Math.max(0,progress),value:Math.round(progress*100)+'%'};
  }
  if(s.assist){
    const assist=s.assist,nav=Math.max(0,Math.min(1,assist.navigationProgress||0));let progress;
    if(['climb','buddy'].includes(assist.type))progress=.99*(assist.clearanceGoal?.25*nav:assist.clearanceComplete?.25+.75*nav:nav);
    else{const lift=assist.liftDistance>.025?1-Math.min(1,Math.abs((r.liftTarget??r.lift)-r.lift)/assist.liftDistance):1;
      progress=assist.stage==='transfer'?.8+.2*Math.min(1,assist.stageTime/SCORING_TIMING[assist.kind]):.8*Math.min(nav,lift);}
    return {visible:true,intaking:false,aligning:true,label:'Aligning…',progress:Math.max(0,Math.min(1,progress)),value:Math.round(progress*100)+'%'};
  }
  const moving=Math.abs((r.liftTarget??r.lift)-r.lift)>.012||Math.abs(r.liftVelocity||0)>.02;
  return {visible:moving,intaking:false,label:r.liftTarget>r.lift?'Elevator raising…':'Elevator lowering…',progress:Math.max(0,Math.min(1,(r.lift-.10)/(Math.max(1.12,.48+(profile.maxLevel-1)*.71)-.10))),value:r.lift.toFixed(2)+' m'};
}
