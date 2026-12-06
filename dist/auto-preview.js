import {AUTO_ACTIONS,AUTO_DIRECTIONS,AUTO_MAX_TICKS,AUTO_TICK_RATE,autoPlanComplete} from './auto-plan.js';
import {fieldOverviewMarkup} from './field-preview.js';
import {fieldOverviewPoint,fieldOverviewTransform,startRobot} from './start-picker.js';

function previewTrail(frames){
  // Sample by distance so pausing or crawling does not concentrate points in a turn.
  let points=[fieldOverviewPoint(frames[0])];
  const end=frames.at(-1);
  let frameIndex=1;
  for(let distance=.125;distance<end.distance;distance+=.125){
    while(frames[frameIndex].distance<distance)frameIndex++;
    const a=frames[frameIndex-1],b=frames[frameIndex];
    const blend=(distance-a.distance)/(b.distance-a.distance);
    points.push(fieldOverviewPoint({x:a.x+(b.x-a.x)*blend,z:a.z+(b.z-a.z)*blend}));
  }
  points.push(fieldOverviewPoint(end));
  const weights=[1,2,3,4,5,4,3,2,1];
  for(let pass=0;pass<2;pass++){
    points=points.map((point,index)=>{
      if(index===0||index===points.length-1)return point;
      let x=0,y=0;
      for(const [offset,weight] of weights.entries()){
        const sample=points[Math.max(0,Math.min(points.length-1,index+offset-4))];
        x+=sample[0]*weight;y+=sample[1]*weight;
      }
      return [x/25,y/25];
    });
  }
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
  let create,simulate,robot,trail,animation=0;

  function stop(){
    if(!animation)return;
    cancelAnimationFrame(animation);
    animation=0;
    play.textContent='Play preview';
    status.textContent='Preview stopped';
  }

  play.onclick=()=>{
    if(animation){stop();return;}
    const plan=readPlan();
    if(!plan.length)return;
    const driver=create(plan),frames=[{...driver.robot,step:0,distance:0}];
    for(let ticks=0;ticks<AUTO_MAX_TICKS&&!autoPlanComplete(driver,ticks);ticks++){
      simulate(driver,{},1/AUTO_TICK_RATE);
      const {x,z,heading}=driver.robot;
      const previous=frames.at(-1),distance=previous.distance+Math.hypot(x-previous.x,z-previous.z);
      frames.push({x,z,heading,step:driver.autoStep??0,distance});
    }
    const distance=frames.at(-1).distance;
    trail.style.visibility='hidden';
    trail.setAttribute('stroke-dashoffset','1');
    trail.setAttribute('d',previewTrail(frames));
    robot.setAttribute('transform',fieldOverviewTransform(frames[0]));
    play.textContent='Stop preview';
    const started=performance.now();
    const advance=now=>{
      const index=Math.min(frames.length-1,Math.max(0,Math.floor((now-started)*AUTO_TICK_RATE/1000)));
      const frame=frames[index],step=plan[frame.step];
      robot.setAttribute('transform',fieldOverviewTransform(frame));
      if(frame.distance>0){
        trail.style.visibility='';
        trail.setAttribute('stroke-dashoffset',String(1-frame.distance/distance));
      }
      if(index<frames.length-1){
        const label=step.name||(step.drive==='path'?(step.recordingKind==='drive'?'Drive path':'Recorded sequence'):
          step.action?AUTO_ACTIONS[step.action]:AUTO_DIRECTIONS[step.drive][0]);
        const text=`${frame.step+1} / ${plan.length} · ${label}`;
        if(status.textContent!==text)status.textContent=text;
        animation=requestAnimationFrame(advance);
      }else{
        status.textContent='Preview complete';
        play.textContent='Play preview';
        animation=0;
      }
    };
    animation=requestAnimationFrame(advance);
  };

  return {
    show(createState,simulateStep){
      stop();
      create=createState;simulate=simulateStep;
      const start=create([]);
      const red=start.alliance==='red',[x,y]=fieldOverviewPoint(start.robot);
      map.innerHTML=fieldOverviewMarkup('auto-field')+`<path data-preview-trail fill="none" stroke="#ffcf65" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 1"/>
        <circle cx="${x}" cy="${y}" r="27" fill="none" stroke="#ffe5a2" stroke-width="4" stroke-dasharray="6 6"/>`+
        startRobot(red?'#ee3342':'#287aff','Robot heading');
      robot=map.querySelector('[data-start-robot]');
      trail=map.querySelector('[data-preview-trail]');
      caption.textContent=`Starting position · ${red?'Red':'Blue'} HAB L${start.startingLevel}`;
      robot.setAttribute('transform',fieldOverviewTransform(start.robot));
      status.textContent='';
    },
    update(canPlay){stop();play.disabled=!canPlay;},
    stop
  };
}
