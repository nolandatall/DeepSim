import {clamp,predictRoomDrive,predictScoreApproach,wrap} from './engine.js';
import {createLiveView} from './live-view.js';

const step=1/60;
const poseKeys=['x','y','z','heading','pitch','roll','lift'];
const canPredict=s=>s.mode==='match'&&!s.assist?.type&&['sandstorm','teleop','endgame'].includes(s.phase);

export function createMultiplayerView(){
  const live=createLiveView(),correction={},lastPose={},history=[],snapshots=[];
  let prediction,authority,previousInput={},fixedTime,previousFrame,receivedAt,viewTime,interval,spacing,jitter,snapshotKey,localLift;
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
      if(canPredict(prediction)&&now-receivedAt<700)predictRoomDrive(prediction,previousInput,step);
    }
  }

  function predictedPose(key,now){
    const from=lastPose[key]||0,to=prediction.robot[key]||0;
    const delta=key==='heading'?wrap(to-from):to-from;
    return from+delta*clamp((now-fixedTime)/(step*1000),0,1);
  }

  function receive(state,now,{rtt=0,age=0,actionAck=0}={}){
    if(authority===state)return;
    if(!authority){
      fixedTime=previousFrame=now;
      spacing=120;jitter=0;viewTime=state.elapsed*1000;
      localLift=state.robot.lift;
    }else advance(now);
    const last=snapshots.at(-1);
    if(!last||state.elapsed>last.elapsed){
      if(last){
        const gap=clamp(now-interval,45,600);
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
    prediction={...state,robot:{...state.robot},assist:state.assist&&{...state.assist}};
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
    const delay=clamp(spacing*1.12+jitter*1.6,100,420);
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
      return {...buffered,robot,ports:authority.ports,phase:authority.phase,assist:prediction.assist,action:authority.action};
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
    snapshots.length=history.length=0;
    previousInput={};
    pendingScore=null;
    live.reset();
  }};
}
