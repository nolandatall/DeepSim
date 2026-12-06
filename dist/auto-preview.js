import {AUTO_ACTIONS,AUTO_DIRECTIONS,AUTO_MAX_TICKS,AUTO_TICK_RATE,autoPlanComplete} from './auto-plan.js';
import {fieldOverviewMarkup,fieldOverviewPoint,fieldOverviewTransform,startRobot} from './start-picker.js';

function previewTrail(frames){
  const points=frames.filter((_,index)=>index%4===0||index===frames.length-1).map(fieldOverviewPoint);
  const path=[`M ${points[0].join(' ')}`];
  for(let index=1;index<points.length-1;index++){
    const [x,y]=points[index],[nextX,nextY]=points[index+1];
    path.push(`Q ${x} ${y} ${(x+nextX)/2} ${(y+nextY)/2}`);
  }
  path.push(`L ${points.at(-1).join(' ')}`);
  return path.join(' ');
}

export function createAutoPreview(root,readPlan){
  const map=root.querySelector('svg'),caption=root.querySelector('figcaption');
  const play=root.querySelector('button'),status=root.querySelector('output');
  let create,simulate,start,robot,trail,animation=0;

  function reset(){
    cancelAnimationFrame(animation);
    animation=0;
    if(!start)return;
    trail.removeAttribute('d');
    robot.setAttribute('transform',fieldOverviewTransform(start.robot));
    play.textContent='Play preview';
    status.textContent='';
  }

  play.onclick=()=>{
    if(animation){reset();return;}
    const plan=readPlan();
    if(!plan.length)return;
    const driver=create(plan),frames=[{...driver.robot,step:0}];
    for(let ticks=0;ticks<AUTO_MAX_TICKS&&!autoPlanComplete(driver,ticks);ticks++){
      simulate(driver,{},1/AUTO_TICK_RATE);
      const {x,z,heading}=driver.robot;
      frames.push({x,z,heading,step:driver.autoStep??0});
    }
    trail.setAttribute('d',previewTrail(frames));
    play.textContent='Stop preview';
    const started=performance.now();
    const advance=now=>{
      const index=Math.min(frames.length-1,Math.max(0,Math.floor((now-started)*AUTO_TICK_RATE/1000)));
      const frame=frames[index],step=plan[frame.step];
      robot.setAttribute('transform',fieldOverviewTransform(frame));
      if(index<frames.length-1){
        const label=step.name||(step.drive==='path'?(step.recordingKind==='drive'?'Drive path':'Recorded sequence'):
          step.action?AUTO_ACTIONS[step.action]:AUTO_DIRECTIONS[step.drive][0]);
        const text=`${frame.step+1} / ${plan.length} · ${label}`;
        if(status.textContent!==text)status.textContent=text;
        animation=requestAnimationFrame(advance);
      }else{
        trail.removeAttribute('d');
        status.textContent='Preview complete';
        play.textContent='Play preview';
        animation=0;
      }
    };
    animation=requestAnimationFrame(advance);
  };

  return {
    show(createState,simulateStep){
      create=createState;simulate=simulateStep;
      start=create([]);
      const red=start.alliance==='red',[x,y]=fieldOverviewPoint(start.robot);
      map.innerHTML=fieldOverviewMarkup()+`<path data-preview-trail fill="none" stroke="#ffcf65" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="${x}" cy="${y}" r="27" fill="none" stroke="#ffe5a2" stroke-width="4" stroke-dasharray="6 6"/>`+
        startRobot(red?'#ee3342':'#287aff','Robot heading');
      robot=map.querySelector('[data-start-robot]');
      trail=map.querySelector('[data-preview-trail]');
      caption.textContent=`Starting position · ${red?'Red':'Blue'} HAB L${start.startingLevel}`;
      reset();
    },
    update(canPlay){reset();play.disabled=!canPlay;},
    reset
  };
}
