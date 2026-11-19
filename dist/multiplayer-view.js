import {clamp,predictRoomDrive,predictScoreApproach,wrap} from './engine.js';
import {createLiveView} from './live-view.js';
import {hatchStrokeProgress,SCORING_TIMING} from './scoring-timing.js';

const step=1/60;
const poseKeys=['x','y','z','heading','pitch','roll','lift'];
const canPredict=s=>s.mode==='match'&&(!s.assist?.type||s.assist.type==='station')&&['sandstorm','teleop','endgame'].includes(s.phase);

export function createMultiplayerView(){
  const live=createLiveView(),correction={},lastPose={},history=[],snapshots=[];
  let prediction,authority,previousInput={},fixedTime,previousFrame,receivedAt,viewTime,interval,spacing,jitter,snapshotKey,localLift,direct;
  const lastCargo=[];
  let pendingScore=null;

  function advance(now){
    if(pendingScore?.approach&&!authority.assist&&now-pendingScore.at>650){
      pendingScore.approach=null;
      prediction.assist=null;
    }
    // Discard stale input after a suspended tab resumes or the room goes quiet.
    if(now-fixedTime>200){fixedTime=now;history.length=0;Object.assign(lastPose,prediction.robot);return;}
    while(fixedTime+step*1000<=now){
      fixedTime+=step*1000;
      history.push({at:fixedTime,input:previousInput});
      if(history.length>48)history.shift();
      Object.assign(lastPose,prediction.robot);
      for(let index=0;index<prediction.pieces.length;index++){
        const g=prediction.pieces[index];
        if(g.kind==='cargo'&&g.active)Object.assign(lastCargo[index]??={},g);
      }
      if(canPredict(prediction)&&now-receivedAt<700)predictRoomDrive(prediction,previousInput,step);
    }
  }

  function predictedPose(key,now){
    const from=lastPose[key]||0,to=prediction.robot[key]||0;
    const delta=key==='heading'?wrap(to-from):to-from;
    return from+delta*clamp((now-fixedTime)/(step*1000),0,1);
  }

  function receive(state,now,{rtt=0,age=0,actionAck=0,fast=false}={}){
    direct=fast;
    if(authority===state)return;
    if(!authority){
      fixedTime=previousFrame=now;
      spacing=direct?40:120;jitter=0;viewTime=state.elapsed*1000;
      localLift=state.robot.lift;
    }else advance(now);
    const last=snapshots.at(-1);
    if(!last||state.elapsed>last.elapsed){
      if(last){
        const gap=clamp(now-interval,25,600);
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
      predictCargo:true,pieces:state.pieces.map(piece=>({...piece}))};
    if(state.robot.climb)prediction.robot.climb=structuredClone(state.robot.climb);
    receivedAt=now;
    const backTo=now-clamp(rtt/2+age,0,300);
    if(canPredict(state)){
      for(const frame of history)if(frame.at>backTo){
        if(pendingScore?.approach&&frame.at>=pendingScore.at&&!prediction.assist)prediction.assist={...pendingScore.approach};
        predictRoomDrive(prediction,frame.input,step);
      }
      if(pendingScore?.approach&&!prediction.assist)prediction.assist={...pendingScore.approach};
    }
    Object.assign(lastPose,prediction.robot);
    for(let index=0;index<prediction.pieces.length;index++)Object.assign(lastCargo[index]??={},prediction.pieces[index]);
    const nearby=smooth&&Math.hypot(before.x-prediction.robot.x,before.z-prediction.robot.z)<.9;
    for(const key of poseKeys){
      const delta=nearby?(before[key]||0)+(correction[key]||0)-(prediction.robot[key]||0):0;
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
    const delay=clamp(spacing*1.12+jitter*1.6,direct?43:100,direct?130:420);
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
      for(const key of poseKeys){
        correction[key]*=Math.exp(-Math.min(100,frameMs)/110);
        robot[key]=key==='lift'&&!aim?localLift:predictedPose(key,now)+correction[key];
      }
      const alpha=clamp((now-fixedTime)/(step*1000),0,1);
      for(let index=0;index<prediction.pieces.length;index++){
        const cargo=prediction.pieces[index],base=lastCargo[index];
        const pose=buffered.pieces[index];
        if(cargo.kind!=='cargo'||!cargo.active||!pose)continue;
        const near=Math.hypot(cargo.x-robot.x,cargo.z-robot.z)<1.02;
        if(!cargo.localPush&&!near)continue;
        Object.assign(pose,cargo);
        for(const key of ['x','y','z','rx','ry','rz'])pose[key]=(base[key]||0)+((cargo[key]||0)-(base[key]||0))*alpha;
      }
      const ahead=clamp((now-receivedAt)/1000,0,direct?.05:.10);
      let assist=prediction.assist,action=authority.action;
      if(assist?.stage==='transfer'&&assist.kind){
        const duration=assist.type==='station'?.65:SCORING_TIMING[assist.kind];
        const stageTime=Math.min(duration-.003,assist.stageTime+ahead);
        assist={...assist,stageTime};
        if(assist.kind==='hatch'&&assist.type!=='station')robot.placementProgress=hatchStrokeProgress(stageTime);
      }
      if(action?.stage==='transfer')action={...action,time:Math.min(action.duration-.003,action.time+ahead)};
      return {...buffered,robot,ports:authority.ports,phase:authority.phase,assist,action};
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
    snapshots.length=history.length=lastCargo.length=0;
    previousInput={};
    pendingScore=null;
    live.reset();
  }};
}
