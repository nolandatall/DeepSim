import {clamp,keepRoomBumpersApart,predictRoomDrive,predictScoreApproach,profileFor,wrap} from './engine.js';
import {createLiveView} from './live-view.js';
import {hatchStrokeProgress,SCORING_TIMING} from './scoring-timing.js';
import {clearRenderedCargo} from './cargo-physics.js';

const step=1/60;
const poseKeys=['x','y','z','heading','pitch','roll','lift'];
const bumperPoseKeys=['x','y','z','heading','pitch','roll'];
const blendPose=(key,a,b,t)=>{
  const from=a[key]||0,delta=(b[key]||0)-from;
  return from+(key==='heading'?wrap(delta):delta)*t;
};
const canPredict=s=>s.mode==='match'&&(!s.assist?.type||s.assist.type==='station')&&['sandstorm','teleop','endgame'].includes(s.phase);

function extendPoseBack(pose,seconds){
  pose.x-=(pose.vx||0)*seconds;
  pose.z-=(pose.vz||0)*seconds;
  pose.heading=wrap(pose.heading-((pose.omega||0)+(pose.impactOmega||0))*seconds);
}

export function createMultiplayerView(){
  const live=createLiveView(),correction={},lastPose={},history=[],snapshots=[];
  let prediction,authority,previousInput={},fixedTime,previousFrame,receivedAt,viewTime,interval,spacing,jitter,snapshotKey,localLift,direct,server,localHost;
  const lastCargo=[],lastPeers=[],displayedCargo=[];
  let pendingScore=null;

  function capturePrediction(){
    Object.assign(lastPose,prediction.robot);
    for(let index=0;index<prediction.remoteRobots.length;index++)Object.assign(lastPeers[index]??={},prediction.remoteRobots[index]);
    for(let index=0;index<prediction.pieces.length;index++){
      const g=prediction.pieces[index];
      if(g.kind==='cargo'&&g.active)Object.assign(lastCargo[index]??={},g);
    }
  }

  function advance(now){
    if(pendingScore?.approach&&!authority.assist&&now-pendingScore.at>650){
      pendingScore.approach=null;
      prediction.assist=null;
    }
    // Discard stale input after a suspended tab resumes or the room goes quiet.
    if(now-fixedTime>200){fixedTime=now;history.length=0;capturePrediction();return;}
    while(fixedTime+step*1000<=now){
      fixedTime+=step*1000;
      history.push({at:fixedTime,input:previousInput});
      if(history.length>48)history.shift();
      if(fixedTime+step*1000>now)capturePrediction();
      if(canPredict(prediction)&&now-receivedAt<700)predictRoomDrive(prediction,previousInput,step);
    }
  }

  function predictedPose(key,now){
    return blendPose(key,lastPose,prediction.robot,clamp((now-fixedTime)/(step*1000),0,1));
  }

  function drawCargo(buffered,robot,alpha,frameMs){
    for(let index=0;index<buffered.pieces.length;index++){
      const pose=buffered.pieces[index],cargo=prediction.pieces[index],base=lastCargo[index];
      const old=displayedCargo[index];
      if(cargo?.kind==='cargo'&&cargo.active&&pose.id===cargo.id){
        const distance=Math.hypot(cargo.x-robot.x,cargo.z-robot.z);
        const weight=1-clamp((distance-(cargo.localPush?1.30:.97))/.64,0,1);
        if(weight>0){
          const bufferedPose={...pose};
          Object.assign(pose,cargo,{staged:weight>.5?cargo.staged:bufferedPose.staged});
          for(const key of ['x','y','z','rx','ry','rz','squashX','squashY','squashZ']){
            const from=bufferedPose[key]||0,target=base&&base.id===cargo.id?blendPose(key,base,cargo,alpha):cargo[key]||0;
            pose[key]=from+(target-from)*weight;
          }
        }
      }
      if(!pose.active||pose.kind!=='cargo'){displayedCargo[index]=null;continue;}
      if(!cargo?.active&&old&&Math.hypot(old.x-robot.x,old.z-robot.z)<1){pose.active=false;displayedCargo[index]=null;continue;}
      if(old&&old.id===pose.id){
        const dx=pose.x-old.x,dy=pose.y-old.y,dz=pose.z-old.z,distance=Math.hypot(dx,dy,dz);
        const speed=Math.max(3.4,Math.hypot(pose.vx||0,pose.vy||0,pose.vz||0),old.speed||0);
        const limit=.005+frameMs/1000*speed*1.55;
        if(distance>limit){const t=limit/distance;pose.x=old.x+dx*t;pose.y=old.y+dy*t;pose.z=old.z+dz*t;}
      }
    }
    const bodies=[{robot,profile:profileFor(authority)},...buffered.remoteRobots.map(peer=>({robot:peer,profile:profileFor(peer)}))];
    const ignored=new Set([authority.action?.pieceIndex,...authority.remoteRobots.map(peer=>peer.intakingPiece)]);
    clearRenderedCargo(buffered,bodies,ignored);
    keepRoomBumpersApart(authority,robot,buffered.remoteRobots);
    for(let index=0;index<buffered.pieces.length;index++){
      const g=buffered.pieces[index];
      if(g.active&&g.kind==='cargo')Object.assign(displayedCargo[index]??={},
        {x:g.x,y:g.y,z:g.z,id:g.id,speed:Math.hypot(g.vx||0,g.vy||0,g.vz||0)});
    }
    displayedCargo.length=buffered.pieces.length;
  }

  function receive(state,now,{rtt=0,age=0,actionAck=0,fast=false,server:hosted=false,host=false}={}){
    direct=fast;
    server=hosted;
    localHost=fast&&host;
    if(authority===state)return;
    if(!authority){
      fixedTime=previousFrame=now;
      spacing=localHost?17:direct?40:120;jitter=0;viewTime=state.elapsed*1000;
      localLift=state.robot.lift;
    }else advance(now);
    const last=snapshots.at(-1);
    if(!last||state.elapsed>last.elapsed){
      if(last){
        const gap=clamp(now-interval,localHost?8:25,600);
        jitter+=.2*(Math.abs(gap-spacing)-jitter);
        spacing+=.15*(gap-spacing);
      }
      interval=now;
      snapshots.push(state);
      if(snapshots.length>12)snapshots.shift();
    }else{
      if(snapshotKey===last)snapshotKey=null;
      snapshots[snapshots.length-1]=state;
    }
    const before=prediction&&Object.fromEntries(poseKeys.map(key=>[key,predictedPose(key,now)]));
    const smooth=before&&authority.phase===state.phase&&canPredict(authority)&&canPredict(state);
    authority=state;
    if(pendingScore?.id<=actionAck)pendingScore=null;
    prediction={...state,robot:{...state.robot},assist:state.assist&&{...state.assist},
      predictPeers:direct||server,predictCargo:true,pieces:state.pieces.map(piece=>({...piece})),
      remoteRobots:state.remoteRobots.map(robot=>({...robot}))};
    if(state.robot.climb)prediction.robot.climb=structuredClone(state.robot.climb);
    receivedAt=now;
    const backTo=now-clamp(rtt/2+age,0,server?520:300);
    capturePrediction();
    let finalDuration=0;
    if(canPredict(state)){
      const lastFrame=history.at(-1);
      for(const frame of history)if(frame.at>backTo){
        if(pendingScore?.approach&&frame.at>=pendingScore.at&&!prediction.assist)prediction.assist={...pendingScore.approach};
        if(frame===lastFrame)capturePrediction();
        finalDuration=Math.min(step,(frame.at-backTo)/1000);
        predictRoomDrive(prediction,frame.input,finalDuration);
      }
      if(pendingScore?.approach&&!prediction.assist)prediction.assist={...pendingScore.approach};
    }
    if(smooth&&finalDuration<step){
      extendPoseBack(lastPose,step-finalDuration);
      for(const peer of lastPeers)if(!peer.climb)extendPoseBack(peer,step-finalDuration);
    }
    const nearby=smooth&&Math.hypot(before.x-prediction.robot.x,before.z-prediction.robot.z)<(server?2:.9);
    for(const key of poseKeys){
      const delta=nearby?(before[key]||0)+(correction[key]||0)-predictedPose(key,now):0;
      correction[key]=key==='heading'?wrap(delta):delta;
    }
  }

  function sample(now,command,enabled){
    const frameMs=clamp(now-previousFrame,0,50);
    if(!enabled)previousInput={};
    advance(now);
    previousInput=enabled?command:{};
    previousFrame=now;
    // Use the server's timeline for the other robots and moving pieces.
    // Keep a small buffer and gradually recover its depth after slow packets.
    const delay=clamp(spacing*1.12+jitter*1.6,localHost?20:direct?43:100,direct?130:420);
    const target=authority.elapsed*1000+Math.min(now-interval,spacing)-delay;
    viewTime=Math.min(authority.elapsed*1000,viewTime+frameMs*clamp(1+(target-viewTime)/160,0,1.7));
    while(snapshots.length>2&&snapshots[1].elapsed*1000<=viewTime)snapshots.shift();
    const before=snapshots[0],after=snapshots[1]||before;
    if(snapshotKey!==before){live.capture(before);snapshotKey=before;}
    const span=(after.elapsed-before.elapsed)*1000;
    const t=span?clamp((viewTime-before.elapsed*1000)/span,0,1):1;
    const buffered=live.sample(after,t,{acrossSnapshots:true});
    const robot=buffered.robot;
    localLift+=(authority.robot.lift-localLift)*(1-Math.exp(-frameMs/55));
    if(canPredict(authority)){
      const climb=prediction.robot.climb;
      const aim=prediction.assist?.stage==='approach'||authority.action?.type==='shoot'||climb;
      Object.assign(robot,authority.robot,{climb});
      const decay=1-Math.exp(-frameMs/(server?210:110));
      // Spread late server corrections over several display frames so they
      // cannot undo immediate steering with a single large snap.
      const correctionDistance=Math.hypot(correction.x,correction.z);
      const planarDecay=server&&correctionDistance>0?Math.min(decay,.001*frameMs/correctionDistance):decay;
      for(const key of poseKeys){
        if(key==='x'||key==='z')correction[key]*=1-planarDecay;
        else if(server&&key==='heading')correction[key]-=clamp(correction[key]*decay,-frameMs*.002,frameMs*.002);
        else correction[key]*=1-decay;
        robot[key]=key==='lift'&&!aim?localLift:predictedPose(key,now)+correction[key];
      }
      const alpha=clamp((now-fixedTime)/(step*1000),0,1);
      if((direct||server)&&now-receivedAt<180){
        for(let index=0;index<prediction.remoteRobots.length;index++){
          const next=prediction.remoteRobots[index],peer=buffered.remoteRobots[index],last=lastPeers[index];
          if(!peer||peer.id!==next.id||next.climb)continue;
          const near=1-clamp((Math.hypot(next.x-robot.x,next.z-robot.z)-1.27)/.58,0,1);
          if(!near)continue;
          for(const key of bumperPoseKeys){
            const pose=blendPose(key,last,next,alpha);
            const from=peer[key]||0,delta=pose-from;
            peer[key]=from+(key==='heading'?wrap(delta):delta)*near;
          }
        }
      }
      if(!keepRoomBumpersApart(authority,robot,buffered.remoteRobots)){
        // A wall can prevent a purely visual separation. Use the coherent
        // room snapshot rather than showing two interpenetrating bodies.
        for(const key of bumperPoseKeys)robot[key]=authority.robot[key];
        for(const [index,peer] of buffered.remoteRobots.entries()){
          const confirmed=authority.remoteRobots[index];
          if(peer.id===confirmed?.id)for(const key of bumperPoseKeys)peer[key]=confirmed[key];
        }
      }
      drawCargo(buffered,robot,alpha,frameMs);
      const ahead=clamp((now-receivedAt)/1000,0,direct?.05:.10);
      let assist=prediction.assist,action=authority.action;
      if(assist?.stage==='transfer'&&assist.kind){
        const duration=assist.type==='station'?.65:SCORING_TIMING[assist.kind];
        const stageTime=Math.min(duration-.003,assist.stageTime+ahead);
        assist={...assist,stageTime};
        if(assist.kind==='hatch'&&assist.type!=='station')robot.placementProgress=hatchStrokeProgress(stageTime);
      }
      if(action?.stage==='transfer')action={...action,time:Math.min(action.duration-.003,action.time+ahead)};
      return {...buffered,robot,ports:authority.ports,rules:authority.rules,pinTime:viewTime/1000,phase:authority.phase,assist,action};
    }
    return {...buffered,phase:authority.phase};
  }

  return {receive,sample,beginScore(id,now){
    advance(now);
    const approach=predictScoreApproach(prediction);
    pendingScore={id,at:now,approach};
    if(approach)prediction.assist={...approach};
  },scorePending:()=>!!pendingScore,reset(){
    authority=prediction=snapshotKey=null;
    snapshots.length=history.length=lastCargo.length=lastPeers.length=displayedCargo.length=0;
    previousInput={};
    pendingScore=null;
    live.reset();
  }};
}
