import {clamp,predictRoomDrive,wrap} from './engine.js';
import {createLiveView} from './live-view.js';

const step=1/60;
const poseKeys=['x','y','z','heading','pitch','roll'];
const canPredict=s=>s.mode==='match'&&!s.assist&&!s.robot.climb&&['sandstorm','teleop','endgame'].includes(s.phase);

export function createMultiplayerView(){
  const live=createLiveView(),correction={}, history=[], snapshots=[];
  let prediction,authority,previousInput={},fixedTime,previousFrame,receivedAt,viewTime,interval,spacing,snapshotKey,localLift;

  function advance(now){
    // Discard stale input after a suspended tab resumes or the room goes quiet.
    if(now-fixedTime>200){fixedTime=now;history.length=0;return;}
    while(fixedTime+step*1000<=now){
      fixedTime+=step*1000;
      history.push({at:fixedTime,input:previousInput});
      if(history.length>48)history.shift();
      if(canPredict(prediction)&&now-receivedAt<700)predictRoomDrive(prediction,previousInput,step);
    }
  }

  function receive(state,now,{rtt=0,age=0}={}){
    if(authority===state)return;
    if(!authority){
      fixedTime=previousFrame=now;
      spacing=120;viewTime=state.elapsed*1000;
      localLift=state.robot.lift;
    }else advance(now);
    const last=snapshots.at(-1);
    if(!last||state.elapsed>last.elapsed){
      if(last)spacing+=.25*(clamp(now-interval,65,500)-spacing);
      interval=now;
      snapshots.push(state);
      if(snapshots.length>12)snapshots.shift();
    }else snapshots[snapshots.length-1]=state;
    const before=prediction?.robot;
    const smooth=before&&authority.phase===state.phase&&canPredict(authority)&&canPredict(state);
    authority=state;
    prediction={...state,robot:{...state.robot}};
    receivedAt=now;
    const backTo=now-clamp(rtt/2+age,0,300);
    if(canPredict(state))for(const frame of history)if(frame.at>backTo)predictRoomDrive(prediction,frame.input,step);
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
    const target=authority.elapsed*1000+Math.min(now-interval,spacing)-clamp(spacing*1.2,105,320);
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
      const placementProgress=robot.placementProgress;
      Object.assign(robot,authority.robot,{lift:localLift,placementProgress});
      for(const key of poseKeys){
        correction[key]*=Math.exp(-Math.min(100,frameMs)/110);
        robot[key]=(prediction.robot[key]||0)+correction[key];
      }
      return {...buffered,robot,phase:authority.phase,assist:authority.assist,action:authority.action};
    }
    return {...buffered,phase:authority.phase};
  }

  return {receive,sample,reset(){
    authority=prediction=snapshotKey=null;
    snapshots.length=history.length=0;
    previousInput={};
    live.reset();
  }};
}
