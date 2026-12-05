import {AUTO_ACTIONS,AUTO_MAX_RECORDED_ACTIONS,AUTO_MAX_TICKS,AUTO_TICK_RATE,autoDriveAt,autoPathTicks,encodeAutoDrive} from './auto-plan.js';

export function createAutoTest({mode,plan,create,simulate}){
  const prefix=plan.reduce((ticks,step)=>ticks+Math.round(step.duration*AUTO_TICK_RATE),0);
  let driver,ticks,pathHeading,recording,pending,paused=false;
  return {
    reset(){
      driver=create(plan);
      ticks=0;paused=false;pathHeading=driver.robot.heading;
      recording={drive:'path',duration:0,action:'',path:'',events:[]};
      if(mode!=='test')recording.recordingKind=mode==='full'?'full':'drive';
      pending=[];
      if(mode==='full')driver.autoPlan=[recording];
      return driver;
    },
    queue(action){
      if(mode==='full'&&!this.done&&Object.hasOwn(AUTO_ACTIONS,action)&&
        pending.length+recording.events.length<AUTO_MAX_RECORDED_ACTIONS)pending.push(action);
    },
    togglePathPause(){
      if(mode!=='record'||this.done)return false;
      paused=!paused;
      return true;
    },
    step(input){
      if(paused||this.done)return;
      if(mode==='record'&&ticks===prefix){
        driver.autoPlan=[];
        pathHeading=driver.robot.heading;
      }
      const capture=this.recording;
      if(capture&&!recording.path&&!pending.length&&!input.forward&&!input.strafe&&!input.turn)return;
      if(capture){
        const tick=autoPathTicks(recording.path);
        recording.path+=encodeAutoDrive(input,pathHeading);
        recording.duration=(tick+1)/AUTO_TICK_RATE;
        for(const action of pending)recording.events.push([tick,action]);
        pending=[];
      }
      const drive=mode==='record'&&capture?autoDriveAt(recording.path,autoPathTicks(recording.path)-1,pathHeading):{};
      simulate(driver,drive,1/AUTO_TICK_RATE);
      ticks++;
    },
    get recording(){return mode==='full'||mode==='record'&&ticks>=prefix;},
    get paused(){return paused;},
    get done(){return ticks>=AUTO_MAX_TICKS;},
    get time(){return ticks/AUTO_TICK_RATE;},
    get path(){return recording.path;},
    get recordedCommand(){return recording.path?recording:null;}
  };
}
