import {AUTO_ACTIONS,AUTO_MAX_RECORDED_ACTIONS,AUTO_MAX_TICKS,AUTO_TICK_RATE,autoDriveAt,autoPathTicks,autoPlanComplete,encodeAutoDrive} from './auto-plan.js';

export function createAutoTest({mode,plan,create,simulate}){
  const recordsSegment=mode==='record'||mode==='segment';
  const capturesActions=mode==='full'||mode==='segment';
  let driver,ticks,pathHeading,recording,pending,paused=false,pathStarted=false;
  return {
    reset(){
      driver=create(plan);
      ticks=0;paused=false;pathStarted=false;pathHeading=driver.robot.heading;
      recording={drive:'path',duration:0,action:'',path:'',events:[]};
      if(mode==='full'||recordsSegment)recording.recordingKind=mode==='record'?'drive':mode;
      pending=[];
      if(mode==='full')driver.autoPlan=[recording];
      if(mode==='path-preview'||mode==='segment'){
        // Run the prefix with match physics to reach the next step's starting state.
        const end=driver.autoPlan.length-(mode==='path-preview'?1:0);
        while(ticks<AUTO_MAX_TICKS&&!autoPlanComplete(driver,ticks,end)){
          simulate(driver,{},1/AUTO_TICK_RATE);
          ticks++;
        }
      }
      return driver;
    },
    queue(action){
      if(capturesActions&&this.recording&&!paused&&!this.done&&Object.hasOwn(AUTO_ACTIONS,action)&&
        pending.length+recording.events.length<AUTO_MAX_RECORDED_ACTIONS)pending.push(action);
    },
    toggleRecordingPause(){
      if((!recordsSegment&&!capturesActions)||this.done)return false;
      paused=!paused;
      return true;
    },
    step(input){
      if(paused||this.done)return;
      if(recordsSegment&&!pathStarted&&this.recording){
        pathStarted=true;
        pathHeading=driver.robot.heading;
        driver.autoPlan=mode==='segment'?[...driver.autoPlan,recording]:[];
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
    get recording(){return mode==='full'||recordsSegment&&(pathStarted||autoPlanComplete(driver,ticks));},
    get paused(){return paused;},
    get done(){return ticks>=AUTO_MAX_TICKS||mode==='path-preview'&&autoPlanComplete(driver,ticks);},
    get time(){return ticks/AUTO_TICK_RATE;},
    get path(){return recording.path;},
    get recordedCommand(){return recording.path?recording:null;}
  };
}
