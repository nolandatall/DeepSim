import * as THREE from './vendor/three.module.js';
import { FIELD, profileFor, targetStatus } from './sim.js';

export function createScene(container, initial) {
  const renderer = new THREE.WebGLRenderer({ antialias:true, powerPreference:'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.setClearColor('#bec9d0');
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#bec9d0',28,65);
  const camera = new THREE.PerspectiveCamera(43,1,.05,100);
  const hemi = new THREE.HemisphereLight('#eef8ff','#667179',2.5); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3db',3.1);
  sun.position.set(-5,13,7); sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-11,right:11,top:8,bottom:-8,near:.5,far:35});
  sun.shadow.normalBias=.04; scene.add(sun);
  const mat=(color,options={})=>new THREE.MeshStandardMaterial({color,roughness:.8,metalness:.12,...options});
  const carpet=mat('#858a8a'), metal=mat('#acb5b8'), dark=mat('#34434b'), cream=mat('#d7dcda');
  const red=mat('#d86c6b'), blue=mat('#6b9dce'), orange=mat('#f39939'), yellow=mat('#f1da72');
  function box(w,h,d,material,x=0,y=0,z=0,parent=scene) {
    const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
    o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;
  }
  function cylinder(rt,rb,h,material,x,y,z,parent=scene,sides=20) {
    const o=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,sides),material);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;
  }
  function floorLabel(text,x,z,size=1.6,color='#cbd1d0') {
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
    const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.font='600 43px sans-serif';ctx.textAlign='center';ctx.fillText(text,256,76);
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(size,size/4),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false}));
    mesh.rotation.x=-Math.PI/2;mesh.position.set(x,.017,z);scene.add(mesh);return mesh;
  }
  box(80,.1,80,mat('#acb9c1'),0,-.27,0);
  box(FIELD.length,.16,FIELD.width,carpet,0,-.08,0);
  const grid=new THREE.GridHelper(FIELD.length,32,'#98a0a1','#939a9b');grid.position.y=.006;
  // A finite rectangular grid avoids grid lines outside the carpet.
  const points=[];
  for(let x=-8;x<=8;x+=.5)points.push(new THREE.Vector3(x,.009,-4.115),new THREE.Vector3(x,.009,4.115));
  for(let z=-4;z<=4;z+=.5)points.push(new THREE.Vector3(-8.23,.009,z),new THREE.Vector3(8.23,.009,z));
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:'#959c9c',transparent:true,opacity:.35})));
  for(const z of [-4.115,4.115]) {
    box(16.65,.12,.1,metal,0,.11,z);box(16.65,.06,.05,dark,0,.55,z);
    box(16.46,.43,.025,mat('#d2e2e8',{transparent:true,opacity:.2}),0,.32,z);
    for(let x=-8;x<=8;x+=2)box(.05,.52,.05,metal,x,.28,z);
  }
  for(const side of [-1,1]) {
    const alliance=side<0?red:blue;
    box(.12,.85,8.3,dark,side*8.3,.42,0);
    box(.09,.1,8.3,alliance,side*8.22,.88,0);
    // HAB footprint markings only: climbing and raised-platform contact are not implemented yet.
    box(2.05,.016,3.82,mat(side<0?'#a75f60':'#5f80a6'),side*7.18,.01,0);
    box(.035,.02,3.82,cream,side*6.15,.023,0);
    for(const z of [-1.2,1.2])box(1.3,.02,.025,cream,side*7.5,.025,z);
    floorLabel('HAB',side*7.25,.0,.9,'#e0c9c7');
    floorLabel(side<0?'RED ALLIANCE':'BLUE ALLIANCE',side*5.9,1.75,2.2,side<0?'#edb9b0':'#c0d6ed');
    for(const z of [-2.85,2.85]) {
      box(.14,.95,1.05,alliance,side*8.12,.47,z);
      box(.03,.42,.6,dark,side*8.02,.6,z);
      box(.65,.018,1.1,mat('#e7d89a'),side*7.72,.02,z);
      floorLabel('LOAD',side*7.40,z,.6,'#f1e6bd');
      const ring=new THREE.Mesh(new THREE.TorusGeometry(.23,.045,8,32),yellow);ring.rotation.y=Math.PI/2;ring.position.set(side*7.96,.48,z);scene.add(ring);
    }
    // Separate back-to-back cargo ships, with three side bays and two front bays each.
    box(2.43,.78,1.42,dark,side*1.445,.49,0);
    box(2.44,.06,1.45,alliance,side*1.445,.9,0);
    box(2.4,.06,1.48,metal,side*1.445,.14,0);
    box(.025,.5,1.5,metal,side*.23,1.1,0);
    for(const x of [.57,1.35,2.13]) {
      box(.035,.9,1.45,metal,side*x,.55,0);
      box(.45,.03,1.1,mat('#6c7b80'),side*x,.82,0);
    }
    for(const z of [-3.55,3.55]) {
      cylinder(.56,.65,.12,dark,side*2.44,.06,z);
      cylinder(.48,.51,2.35,cream,side*2.44,1.28,z,scene,6);
      for(const y of [.14,.9,1.61,2.34])cylinder(.525,.525,.04,alliance,side*2.44,y,z,scene,6);
      cylinder(.03,.52,.69,alliance,side*2.44,2.70,z,scene,6);
      box(.05,1.6,.35,metal,side*2.44,.8,z-Math.sign(z)*.2);
    }
  }
  box(.025,.015,8.2,cream,0,.018,0);
  const portVisuals=initial.ports.map(p=>{
    const group=new THREE.Group();group.position.set(p.x,.48+(p.level-1)*.71,p.z);group.lookAt(group.position.clone().add(new THREE.Vector3(p.nx,0,p.nz)));scene.add(group);
    const opening=new THREE.Mesh(new THREE.CircleGeometry(.215,24),mat('#182f39'));group.add(opening);
    const rim=new THREE.Mesh(new THREE.TorusGeometry(.225,.018,6,32),metal);rim.position.z=.008;group.add(rim);
    const hatch=new THREE.Mesh(new THREE.TorusGeometry(.218,.045,8,32),yellow);hatch.position.z=.04;group.add(hatch);
    const cargo=new THREE.Mesh(new THREE.SphereGeometry(.165,16,12),orange);cargo.position.set(0,.39,-.03);group.add(cargo);
    return {group,hatch,cargo};
  });
  const target=new THREE.Mesh(new THREE.TorusGeometry(.29,.017,6,32),new THREE.MeshBasicMaterial({color:'#ffe6a2',depthTest:false,transparent:true,opacity:.95}));target.renderOrder=8;scene.add(target);
  let robot,carriage,heldVisual,wheels=[],profileId='',allianceId='';
  function buildRobot(state) {
    if(robot){scene.remove(robot);robot.traverse(o=>{if(o.isMesh)o.geometry.dispose()});}
    const p=profileFor(state);robot=new THREE.Group();scene.add(robot);wheels=[];
    const bumper=state.alliance==='red'?red:blue;
    box(.76,.16,.88,bumper,0,.23,0,robot);
    box(.64,.13,.74,dark,0,.33,0,robot);
    box(.61,.025,.73,metal,0,.41,0,robot);
    box(.25,.08,.27,mat(p.color),0,.47,-.13,robot);
    for(const x of [-.38,.38]) for(const z of p.drive==='tank'?[-.29,0,.29]:[-.29,.29]) {
      const w=cylinder(.115,.115,.08,dark,x,.14,z,robot,12);w.rotation.z=Math.PI/2;wheels.push(w);
      if(p.drive==='swerve')box(.12,.1,.16,metal,x,.27,z,robot);
    }
    const mastHeight=p.maxLevel>1?1.6:.54;
    for(const x of [-.22,.22])box(.035,mastHeight,.035,metal,x,.42+mastHeight/2,.16,robot);
    box(.48,.035,.04,metal,0,.42+mastHeight,.16,robot);
    carriage=new THREE.Group();robot.add(carriage);
    box(.52,.06,.25,mat(p.color),0,0,.32,carriage);
    const roller=cylinder(.055,.055,.53,dark,0,-.03,.49,carriage,12);roller.rotation.z=Math.PI/2;
    for(const x of [-.28,.28])box(.045,.1,.34,metal,x,0,.37,carriage);
    heldVisual=new THREE.Group();heldVisual.position.set(0,.02,.57);carriage.add(heldVisual);
    const heldHatch=new THREE.Mesh(new THREE.TorusGeometry(.218,.04,8,32),yellow);heldVisual.add(heldHatch);
    const heldCargo=new THREE.Mesh(new THREE.SphereGeometry(.165,16,12),orange);heldVisual.add(heldCargo);
    const arrow=new THREE.Mesh(new THREE.ConeGeometry(.1,.28,3),new THREE.MeshBasicMaterial({color:'#d9f5bd'}));arrow.rotation.x=Math.PI/2;arrow.position.set(0,.035,.76);robot.add(arrow);
    const ring=new THREE.Mesh(new THREE.RingGeometry(.58,.61,48),new THREE.MeshBasicMaterial({color:'#d8f4bd',side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.016;robot.add(ring);
    profileId=state.profileId;allianceId=state.alliance;
  }
  let ballVisuals=[];
  const ballGeometry=new THREE.SphereGeometry(.165,18,12);
  let mode='overview',yaw=0,elevation=.94,distance=21,drag=null;
  container.addEventListener('pointerdown',e=>{if(mode==='overview'){drag={x:e.clientX,y:e.clientY};container.setPointerCapture(e.pointerId);}});
  container.addEventListener('pointermove',e=>{if(drag){yaw-=(e.clientX-drag.x)*.006;elevation=THREE.MathUtils.clamp(elevation+(e.clientY-drag.y)*.005,.35,1.48);drag={x:e.clientX,y:e.clientY};}});
  container.addEventListener('pointerup',()=>drag=null);container.addEventListener('pointercancel',()=>drag=null);
  container.addEventListener('wheel',e=>{if(mode==='overview'){e.preventDefault();distance=THREE.MathUtils.clamp(distance+e.deltaY*.012,11,31);}},{passive:false});
  const observer=new ResizeObserver(()=>{const w=container.clientWidth,h=container.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();});observer.observe(container);
  function render(state,forceRobotCamera=false) {
    if(profileId!==state.profileId||allianceId!==state.alliance)buildRobot(state);
    const r=state.robot;robot.position.set(r.x,0,r.z);robot.rotation.y=r.heading;
    carriage.position.y=.48+(r.level-1)*.71;
    heldVisual.children[0].visible=r.held==='hatch';heldVisual.children[1].visible=r.held==='cargo';
    while(ballVisuals.length<state.pieces.length){const b=new THREE.Mesh(ballGeometry,orange);b.castShadow=true;scene.add(b);ballVisuals.push(b);}
    ballVisuals.forEach((b,i)=>{const p=state.pieces[i];b.visible=!!p?.active;if(p)b.position.set(p.x,.165,p.z);});
    state.ports.forEach((p,i)=>{portVisuals[i].hatch.visible=p.hatch;portVisuals[i].cargo.visible=p.cargo;});
    const status=targetStatus(state);
    target.visible=!!status.port;
    if(status.port){const p=status.port;target.position.set(p.x+p.nx*.055,.48+(p.level-1)*.71,p.z+p.nz*.055);target.lookAt(target.position.clone().add(new THREE.Vector3(p.nx,0,p.nz)));target.material.color.set(status.ready?'#bdf4ac':'#ffe1a0');}
    const effective=forceRobotCamera?'robot':mode;
    robot.visible=effective!=='robot';target.visible=target.visible&&effective!=='robot';
    if(effective==='robot') {
      camera.position.set(r.x+Math.sin(r.heading)*.43,.87,r.z+Math.cos(r.heading)*.43);
      camera.lookAt(r.x+Math.sin(r.heading)*5,.65,r.z+Math.cos(r.heading)*5);
    } else if(effective==='follow') {
      camera.position.set(r.x-Math.sin(r.heading)*3.6,3.5,r.z-Math.cos(r.heading)*3.6);camera.lookAt(r.x,.35,r.z);
    } else {
      const fit=container.clientWidth/container.clientHeight<1.4?1.16:1;
      camera.position.set(Math.sin(yaw)*Math.cos(elevation)*distance*fit,Math.sin(elevation)*distance*fit,Math.cos(yaw)*Math.cos(elevation)*distance*fit);camera.lookAt(0,0,0);
    }
    renderer.render(scene,camera);
  }
  return {render,setCamera:value=>mode=value};
}
