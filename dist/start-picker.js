import {DEPOTS} from './depots.js';
import {legalStart,defaultStart,canStartL2} from './starts.js';
export function createStartPicker(root,onPick){
  let profile,alliance,selection,lastKey='';
  const presets=[['l1-left','L1 · left',1,-1],['l1-center','L1 · center',1,0],['l1-right','L1 · right',1,1],['l2-left','L2 · left',2,-1],['l2-right','L2 · right',2,1]];
  root.innerHTML=`<div class="start-heading"><span class="eyebrow gold">STARTING POSITION</span><span id="start-height-label"></span></div><svg id="field-preview" viewBox="0 0 860 430" role="img" aria-label="Deep Space field preview"></svg><div class="hab-map-label"><span>Your HAB · click to place</span><span class="map-key"><i></i> Legal start area</span></div><svg id="hab-map" viewBox="0 0 400 300" role="img" aria-label="Starting position map. Use the accessible position buttons below to choose a legal start."></svg><div id="start-presets" class="start-presets">${presets.map(([id,label])=>`<button type="button" data-start="${id}">${label}</button>`).join('')}</div><label class="option-row" for="start-heading">Facing<select id="start-heading"><option value="field">Toward field</option><option value="wall">Toward wall</option><option value="left">Left sideline</option><option value="right">Right sideline</option></select></label><p id="start-help" class="small-note"></p>`;
  const field=root.querySelector('#field-preview'),hab=root.querySelector('#hab-map'),help=root.querySelector('#start-help'),heading=root.querySelector('#start-heading');
  function pick(pose,level){if(!legalStart(profile,alliance,pose,level)){help.textContent='That position is outside the supported start area. Choose a highlighted area or a preset.';return;}onPick({...pose,level});}
  root.querySelector('#start-presets').addEventListener('click',e=>{const p=presets.find(p=>p[0]===e.target.closest('[data-start]')?.dataset.start);if(p)pick(defaultStart(profile,alliance,p[2],p[3]),p[2]);});
  function mapPick(event,full){const svg=event.currentTarget,point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;const local=point.matrixTransform(svg.getScreenCTM().inverse()),px=local.x/(full?860:400),py=local.y/(full?430:300),side=alliance==='red'?-1:1;const x=full?(px*860-430)/50:side*(5.8+(px*400-25)/350*2.43),z=full?(py*430-215)/50:(py*300-20)/260*3.25-1.625;pick({x,z,heading:selection.heading},Math.abs(x)>=7?2:1);}
  hab.addEventListener('pointerdown',e=>mapPick(e,false));field.addEventListener('pointerdown',e=>mapPick(e,true));
  heading.addEventListener('change',()=>{const side=alliance==='red'?-1:1,angle=heading.value==='field'?-side*Math.PI/2:heading.value==='wall'?side*Math.PI/2:heading.value==='left'?Math.PI:0;pick({...selection,heading:angle},selection.level);});
  return {render(p,a,pose){
    profile=p;alliance=a;selection=pose;const key=JSON.stringify([p.id,a,pose]);if(key===lastKey)return;lastKey=key;
    const side=a==='red'?-1:1,color=a==='red'?'#ee3342':'#287aff';
    const rect=(x,y,w,h,fill,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
    let f=rect(18,9,824,412,'#3b4659','rx="5" stroke="#98acc8" stroke-width="2"');
    f+=rect(296,179.6,268,70.8,'#8591a5')+rect(428,10,4,410,'#b1c2dd');
    for(const ss of [-1,1]){
      const c=ss<0?'#ee3342':'#287aff',hx=430+ss*7.015*50;
      f+=rect(hx-60.75,133.75,121.5,162.5,c,'opacity=".42"');
      for(const z of [-3.55,3.55])f+=`<circle cx="${430+ss*2.44*50}" cy="${215+z*50}" r="25" fill="${c}" stroke="#d7e0ef" stroke-width="2"/>`;
    }
    for(const d of DEPOTS){f+=rect(430+(d.x-d.length/2)*50,215+(d.z-d.width/2)*50,d.length*50,d.width*50,d.side<0?'#a34b53':'#426eb0','stroke="#c4cbd3"');for(let i=0;i<3;i++)f+=`<circle cx="${430+(d.x+(i-1)*.331)*50}" cy="${215+d.z*50}" r="8" fill="#f89b37"/>`;}
    const fx=430+pose.x*50,fy=215+pose.z*50;f+=`<g transform="translate(${fx} ${fy}) rotate(${-pose.heading*180/Math.PI})">${rect(-21.5,-24.5,43,49,color,'rx="5" stroke="#ffdb71" stroke-width="3"')}<path d="M-8 3 L0 18 L8 3" fill="none" stroke="#fff" stroke-width="3"/></g>`;field.innerHTML=f;
    const sx=x=>25+(x-5.8)/2.43*350,sz=z=>20+(z+1.625)/3.25*260;
    let h=rect(25,20,350,260,'#121d33','stroke="#6381ac" rx="4"');
    h+=rect(sx(6.09),20,sx(7)-sx(6.09),260,'#8092a9')+rect(sx(7),20,sx(8.23)-sx(7),81.2,'#b3bdc9')+rect(sx(7),sz(-.61),sx(8.23)-sx(7),sz(.61)-sz(-.61),'#52617a')+rect(sx(7),sz(.61),sx(8.23)-sx(7),81.2,'#b3bdc9');
    // Sample every candidate through the same footprint validator as match creation.
    for(let x=6.1;x<7.9;x+=.035)for(let z=-1.3;z<1.31;z+=.04){const level=x>=7?2:1;if(legalStart(p,a,{x:side*x,z,heading:pose.heading},level))h+=rect(sx(x)-2,sz(z)-2,5.2,4.2,'#64dcb6','opacity=".55"');}
    h+=`<text x="95" y="42" fill="#142135" font-size="13" font-weight="650">L1</text><text x="300" y="45" fill="#223047" font-size="13" font-weight="650">L2</text><text x="297" y="152" fill="#c2d0e7" font-size="12">L3 · no start</text><text x="300" y="272" fill="#223047" font-size="13" font-weight="650">L2</text>`;
    if(p.buddyCapacity)for(const z of [-1.12,1.12])h+=rect(sx(6.32)-50,sz(z)-33,100,66,'#778497','stroke="#b9c4d4" rx="5"');
    // HAB inset uses alliance-local X and world Z, so the robot stays true to scale.
    const corners=[[-.43,-.49],[.43,-.49],[.43,.49],[-.43,.49]].map(([x,z])=>`${sx(side*(pose.x+x*Math.cos(pose.heading)+z*Math.sin(pose.heading)))},${sz(pose.z-x*Math.sin(pose.heading)+z*Math.cos(pose.heading))}`).join(' ');
    h+=`<polygon points="${corners}" fill="${color}" stroke="#ffe5a2" stroke-width="3"/><path d="M${sx(side*pose.x)} ${sz(pose.z)} L${sx(side*(pose.x+Math.sin(pose.heading)*.30))} ${sz(pose.z+Math.cos(pose.heading)*.30)}" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`;hab.innerHTML=h;
    root.querySelector('#start-height-label').textContent=`HAB L${pose.level}`;
    help.textContent=p.hab2Drop?'L1 or L2 supported starts. L2 drive-off is enabled for this robot.':'L1 supported starts. This preset does not have an L2 drive-off capability.';
    root.querySelectorAll('[data-start]').forEach(button=>{const preset=presets.find(x=>x[0]===button.dataset.start),candidate=defaultStart(p,a,preset[2],preset[3]);button.disabled=preset[2]===2&&!canStartL2(p)||!legalStart(p,a,candidate,preset[2]);button.setAttribute('aria-pressed',String(pose.level===preset[2]&&Math.abs(pose.x-candidate.x)<.03&&Math.abs(pose.z-candidate.z)<.03));});
    heading.value=Math.abs(pose.heading+side*Math.PI/2)<.01?'field':Math.abs(pose.heading-side*Math.PI/2)<.01?'wall':Math.abs(pose.heading-Math.PI)<.01?'left':'right';
  }};
}
