import {ROBOT_HALF_WIDTH,ROBOT_HALF_LENGTH,ROBOT_CONTACT_MARGIN} from './hab.js';
const HW=ROBOT_HALF_WIDTH+ROBOT_CONTACT_MARGIN,HL=ROBOT_HALF_LENGTH+ROBOT_CONTACT_MARGIN;
import {DEPOTS} from './depots.js';
import {legalStart,defaultStart,canStartL2} from './starts.js';
// Give a legal footprint a little magnetic pull without allowing an L3 start.
export function snapStartDrop(profile,alliance,pose){
  const side=alliance==='red'?-1:1,x=side*pose.x,level=x>=7?2:1;
  if(!Number.isFinite(x)||!Number.isFinite(pose.z)||x<5.8||x>8.23||Math.abs(pose.z)>1.625)return null;
  if(level===2&&!canStartL2(profile))return null;
  if(legalStart(profile,alliance,pose,level))return {...pose,level};
  let nearest=null,distance=.55**2;
  for(let cx=Math.max(level===2?7:5.8,x-.55);cx<=Math.min(level===2?8.2:6.99,x+.55);cx+=.025){
    for(let z=Math.max(-1.625,pose.z-.55);z<=Math.min(1.625,pose.z+.55);z+=.025){
      const d=(cx-x)**2+(z-pose.z)**2;
      if(d>=distance)continue;
      const candidate={x:side*cx,z,heading:pose.heading,level};
      if(legalStart(profile,alliance,candidate,level)){nearest=candidate;distance=d;}
    }
  }
  return nearest;
}
// Clamp the preview footprint, not the pointer used to validate a drop. A cursor
// outside the map must never turn into a valid start just because it was clamped.
export function startDragPreview(profile,alliance,pose){
  const candidate=snapStartDrop(profile,alliance,pose);if(candidate)return {pose:candidate,valid:true};
  const side=alliance==='red'?-1:1,fallback=defaultStart(profile,alliance),heading=Number.isFinite(pose.heading)?pose.heading:fallback.heading;
  const ex=HW*Math.abs(Math.cos(heading))+HL*Math.abs(Math.sin(heading)),ez=HW*Math.abs(Math.sin(heading))+HL*Math.abs(Math.cos(heading)),margin=.025;
  const x=Number.isFinite(pose.x)?side*pose.x:side*fallback.x,z=Number.isFinite(pose.z)?pose.z:fallback.z;
  const boundedX=Math.max(5.8+ex+margin,Math.min(8.23-ex-margin,x)),boundedZ=Math.max(-1.625+ez+margin,Math.min(1.625-ez-margin,z));
  return {pose:{x:side*boundedX,z:boundedZ,heading,level:boundedX>=7?2:1},valid:false};
}
export function createStartPicker(root,onPick){
  let profile,alliance,selection,lastKey='',backgroundKey='',drag=null;
  const presets=[['l1-left','L1 · left',1,-1],['l1-center','L1 · center',1,0],['l1-right','L1 · right',1,1],['l2-left','L2 · left',2,-1],['l2-right','L2 · right',2,1]];
  root.innerHTML=`<div class="start-heading"><span class="eyebrow gold">STARTING POSITION</span><span id="start-height-label"></span></div><svg id="field-preview" viewBox="0 0 860 430" role="img" aria-label="Deep Space field preview. Drag the robot to reposition it."></svg><div class="hab-map-label"><span>Your HAB · drag robot to place</span><span class="map-key"><i></i> Legal start area</span></div><svg id="hab-map" viewBox="0 0 400 300" role="img" aria-label="Drag the robot to a highlighted legal start area. Position buttons are also available below."></svg><div id="start-presets" class="start-presets">${presets.map(([id,label])=>`<button type="button" data-start="${id}">${label}</button>`).join('')}</div><label class="option-row" for="start-heading">Facing<select id="start-heading"><option value="field">Toward field</option><option value="wall">Toward wall</option><option value="left">Left sideline</option><option value="right">Right sideline</option></select></label><p id="start-help" class="small-note"></p>`;
  const field=root.querySelector('#field-preview'),hab=root.querySelector('#hab-map'),help=root.querySelector('#start-help'),heading=root.querySelector('#start-heading');
  function pick(pose,level){if(!legalStart(profile,alliance,pose,level)){help.textContent='That position is outside the supported start area. Choose a highlighted area or a preset.';return;}onPick({...pose,level});}
  root.querySelector('#start-presets').addEventListener('click',e=>{const p=presets.find(p=>p[0]===e.target.closest('[data-start]')?.dataset.start);if(p)pick(defaultStart(profile,alliance,p[2],p[3]),p[2]);});
  function mapPoint(event,svg){const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;const matrix=svg.getScreenCTM();if(!matrix)return null;const local=point.matrixTransform(matrix.inverse()),side=alliance==='red'?-1:1;return svg===field?{x:(local.x-430)/50,z:(local.y-215)/50}:{x:side*(5.8+(local.x-25)/350*2.43),z:(local.y-20)/260*3.25-1.625};}
  function drawRobot(){
    if(!selection)return;
    const pose=drag?.pose||selection,side=alliance==='red'?-1:1,color=alliance==='red'?'#ee3342':'#287aff',stroke=drag?(drag.valid?'#39ff14':'#ff5353'):'#ffe5a2';
    const fg=field.querySelector('[data-start-robot]'),hg=hab.querySelector('[data-start-robot]');
    if(!fg||!hg)return;
    fg.setAttribute('transform',`translate(${430+pose.x*50} ${215+pose.z*50}) rotate(${-pose.heading*180/Math.PI})`);
    fg.querySelector('rect').setAttribute('fill',color);fg.querySelector('rect').setAttribute('stroke',stroke);
    const sx=x=>25+(x-5.8)/2.43*350,sz=z=>20+(z+1.625)/3.25*260;
    hg.querySelector('polygon').setAttribute('points',[[-HW,-HL],[HW,-HL],[HW,HL],[-HW,HL]].map(([x,z])=>`${sx(side*(pose.x+x*Math.cos(pose.heading)+z*Math.sin(pose.heading)))},${sz(pose.z-x*Math.sin(pose.heading)+z*Math.cos(pose.heading))}`).join(' '));
    hg.querySelector('polygon').setAttribute('fill',color);hg.querySelector('polygon').setAttribute('stroke',stroke);
    hg.querySelector('path').setAttribute('d',`M${sx(side*pose.x)} ${sz(pose.z)} L${sx(side*(pose.x+Math.sin(pose.heading)*.30))} ${sz(pose.z+Math.cos(pose.heading)*.30)}`);
    root.querySelector('#start-height-label').textContent=drag&&!drag.valid?'Invalid start':`HAB L${pose.level}`;
  }
  function moveDrag(event){
    if(!drag||event.pointerId!==drag.id)return;
    const point=mapPoint(event,drag.svg);if(!point)return;
    const pose={x:point.x-drag.dx,z:point.z-drag.dz,heading:selection.heading};
    const preview=startDragPreview(profile,alliance,pose);
    drag.pose=preview.pose;drag.valid=preview.valid;
    help.textContent=preview.valid?`Release to start on HAB L${preview.pose.level}.`:'Invalid start. Drop in a highlighted L1 or supported L2 area.';
    drawRobot();
  }
  function finishDrag(event,cancelled=false){
    if(!drag||event.pointerId!==drag.id)return;
    if(!cancelled)moveDrag(event);
    const active=drag;drag=null;active.svg.classList.remove('dragging');
    if(active.svg.hasPointerCapture(active.id))active.svg.releasePointerCapture(active.id);
    if(!cancelled&&active.valid)pick(active.pose,active.pose.level);
    else help.textContent='Position unchanged. Drag the robot into a highlighted legal area.';
    drawRobot();
  }
  for(const svg of [hab,field]){
    svg.addEventListener('pointerdown',event=>{
      if(drag||!event.isPrimary||event.button!==0||!event.target.closest('[data-start-robot]'))return;
      const point=mapPoint(event,svg);if(!point)return;event.preventDefault();
      drag={id:event.pointerId,svg,dx:point.x-selection.x,dz:point.z-selection.z,pose:{...selection},valid:true};
      svg.setPointerCapture(event.pointerId);svg.classList.add('dragging');drawRobot();
    });
    svg.addEventListener('pointermove',moveDrag);
    svg.addEventListener('pointerup',event=>finishDrag(event));
    svg.addEventListener('pointercancel',event=>finishDrag(event,true));
    svg.addEventListener('lostpointercapture',event=>finishDrag(event,true));
  }
  const cancelDrag=()=>{if(drag)finishDrag({pointerId:drag.id},true);};
  window.addEventListener('blur',cancelDrag);document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelDrag();});
  heading.addEventListener('change',()=>{const side=alliance==='red'?-1:1,angle=heading.value==='field'?-side*Math.PI/2:heading.value==='wall'?side*Math.PI/2:heading.value==='left'?Math.PI:0;pick({...selection,heading:angle},selection.level);});
  return {render(p,a,pose){
    profile=p;alliance=a;selection=pose;const key=JSON.stringify([p.id,a,pose]);if(key===lastKey)return;lastKey=key;
    const side=a==='red'?-1:1,color=a==='red'?'#ee3342':'#287aff';
    const rect=(x,y,w,h,fill,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
    const nextBackground=JSON.stringify([p.id,p.hab2Drop,p.buddyCapacity,a,pose.heading]);
    if(nextBackground!==backgroundKey){backgroundKey=nextBackground;
    let f=rect(18,9,824,412,'#3b4659','rx="5" stroke="#98acc8" stroke-width="2"');
    f+=rect(296,179.6,268,70.8,'#8591a5')+rect(428,10,4,410,'#b1c2dd');
    for(const ss of [-1,1]){
      const c=ss<0?'#ee3342':'#287aff',hx=430+ss*7.015*50;
      f+=rect(hx-60.75,133.75,121.5,162.5,c,'opacity=".42"');
      for(const z of [-3.55,3.55])f+=`<circle cx="${430+ss*2.44*50}" cy="${215+z*50}" r="25" fill="${c}" stroke="#d7e0ef" stroke-width="2"/>`;
    }
    for(const d of DEPOTS){f+=rect(430+(d.x-d.length/2)*50,215+(d.z-d.width/2)*50,d.length*50,d.width*50,'#4b5669',`stroke="${d.side<0?'#ee3342':'#287aff'}"`);for(let i=0;i<3;i++)f+=`<circle cx="${430+(d.x+(i-1)*.331)*50}" cy="${215+d.z*50}" r="8" fill="#f89b37"/>`;}
    f+=`<g data-start-robot><title>Drag robot to reposition</title>${rect(-HW*50,-HL*50,HW*100,HL*100,color,'rx="5" stroke="#ffdb71" stroke-width="3"')}<path d="M-8 3 L0 18 L8 3" fill="none" stroke="#fff" stroke-width="3"/></g>`;field.innerHTML=f;
    const sx=x=>25+(x-5.8)/2.43*350,sz=z=>20+(z+1.625)/3.25*260;
    let h=rect(25,20,350,260,'#121d33','stroke="#6381ac" rx="4"');
    h+=rect(sx(6.09),20,sx(7)-sx(6.09),260,'#8092a9')+rect(sx(7),20,sx(8.23)-sx(7),81.2,'#b3bdc9')+rect(sx(7),sz(-.61),sx(8.23)-sx(7),sz(.61)-sz(-.61),'#52617a')+rect(sx(7),sz(.61),sx(8.23)-sx(7),81.2,'#b3bdc9');
    // Sample every candidate through the same footprint validator as match creation.
    for(let x=6.1;x<7.9;x+=.035)for(let z=-1.3;z<1.31;z+=.04){const level=x>=7?2:1;if(legalStart(p,a,{x:side*x,z,heading:pose.heading},level))h+=rect(sx(x)-2,sz(z)-2,5.2,4.2,'#64dcb6','opacity=".55"');}
    h+=`<text x="95" y="42" fill="#142135" font-size="13" font-weight="650">L1</text><text x="300" y="45" fill="#223047" font-size="13" font-weight="650">L2</text><text x="297" y="152" fill="#c2d0e7" font-size="12">L3 · no start</text><text x="300" y="272" fill="#223047" font-size="13" font-weight="650">L2</text>`;
    if(p.buddyCapacity)for(const z of [-1.12,1.12])h+=rect(sx(6.32)-50,sz(z)-33,100,66,'#778497','stroke="#b9c4d4" rx="5"');
    // HAB inset uses alliance-local X and world Z, so the robot stays true to scale.
    h+=`<g data-start-robot><title>Drag robot to reposition</title><polygon fill="${color}" stroke="#ffe5a2" stroke-width="3"/><path stroke="#fff" stroke-width="4" stroke-linecap="round"/></g>`;hab.innerHTML=h;
    }
    drawRobot();
    help.textContent=p.hab2Drop?'L1 or L2 supported starts. L2 drive-off is enabled for this robot.':'L1 supported starts. This preset does not have an L2 drive-off capability.';
    root.querySelectorAll('[data-start]').forEach(button=>{const preset=presets.find(x=>x[0]===button.dataset.start),candidate=defaultStart(p,a,preset[2],preset[3]);button.disabled=preset[2]===2&&!canStartL2(p)||!legalStart(p,a,candidate,preset[2]);button.setAttribute('aria-pressed',String(pose.level===preset[2]&&Math.abs(pose.x-candidate.x)<.03&&Math.abs(pose.z-candidate.z)<.03));});
    heading.value=Math.abs(pose.heading+side*Math.PI/2)<.01?'field':Math.abs(pose.heading-side*Math.PI/2)<.01?'wall':Math.abs(pose.heading-Math.PI)<.01?'left':'right';
  }};
}
