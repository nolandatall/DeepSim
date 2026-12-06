export const AUTO_DIRECTIONS={
  wait:['Wait',{}],forward:['Drive forward',{forward:1}],reverse:['Drive backward',{forward:-1}],
  left:['Strafe left (swerve)',{strafe:-1}],right:['Strafe right (swerve)',{strafe:1}],
  'turn-left':['Turn left',{turn:1}],'turn-right':['Turn right',{turn:-1}]
};
export const AUTO_ACTIONS={
  intake:'Intake',score:'Align and score',drop:'Drop','level-1':'Set elevator to L1',
  'level-2':'Set elevator to L2','level-3':'Set elevator to L3','piece-toggle':'Toggle hatch / cargo',
  'piece-hatch':'Select hatch','piece-cargo':'Select cargo'
};
export const AUTO_TICK_RATE=60,AUTO_MAX_TICKS=15*AUTO_TICK_RATE,AUTO_MAX_COMMANDS=12;
export const AUTO_MAX_RECORDED_ACTIONS=90;
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const sampleSize=5;
const inputChar=value=>alphabet[Math.round(30*Math.max(-1,Math.min(1,Number(value)||0)))+30];
export function encodeAutoDrive(input,pathHeading){
  const delta=(Number.isFinite(input.referenceHeading)?input.referenceHeading:pathHeading)-pathHeading;
  const wrapped=Math.atan2(Math.sin(delta),Math.cos(delta));
  const angle=Math.round(wrapped/(2*Math.PI)*4096)&4095;
  return inputChar(input.forward)+inputChar(input.strafe)+inputChar(input.turn)+alphabet[angle>>6]+alphabet[angle&63];
}
export const autoPathTicks=path=>path.length/sampleSize;
export const autoCommandTicks=step=>step.untilDone?1:Math.round(step.duration*AUTO_TICK_RATE);
export function isFullAutoRecording(plan){
  // Legacy standalone recordings used the same format as drive paths.
  return plan?.length===1&&plan[0].drive==='path'&&
    (plan[0].recordingKind===undefined||plan[0].recordingKind==='full');
}
export function autoDriveAt(path,tick,heading){
  const offset=tick*sampleSize,read=index=>alphabet.indexOf(path[offset+index]);
  return {forward:(read(0)-30)/30,strafe:(read(1)-30)/30,turn:(read(2)-30)/30,
    referenceHeading:heading+((read(3)<<6)+read(4))/4096*2*Math.PI};
}
export function normalizeAutoPlan(value){
  const steps=[];
  let remaining=AUTO_MAX_TICKS;
  for(const step of (Array.isArray(value)?value.slice(0,AUTO_MAX_COMMANDS):[])){
    if(!remaining)break;
    const action=Object.hasOwn(AUTO_ACTIONS,step?.action)?step.action:'';
    if(step?.drive==='path'){
      if(typeof step.path!=='string'||step.path.length>sampleSize*AUTO_MAX_TICKS||step.path.length%sampleSize!==0||!/^(?:[A-Za-z0-8]{3}[\w-]{2})+$/.test(step.path))continue;
      const length=Math.min(remaining,autoPathTicks(step.path));
      const events=(Array.isArray(step.events)?step.events.slice(0,AUTO_MAX_RECORDED_ACTIONS):[]).filter(event=>
        Array.isArray(event)&&Number.isInteger(event[0])&&event[0]>=0&&event[0]<length&&Object.hasOwn(AUTO_ACTIONS,event[1])
      ).map(([tick,action])=>[tick,action]).sort((a,b)=>a[0]-b[0]);
      const recordingKind=['full','drive','segment'].includes(step.recordingKind)?step.recordingKind:undefined;
      const name=recordingKind==='segment'&&typeof step.name==='string'?step.name.trim().slice(0,40):'';
      steps.push({duration:length/AUTO_TICK_RATE,drive:'path',action,path:step.path.slice(0,length*sampleSize),
        ...(recordingKind?{recordingKind}:{}),...(name?{name}:{}),...(events.length?{events}:{})});
      remaining-=length;
      continue;
    }
    if(step?.untilDone===true&&action){
      steps.push({drive:'wait',action,untilDone:true});
      remaining--;
      continue;
    }
    const ticks=Math.round(Number(step?.duration)*10)*6;
    if(!Number.isFinite(ticks)||ticks<12||!Object.hasOwn(AUTO_DIRECTIONS,step?.drive)||remaining<12)continue;
    const length=Math.min(remaining-remaining%6,ticks);
    steps.push({duration:length/AUTO_TICK_RATE,drive:step.drive,action});
    remaining-=length;
  }
  return steps;
}
export const autoControls=driver=>driver.phase==='sandstorm'&&(driver.autoActive===true||!!driver.autoPlan?.length);
function actionPending(driver,action){
  if(action==='intake')return driver.assist?.type==='station'||driver.action?.type==='collect';
  if(action==='score')return !!driver.assist?.portId||driver.action?.type==='shoot'||
    driver.flights?.some(flight=>!flight.fromLoose&&flight.sourceAlliance===driver.alliance&&flight.sourceId===driver.playerId);
  if(action.startsWith('level-'))return Math.abs(driver.robot.liftTarget-driver.robot.lift)>.025;
  return false;
}
function nextAutoStep(driver,tick){
  const index=driver.autoStep??0,step=driver.autoPlan[index];
  if(!step||driver.autoStepStarted===undefined)return index;
  const elapsed=tick-driver.autoStepStarted;
  return elapsed>=autoCommandTicks(step)&&(!step.untilDone||!actionPending(driver,step.action))?index+1:index;
}
export const autoPlanComplete=(driver,tick,end=driver.autoPlan.length)=>nextAutoStep(driver,tick)>=end;
export function autoInput(driver,manual,dt,applyAction){
  const plan=driver.autoPlan;
  if(!autoControls(driver)||!plan?.length)return manual;
  const tick=Math.round((driver.elapsed-dt)*AUTO_TICK_RATE);
  const index=nextAutoStep(driver,tick),step=plan[index];
  if(!step)return {};
  if(driver.autoStep!==index||driver.autoStepStarted===undefined){
    driver.autoStep=index;
    driver.autoStepStarted=tick;
    driver.autoPathHeading=driver.robot.heading;
    driver.autoEventIndex=0;
    if(step.action)applyAction(driver,step.action);
  }
  if(step.drive==='path'){
    // Play mechanism inputs in the same physics tick as their recorded drive inputs.
    const offset=tick-driver.autoStepStarted;
    while(step.events?.[driver.autoEventIndex]?.[0]<=offset){
      applyAction(driver,step.events[driver.autoEventIndex][1]);
      driver.autoEventIndex++;
    }
    return autoDriveAt(step.path,offset,driver.autoPathHeading);
  }
  const command={...AUTO_DIRECTIONS[step.drive][1],referenceHeading:driver.autoHeading};
  if(command.forward||command.strafe||command.turn)driver.assist=null;
  return command;
}
