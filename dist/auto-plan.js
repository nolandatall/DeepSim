export const AUTO_DIRECTIONS={
  wait:['Wait',{}],forward:['Drive forward',{forward:1}],reverse:['Drive backward',{forward:-1}],
  left:['Strafe left (swerve)',{strafe:-1}],right:['Strafe right (swerve)',{strafe:1}],
  'turn-left':['Turn left',{turn:1}],'turn-right':['Turn right',{turn:-1}]
};
export const AUTO_ACTIONS={
  intake:'Intake',score:'Align and score',drop:'Drop','level-1':'Set elevator to L1',
  'level-2':'Set elevator to L2','level-3':'Set elevator to L3','piece-toggle':'Toggle hatch / cargo'
};
export function normalizeAutoPlan(value){
  const steps=[];
  let remaining=150;
  for(const step of (Array.isArray(value)?value.slice(0,12):[])){
    if(remaining<2)break;
    const ticks=Math.round(Number(step?.duration)*10);
    if(!Number.isFinite(ticks)||ticks<2||!Object.hasOwn(AUTO_DIRECTIONS,step.drive))continue;
    const length=Math.min(remaining,ticks);
    steps.push({duration:length/10,drive:step.drive,action:Object.hasOwn(AUTO_ACTIONS,step.action)?step.action:''});
    remaining-=length;
  }
  return steps;
}
export const autoControls=driver=>driver.phase==='sandstorm'&&!!driver.autoPlan?.length;
export function autoInput(driver,manual,dt,applyAction){
  const plan=driver.autoPlan;
  if(!autoControls(driver))return manual;
  let end=0;
  for(const [index,step] of plan.entries()){
    end+=step.duration;
    if(driver.elapsed-dt>=end-1e-8)continue;
    if(driver.autoStep!==index){
      driver.autoStep=index;
      if(step.action)applyAction(driver,step.action);
    }
    const command=AUTO_DIRECTIONS[step.drive][1];
    if(command.forward||command.strafe||command.turn)driver.assist=null;
    return {...command,referenceHeading:driver.autoHeading};
  }
  return {};
}
