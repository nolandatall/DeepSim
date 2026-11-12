import * as THREE from './vendor/three.module.js';
import {FIELD,CARGO_RADIUS,profileFor,portAnchor,targetStatus} from './engine.js';
import {createIllustratedMaterials} from './ink.js';

export function createScene(container,initial){
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.setClearColor('#111b35');renderer.toneMapping=THREE.NoToneMapping;container.appendChild(renderer.domElement);
  const scene=new THREE.Scene();scene.fog=new THREE.Fog('#111b35',35,70);
  const camera=new THREE.PerspectiveCamera(52,1,.035,100);
  scene.add(new THREE.HemisphereLight('#ffffff','#58647d',1.45));
  const sun=new THREE.DirectionalLight('#ffffff',2.1);sun.position.set(-3,13,8);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera,{left:-12,right:12,top:10,bottom:-10,near:.5,far:35});sun.shadow.normalBias=.035;scene.add(sun);
  const fill=new THREE.DirectionalLight('#ffffff',.45);fill.position.set(8,8,-5);scene.add(fill);
  const ink=createIllustratedMaterials(),mat=ink.material;
  const metal=mat('#aab3c3'),dark=mat('#202835'),cream=mat('#dce1e5'),red=mat('#ed1c24'),blue=mat('#0057dc'),white=mat('#faf8e7');
  function box(w,h,d,material,x=0,y=0,z=0,parent=scene){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
  function cylinder(rt,rb,h,material,x,y,z,parent=scene,sides=24){const o=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,sides),material);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
  function label(text,x,z,size=1.6,color='#e4e7ee'){const c=document.createElement('canvas');c.width=512;c.height=128;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.font='600 40px sans-serif';ctx.textAlign='center';ctx.fillText(text,256,77);const m=new THREE.Mesh(new THREE.PlaneGeometry(size,size/4),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.set(x,.015,z);scene.add(m);return m;}
  // Textured 13-inch rubber cargo, rather than an unmarked smooth sphere.
  const c=document.createElement('canvas');c.width=1024;c.height=512;const ctx=c.getContext('2d');ctx.fillStyle='#ed791c';ctx.fillRect(0,0,1024,512);
  for(let y=0;y<512;y+=5)for(let x=0;x<1024;x+=5){ctx.fillStyle=(x+y)%3===0?'#c95c142e':'#ffad4829';ctx.beginPath();ctx.arc(x+(y%10)/2,y,1.1,0,Math.PI*2);ctx.fill();}
  ctx.strokeStyle='#9e451a';ctx.lineWidth=4;
  for(let x=0;x<=1024;x+=256){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,512);ctx.stroke();}
  ctx.beginPath();ctx.moveTo(0,256);ctx.lineTo(1024,256);ctx.stroke();ctx.fillStyle='#ffe9b7';ctx.textAlign='center';ctx.font='bold 43px sans-serif';ctx.fillText('CARGO',512,224);ctx.font='20px sans-serif';ctx.fillText('13 IN / 2019',512,255);
  const cargoTexture=new THREE.CanvasTexture(c);cargoTexture.colorSpace=THREE.SRGBColorSpace;cargoTexture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  const cargoMat=mat('#ffffff',{map:cargoTexture,roughness:.93,metalness:0});const ballGeometry=new THREE.SphereGeometry(CARGO_RADIUS,32,24);
  const panelShape=new THREE.Shape();panelShape.absarc(0,0,.2413,0,Math.PI*2,false);const hole=new THREE.Path();hole.absarc(0,0,.0762,0,Math.PI*2,true);panelShape.holes.push(hole);
  const panelGeometry=new THREE.ExtrudeGeometry(panelShape,{depth:.00476,bevelEnabled:false,curveSegments:48});
  const panelMat=mat('#eadfa9',{transparent:true,opacity:.73,roughness:.3,metalness:0,side:THREE.DoubleSide});
  const tapeGeometry=new THREE.RingGeometry(.2159,.2413,64);
  function hatch(){const g=new THREE.Group();const panel=new THREE.Mesh(panelGeometry,panelMat);panel.castShadow=true;g.add(panel);for(const z of [-.001,.0058]){const tape=new THREE.Mesh(tapeGeometry,white);tape.material.side=THREE.DoubleSide;tape.position.z=z;g.add(tape);}const inner=new THREE.Mesh(new THREE.TorusGeometry(.0762,.0025,6,48),white);inner.position.z=.002;g.add(inner);ink.outlineTree(g);return g;}
  function cargo(){const o=new THREE.Mesh(ballGeometry,cargoMat);o.castShadow=true;o.receiveShadow=true;ink.outline(o);return o;}
  box(80,.08,80,mat('#121e37'),0,-.25,0);box(FIELD.length,.12,FIELD.width,mat('#606978'),0,-.06,0);
  const lines=[];for(let x=-8;x<=8;x+=.5)lines.push(new THREE.Vector3(x,.004,-4.115),new THREE.Vector3(x,.004,4.115));for(let z=-4;z<=4;z+=.5)lines.push(new THREE.Vector3(-8.23,.004,z),new THREE.Vector3(8.23,.004,z));scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines),new THREE.LineBasicMaterial({color:'#9199a9',transparent:true,opacity:.12})));
  for(const z of [-4.115,4.115]){box(16.6,.09,.09,metal,0,.07,z);box(16.6,.045,.04,metal,0,.54,z);box(16.5,.44,.018,mat('#d0dded',{transparent:true,opacity:.16,metalness:.3}),0,.30,z);for(let x=-8;x<=8;x+=2)box(.035,.54,.035,metal,x,.28,z);}
  const stations=[];
  for(const side of [-1,1]){
    const alliance=side<0?red:blue;
    box(.11,.98,8.3,dark,side*8.3,.49,0);box(.09,.08,8.3,alliance,side*8.23,1.01,0);
    // Three actual deck elevations: 3 in, 9 in, and 22 in from carpet.
    box(.91,.08,3.25,mat('#c7cbd0'),side*6.545,.04,0);
    for(const z of [-1.12,1.12]){box(1.23,.23,1.02,mat('#a4abb5'),side*7.615,.115,z);box(1.23,.018,1.02,alliance,side*7.615,.239,z);}
    box(1.23,.56,1.22,mat('#acb4bd'),side*7.615,.28,0);box(1.23,.018,1.22,alliance,side*7.615,.569,0);
    const positions=new Float32Array([side*5.8,0,-1.625,side*6.09,.08,-1.625,side*6.09,.08,1.625,side*5.8,0,-1.625,side*6.09,.08,1.625,side*5.8,0,1.625]);
    const rampGeo=new THREE.BufferGeometry();rampGeo.setAttribute('position',new THREE.BufferAttribute(positions,3));rampGeo.computeVertexNormals();const ramp=new THREE.Mesh(rampGeo,mat('#c3c9d0',{side:THREE.DoubleSide}));ramp.receiveShadow=true;scene.add(ramp);
    box(.03,.015,3.28,alliance,side*5.79,.01,0);label('HAB 1',side*6.55,0,.55,'#3d4658');
    label(side<0?'RED ALLIANCE':'BLUE ALLIANCE',side*4.8,.9,1.8,side<0?'#f38e9c':'#93bdff');
    for(const z of [-2.85,2.85]){
      const station=new THREE.Group();station.position.set(side*8.12,0,z);station.rotation.y=side<0?Math.PI/2:-Math.PI/2;scene.add(station);
      // A broad opening above the panel port makes the cargo feed visually explicit.
      box(1.06,.12,.09,alliance,0,1.16,0,station);box(.11,1.16,.09,alliance,-.49,.58,0,station);box(.11,1.16,.09,alliance,.49,.58,0,station);
      box(.86,.05,.13,metal,0,.72,0,station);box(.86,.12,.08,dark,0,.12,0,station);
      box(.36,.36,.02,mat('#080d1c'),0,.94,-.12,station);box(.39,.03,.34,metal,0,.745,.04,station);
      for(const x of [-.31,.31])box(.22,.36,.04,cream,x,.94,-.045,station);
      const port=new THREE.Mesh(new THREE.CircleGeometry(.19,32),mat('#101b2c'));port.position.set(0,.48,.05);station.add(port);
      const rim=new THREE.Mesh(new THREE.TorusGeometry(.205,.019,8,48),metal);rim.position.copy(port.position);station.add(rim);
      const panel=hatch();panel.position.set(0,.48,.065);station.add(panel);const ball=cargo();ball.position.set(0,.94,-.035);station.add(ball);
      const hatchIndicator=box(.10,.018,.018,new THREE.MeshBasicMaterial({color:'#536174'}),-.35,.48,.075,station);
      const cargoIndicator=box(.10,.018,.018,new THREE.MeshBasicMaterial({color:'#536174'}),-.35,.94,.075,station);
      const ready=box(.65,.014,1.1,mat('#dcaa46',{emissive:'#bb7811',emissiveIntensity:.08}),side*7.63,.012,z);
      stations.push({side,z,panel,ball,station,hatchIndicator,cargoIndicator});label('LOAD',side*7.25,z,.55,'#ffe29c');
    }
    // Open cargo bays and separators, with no solid roof obscuring the cargo.
    box(2.43,.14,1.42,dark,side*1.445,.17,0);box(2.43,.04,1.45,metal,side*1.445,.26,0);
    for(const z of [-.73,.73]){
      box(2.43,.59,.035,cream,side*1.445,.58,z);box(2.44,.055,.065,alliance,side*1.445,.90,z);
      for(const x of [.23,.94,1.72,2.66])box(.035,1.03,.05,metal,side*x,.60,z);
    }
    box(.04,.67,1.45,cream,side*2.66,.57,0);box(.04,.85,1.45,dark,side*.23,.64,0);
    for(const x of [.94,1.72])box(.025,.65,1.4,metal,side*x,.58,0);
    for(const z of [-3.55,3.55]){
      cylinder(.57,.63,.1,dark,side*2.44,.05,z);cylinder(.48,.51,2.32,cream,side*2.44,1.24,z,scene,6);
      for(const y of [.12,.9,1.61,2.34])cylinder(.525,.525,.035,alliance,side*2.44,y,z,scene,6);
      cylinder(.015,.52,.78,alliance,side*2.44,2.75,z,scene,6);
      for(let level=1;level<=3;level++){
        const front=new THREE.Group();front.position.set(side*2.44,.7+(level-1)*.71,z-Math.sign(z)*.52);front.rotation.y=z<0?0:Math.PI;scene.add(front);
        const opening=new THREE.Mesh(new THREE.CircleGeometry(.204,32),mat('#0d182a'));front.add(opening);const rim=new THREE.Mesh(new THREE.TorusGeometry(.211,.015,6,40),metal);rim.position.z=.008;front.add(rim);
      }
    }
  }
  box(.025,.008,8.2,mat('#d1d9e6'),0,.008,0);
  const ports=initial.ports.map(p=>{
    const a=portAnchor(p),group=new THREE.Group();group.position.set(a.x,a.y,a.z);group.lookAt(group.position.clone().add(new THREE.Vector3(a.nx,0,a.nz)));scene.add(group);
    const hole=new THREE.Mesh(new THREE.CircleGeometry(.185,24),mat('#152136'));group.add(hole);
    const panel=hatch();panel.position.z=.025;group.add(panel);
    const ball=cargo(),ca=portAnchor(p,'cargo');ball.position.set(ca.x-ca.nx*.19,ca.y-(p.structure==='ship'?.22:.06),ca.z-ca.nz*.19);scene.add(ball);
    return {panel,ball};
  });
  const target=new THREE.Mesh(new THREE.TorusGeometry(.275,.011,6,48),new THREE.MeshBasicMaterial({color:'#ffdf70',transparent:true,opacity:.8,depthTest:true,depthWrite:false}));target.renderOrder=5;scene.add(target);
  ink.outlineTree(scene);
  let robot,carriage,movingMast,liftCable,heldPanel,heldCargo,transferPiece,rollers=[],wheels=[],legs=[],profileId='',allianceId='';
  function buildRobot(s){
    if(robot){scene.remove(robot);robot.traverse(o=>{if(o.isMesh&&!o.userData.ink&&o.geometry!==panelGeometry&&o.geometry!==ballGeometry&&o.geometry!==tapeGeometry)o.geometry.dispose();});}
    const p=profileFor(s);robot=new THREE.Group();scene.add(robot);wheels=[];legs=[];rollers=[];
    const bumper=s.alliance==='red'?red:blue;
    box(.79,.16,.90,bumper,0,.23,0,robot);box(.67,.11,.77,dark,0,.35,0,robot);box(.64,.022,.73,metal,0,.42,0,robot);
    box(.29,.12,.29,mat(p.color),0,.49,-.13,robot);box(.18,.05,.14,mat('#fbe0a5'),.18,.46,-.2,robot);
    const wheelGeo=new THREE.CylinderGeometry(.113,.113,.08,16);wheelGeo.rotateZ(Math.PI/2);
    for(const x of [-.39,.39])for(const z of p.drive==='tank'?[-.29,0,.29]:[-.29,.29]){
      const module=new THREE.Group();module.position.set(x,.14,z);robot.add(module);const wheel=new THREE.Mesh(wheelGeo,dark);module.add(wheel);box(.04,.09,.19,metal,0,.13,0,module);wheels.push({module,wheel,x,z});
    }
    const mastHeight=p.maxLevel>1?1.05:.90;
    for(const x of [-.23,.23])box(.035,mastHeight,.035,metal,x,.42+mastHeight/2,.16,robot);box(.5,.035,.04,metal,0,.42+mastHeight,.16,robot);
    movingMast=new THREE.Group();robot.add(movingMast);
    const movingHeight=p.maxLevel>1?.95:.67;
    for(const x of [-.18,.18])box(.028,movingHeight,.028,metal,x,.42+movingHeight/2,.205,movingMast);box(.39,.028,.035,dark,0,.42+movingHeight,.205,movingMast);
    liftCable=cylinder(.008,.008,1,dark,0,.5,.21,robot,8);
    carriage=new THREE.Group();robot.add(carriage);box(.54,.05,.24,mat(p.color),0,0,.29,carriage);
    for(const x of [-.28,.28])box(.035,.08,.34,metal,x,-.025,.36,carriage);
    const roller=cylinder(.052,.052,.52,mat('#252c37'),0,-.035,.49,carriage,16);roller.rotation.z=Math.PI/2;rollers.push(roller);
    if(p.floorHatch){const scoop=box(.52,.018,.3,metal,0,-.095,.55,carriage);scoop.rotation.x=.22;for(const x of [-.16,.16])box(.025,.04,.35,mat('#f1c53d'),x,-.07,.56,carriage);}
    const gripper=cylinder(.095,.095,.04,dark,0,.04,.42,carriage,24);gripper.rotation.x=Math.PI/2;
    heldPanel=hatch();heldPanel.position.set(0,.02,.56);carriage.add(heldPanel);heldCargo=cargo();heldCargo.position.set(0,.025,.59);carriage.add(heldCargo);
    for(const x of [-.27,.27])for(const z of [-.29,.29]){
      const leg=cylinder(.018,.018,1,metal,x,0,z,robot,10),foot=box(.11,.035,.13,dark,x,0,z,robot);legs.push({leg,foot});
    }
    const ring=new THREE.Mesh(new THREE.RingGeometry(.58,.598,64),new THREE.MeshBasicMaterial({color:'#ffdb75',side:THREE.DoubleSide,transparent:true,opacity:.85}));ring.rotation.x=-Math.PI/2;ring.position.y=-s.robot.y+.014;robot.add(ring);robot.userData.ring=ring;
    const arrow=new THREE.Mesh(new THREE.ConeGeometry(.085,.23,3),new THREE.MeshBasicMaterial({color:'#ffe09b'}));arrow.rotation.x=Math.PI/2;arrow.position.set(0,.025,.72);robot.add(arrow);
    ink.outlineTree(robot);profileId=s.profileId;allianceId=s.alliance;
  }
  let pieceVisuals=[],flightVisuals=[];
  transferPiece=new THREE.Group();const transferPanel=hatch(),transferCargo=cargo();transferPiece.add(transferPanel,transferCargo);scene.add(transferPiece);
  let orbitYaw=0,orbitElevation=.94,zoom=1,drag=null,lastMode='',smoothPosition=new THREE.Vector3(),smoothTarget=new THREE.Vector3();
  let currentCamera='overview',currentScreen='menu';
  container.addEventListener('pointerdown',e=>{if(currentCamera==='overview'&&currentScreen==='game'){drag={x:e.clientX,y:e.clientY};container.setPointerCapture(e.pointerId);}});
  container.addEventListener('pointermove',e=>{if(drag){orbitYaw-=(e.clientX-drag.x)*.005;orbitElevation=THREE.MathUtils.clamp(orbitElevation+(e.clientY-drag.y)*.005,.48,1.46);drag={x:e.clientX,y:e.clientY};}});
  for(const event of ['pointerup','pointercancel'])container.addEventListener(event,()=>drag=null);
  container.addEventListener('wheel',e=>{if(currentCamera==='overview'&&currentScreen==='game'){e.preventDefault();zoom=THREE.MathUtils.clamp(zoom+e.deltaY*.0006,.62,1.5);}},{passive:false});
  const resize=new ResizeObserver(()=>{renderer.setSize(container.clientWidth,container.clientHeight,false);ink.resize(container.clientWidth,container.clientHeight);camera.aspect=container.clientWidth/container.clientHeight;camera.updateProjectionMatrix();});resize.observe(container);
  const fitPoints=[];for(const x of [-8.45,8.45])for(const z of [-4.4,4.4])fitPoints.push(new THREE.Vector3(x,.1,z));for(const x of [-2.44,2.44])for(const z of [-3.55,3.55])fitPoints.push(new THREE.Vector3(x,3.17,z));
  function overviewPosition(screen){
    const reserve=screen==='game'&&container.clientWidth>=700&&!document.body.classList.contains('replaying')?Math.min(250,container.clientWidth*.25)/container.clientWidth:0;
    const targetX=screen==='menu'?-2:8.45*reserve/(.95-reserve);
    const yaw=screen==='menu'?-.18:orbitYaw,elevation=screen==='menu'?.88:orbitElevation,targetPoint=new THREE.Vector3(targetX,.4,0),dir=new THREE.Vector3(Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(yaw)*Math.cos(elevation));
    let low=8,high=42;camera.fov=50;camera.updateProjectionMatrix();
    for(let i=0;i<11;i++){const d=(low+high)/2;camera.position.copy(targetPoint).addScaledVector(dir,d);camera.lookAt(targetPoint);camera.updateMatrixWorld();const fits=fitPoints.every(p=>{const v=p.clone().project(camera);return v.x>-.95&&v.x<.95-2*reserve&&Math.abs(v.y)<.82;});if(fits)high=d;else low=d;}
    return {position:targetPoint.clone().addScaledVector(dir,high*(screen==='menu'?.86:zoom)),target:targetPoint};
  }
  function render(s,{cameraMode='overview',screen='game',dt=1/60,replayView=false}={}){
    if(profileId!==s.profileId||allianceId!==s.alliance)buildRobot(s);
    const r=s.robot,p=profileFor(s);robot.position.set(r.x,r.y,r.z);robot.rotation.y=r.heading;robot.userData.ring.position.y=.014;
    carriage.position.y=r.lift;const extension=s.assist?.stage==='transfer'&&s.assist.type!=='station'?Math.min(1,s.assist.stageTime/.5)*.18:0;carriage.position.z=extension;
    movingMast.position.y=p.maxLevel>1?Math.max(0,r.lift-.7)*.54:0;
    const cableTop=.42+(p.maxLevel>1?.95:.67)+movingMast.position.y;
    liftCable.scale.y=Math.max(.025,Math.abs(cableTop-r.lift));liftCable.position.y=(cableTop+r.lift)/2;
    heldPanel.visible=r.held==='hatch';heldCargo.visible=r.held==='cargo';
    for(const {module,wheel,x,z} of wheels){
      const sin=Math.sin(r.heading),cos=Math.cos(r.heading),wx=x*cos+z*sin,wz=-x*sin+z*cos;
      const vx=r.vx+r.omega*wz,vz=r.vz-r.omega*wx,lx=vx*cos-vz*sin,lz=vx*sin+vz*cos;
      if(p.drive==='swerve'&&Math.hypot(vx,vz)>.03)module.rotation.y=Math.atan2(lx,lz);
      wheel.rotation.x+=Math.hypot(vx,vz)*dt/.113;
    }
    for(const roller of rollers)roller.rotation.x+=s.action||s.assist?.type==='station'?dt*12:0;
    const climb=r.climb;let legLength=0;
    if(climb){const t=climb.time/climb.duration;legLength=t<.73?r.y+.19:Math.max(0,(1-t)/.27*(climb.targetY+.23));}
    for(const {leg,foot} of legs){leg.visible=foot.visible=!!climb;leg.scale.y=Math.max(.01,legLength);leg.position.y=.18-legLength/2;foot.position.y=.18-legLength;}
    while(pieceVisuals.length<s.pieces.length)pieceVisuals.push(null);
    for(let i=0;i<pieceVisuals.length;i++){
      const g=s.pieces[i];if(!g){if(pieceVisuals[i])pieceVisuals[i].visible=false;continue;}
      if(!pieceVisuals[i]||pieceVisuals[i].userData.kind!==g.kind){if(pieceVisuals[i])scene.remove(pieceVisuals[i]);pieceVisuals[i]=g.kind==='hatch'?hatch():cargo();pieceVisuals[i].userData.kind=g.kind;scene.add(pieceVisuals[i]);}
      const v=pieceVisuals[i];v.visible=g.active;if(v.visible){v.position.set(g.x,g.y,g.z);if(g.kind==='hatch')v.rotation.set(-Math.PI/2,0,0);else{v.rotation.x=g.spin;v.rotation.z=g.spin*.31;}}
    }
    s.ports.forEach((p,i)=>{ports[i].panel.visible=p.hatch;ports[i].ball.visible=p.cargo;});
    for(const station of stations){
      station.panel.visible=true;station.ball.visible=true;
      const own=station.side===(s.alliance==='red'?-1:1);
      station.hatchIndicator.material.color.set(own&&s.selectedPiece==='hatch'?'#ffd258':'#536174');
      station.cargoIndicator.material.color.set(own&&s.selectedPiece==='cargo'?'#ffd258':'#536174');
    }
    transferPiece.visible=false;
    if(s.assist?.type==='station'&&s.assist.stage==='transfer'){
      const a=s.assist,t=THREE.MathUtils.clamp(a.stageTime/.65,0,1),side=s.alliance==='red'?-1:1,start=new THREE.Vector3(side*8.02,a.kind==='cargo'?.94:.48,a.stationZ),end=new THREE.Vector3(r.x+Math.sin(r.heading)*.59,r.y+r.lift,r.z+Math.cos(r.heading)*.59);
      transferPiece.visible=true;transferPiece.position.lerpVectors(start,end,t);transferPiece.rotation.set(0,r.heading,0);transferPanel.visible=a.kind==='hatch';transferCargo.visible=a.kind==='cargo';
      const station=stations.find(st=>st.side===side&&st.z===a.stationZ);if(station){if(a.kind==='hatch')station.panel.visible=false;else station.ball.visible=false;}
    }else if(s.action?.source==='floor'){
      const a=s.action,g=s.pieces[a.pieceIndex],t=THREE.MathUtils.clamp(a.time/a.duration,0,1);
      if(g&&g.active){pieceVisuals[a.pieceIndex].visible=false;transferPiece.visible=true;transferPiece.position.lerpVectors(new THREE.Vector3(g.x,g.y,g.z),new THREE.Vector3(r.x+Math.sin(r.heading)*.59,r.y+r.lift,r.z+Math.cos(r.heading)*.59),t);transferPiece.rotation.set(-Math.PI/2*(1-t),r.heading,0);transferPanel.visible=a.kind==='hatch';transferCargo.visible=a.kind==='cargo';}
    }
    while(flightVisuals.length<s.flights.length){const b=cargo();scene.add(b);flightVisuals.push(b);}flightVisuals.forEach((b,i)=>{b.visible=i<s.flights.length;if(b.visible){const f=s.flights[i];b.position.set(f.x,f.y,f.z);b.rotation.x+=dt*5;}});
    const status=targetStatus(s);target.visible=!!status.highlight&&screen==='game';
    if(status.port){const a=portAnchor(status.port,r.held||s.selectedPiece);target.position.set(a.x+a.nx*.05,a.y,a.z+a.nz*.05);target.lookAt(target.position.clone().add(new THREE.Vector3(a.nx,0,a.nz)));target.material.color.set(status.ready?'#a6ffb1':'#ffe090');}
    const force=!replayView&&s.phase==='sandstorm'&&screen==='game'&&s.mode==='match';
    const effective=force?'robot':screen==='menu'||screen==='setup'||screen==='robots'?'overview':cameraMode;
    currentCamera=effective;currentScreen=screen;robot.visible=effective!=='robot';target.visible&&=effective!=='robot';
    let desiredPos,desiredTarget;
    if(effective==='robot'){
      camera.fov=86;desiredPos=new THREE.Vector3(r.x+Math.sin(r.heading)*.30,r.y+.86,r.z+Math.cos(r.heading)*.30);desiredTarget=new THREE.Vector3(r.x+Math.sin(r.heading)*6,r.y+.77,r.z+Math.cos(r.heading)*6);
    }else if(effective==='follow'){
      camera.fov=72;desiredPos=new THREE.Vector3(r.x-Math.sin(r.heading)*3.6,r.y+2.7,r.z-Math.cos(r.heading)*3.6);desiredTarget=new THREE.Vector3(r.x+Math.sin(r.heading)*.8,r.y+.45,r.z+Math.cos(r.heading)*.8);
    }else{const fit=overviewPosition(screen);desiredPos=fit.position;desiredTarget=fit.target;}
    const identity=effective+screen;if(identity!==lastMode||effective==='robot'){smoothPosition.copy(desiredPos);smoothTarget.copy(desiredTarget);}else{smoothPosition.lerp(desiredPos,1-Math.exp(-dt*9));smoothTarget.lerp(desiredTarget,1-Math.exp(-dt*10));}
    lastMode=identity;camera.position.copy(smoothPosition);camera.lookAt(smoothTarget);camera.updateProjectionMatrix();renderer.render(scene,camera);
  }
  return {render,resetOverview(){orbitYaw=0;orbitElevation=.94;zoom=1;}};
}
