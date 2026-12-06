import {hatchStrokeProgress} from './scoring-timing.js';
import {createHatchFactory} from './hatch-model.js';
import {createCargoInstances} from './cargo-instances.js';
import {STATION_X,STATION_Z} from './loading-stations.js';
import {fieldMarkings} from './field-markings.js';
import {HAB_RAMP_TRIANGLES} from './hab-ramps.js';
import {createRocket} from './rocket-model.js';
import {prepareRocketOpacity,applyRocketOpacity,attachRocketHatch} from './rocket-opacity.js';
import {shipCargoRest} from './ship-layout.js';
import {sandstormScoringGuide,GUIDE_OPACITY} from './scoring-guide.js';
import {intakeTarget} from './intake-target.js';
import {effectiveCamera,firstPersonPose,followPose,rocketOccludes,createStableFollowCamera,createScoringCamera,rocketScoringFaceVisible,advanceCameraFade} from './camera-policy.js';
import {batchStaticGeometry} from './static-batch.js';
import {DEPOTS,depotRails} from './depots.js';
import {rocketRest} from './rocket-routing.js';
import {intakeTransferPose} from './pickup-pose.js';
import * as THREE from './vendor/three.module.js';
import {FIELD,SIDE_RAIL,CARGO_RADIUS,profileFor,portAnchor,targetStatus,PROFILES,climbZone} from './engine.js';
import {createIllustratedMaterials} from './ink.js';
import {createCargoShip,createCargoShipBridge} from './ship-model.js';
import {createRobotModel,poseRobot,poseHatchPlacement} from './robot-model.js';
import {createMultiplayerQuality} from './multiplayer-quality.js';
import {createPinRings} from './pin-rings.js';

export function createScene(container,initial){
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.15));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.setClearColor('#111b35');renderer.toneMapping=THREE.NoToneMapping;container.appendChild(renderer.domElement);
  const scene=new THREE.Scene();scene.fog=new THREE.Fog('#111b35',35,70);
  const drawPins=createPinRings(scene);
  const camera=new THREE.PerspectiveCamera(52,1,.035,100);
  scene.add(new THREE.HemisphereLight('#ffffff','#58647d',1.45));
  const sun=new THREE.DirectionalLight('#ffffff',2.1);sun.position.set(-3,13,8);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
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
  const hatch=createHatchFactory({mat});
  function cargo(){const o=new THREE.Mesh(ballGeometry,cargoMat);o.castShadow=true;o.receiveShadow=true;ink.outline(o);return o;}
  box(80,.08,80,mat('#121e37'),0,-.25,0);box(FIELD.length,.12,FIELD.width,mat('#606978'),0,-.06,0);
  const lines=[];for(let x=-8;x<=8;x+=.5)lines.push(new THREE.Vector3(x,.004,-4.115),new THREE.Vector3(x,.004,4.115));for(let z=-4;z<=4;z+=.5)lines.push(new THREE.Vector3(-8.23,.004,z),new THREE.Vector3(8.23,.004,z));scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines),new THREE.LineBasicMaterial({color:'#9199a9',transparent:true,opacity:.12})));
  for(const z of [-SIDE_RAIL.z,SIDE_RAIL.z]){box(16.6,.09,SIDE_RAIL.baseWidth,metal,0,.07,z);box(16.6,.045,.04,metal,0,.54,z);box(16.5,.44,.018,mat('#d0dded',{transparent:true,opacity:.16,metalness:.3}),0,.30,z);for(let x=-8;x<=8;x+=2)box(.035,.54,.035,metal,x,.28,z);}
  const stations=[],rocketGroups=[];
  for(const side of [-1,1]){
    const alliance=side<0?red:blue;
    box(.11,.98,8.3,dark,side*8.3,.49,0);box(.09,.08,8.3,alliance,side*8.23,1.01,0);
    // Three actual deck elevations: 3 in, 9 in, and 22 in from carpet.
    box(.91,.08,3.25,mat('#c7cbd0'),side*6.545,.04,0);
    for(const [z,width,height,color] of [[-1.12,1.02,.212,'#a4abb5'],[0,1.22,.542,'#acb4bd'],[1.12,1.02,.212,'#a4abb5']]){
      // The red risers' backlit faces show bands when they sample their own shadows.
      // Keep the painted tops and ramp receiving shadows.
      const riser=box(1.23,height,width,mat(color),side*7.615,height/2,z);
      if(side<0)riser.receiveShadow=false;
      box(1.23,.018,width,alliance,side*7.615,height+.009,z);
    }
    const rampGeo=new THREE.BufferGeometry();rampGeo.setAttribute('position',new THREE.Float32BufferAttribute(HAB_RAMP_TRIANGLES.flatMap(t=>t.flatMap(v=>[side*v[0],v[1]+.002,v[2]])),3));rampGeo.computeVertexNormals();const ramp=new THREE.Mesh(rampGeo,mat('#c3c9d0',{side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));ramp.receiveShadow=true;scene.add(ramp);
    for(const lane of [-1,1])box(.91,.007,.0508,alliance,side*6.545,.005,lane*1.915);
    box(.03,.015,3.28,alliance,side*5.79,.01,0);label('HAB 1',side*6.55,0,.55,'#3d4658');
    label(side<0?'RED ALLIANCE':'BLUE ALLIANCE',side*4.8,.9,1.8,side<0?'#f38e9c':'#93bdff');
    for(const z of [-STATION_Z,STATION_Z]){
      const station=new THREE.Group();station.position.set(side*STATION_X,0,z);station.rotation.y=side<0?Math.PI/2:-Math.PI/2;scene.add(station);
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
    createCargoShip(side,initial.ports,{scene,box,mat,metal,dark,cream,red,blue});
    for(const z of [-3.55,3.55])rocketGroups.push(createRocket(side,z,{scene,box,mat,metal,dark,cream,red,blue}));
  }
  for(const b of depotRails){const x=(b.lo+b.hi)/2,z=(b.z0+b.z1)/2,color=b.alliance==='red'?red:blue;
    box(b.hi-b.lo,b.top-.004,b.z1-b.z0,dark,x,(b.top-.004)/2,z);
    box(b.hi-b.lo,.004,b.z1-b.z0,color,x,b.top-.002,z);
  }
  for(const mark of fieldMarkings(initial.ports)){
    const offset=mark.type==='alignment'?mark.length/2:0,o=box(mark.width,.003,mark.length,mat(mark.color),mark.x+mark.nx*offset,.008,mark.z+mark.nz*offset);o.rotation.y=Math.atan2(mark.nx,mark.nz);o.castShadow=false;
  }
  createCargoShipBridge({scene,box,mat,metal});

  const ports=initial.ports.map(p=>{
    const a=portAnchor(p),group=new THREE.Group();group.position.set(a.x,a.y,a.z);group.lookAt(group.position.clone().add(new THREE.Vector3(a.nx,0,a.nz)));scene.add(group);

    if(p.structure==='rocket')rocketGroups.find(g=>Math.sign(g.x)===Math.sign(p.x)&&Math.sign(g.z)===Math.sign(p.z)).group.add(group);
    const panel=hatch();panel.position.z=.025;if(p.structure==='rocket')attachRocketHatch(group,panel);else group.add(panel);
    const ball=cargo(),ca=portAnchor(p,'cargo');const rest=p.structure==='rocket'?rocketRest(p):shipCargoRest(p);ball.position.set(rest.x,rest.y,rest.z);scene.add(ball);
    const retained=new THREE.Group();retained.position.set(p.x+p.nx*.05,p.structure==='ship'?.765:a.y+.26,p.z+p.nz*.05);retained.lookAt(retained.position.clone().add(new THREE.Vector3(p.nx,0,p.nz)));
    const led=new THREE.Mesh(new THREE.CircleGeometry(.045,20),new THREE.MeshBasicMaterial({color:'#ffb42b',side:THREE.DoubleSide}));retained.add(led);const rim=new THREE.Mesh(new THREE.TorusGeometry(.049,.009,5,24),dark);retained.add(rim);scene.add(retained);
    if(p.structure==='rocket')rocketGroups.find(g=>Math.sign(g.x)===Math.sign(p.x)&&Math.sign(g.z)===Math.sign(p.z)).group.add(retained);
    ball.castShadow=false;return {panel,ball,retained,group};
  });
  const target=new THREE.Mesh(new THREE.TorusGeometry(.265,.006,6,48),new THREE.MeshBasicMaterial({color:'#ffdf70',transparent:true,opacity:GUIDE_OPACITY,depthTest:true,depthWrite:false}));target.renderOrder=5;scene.add(target);
  const guideBacking=new THREE.Mesh(new THREE.TorusGeometry(.265,.009,6,48),new THREE.MeshBasicMaterial({color:'#08111d',transparent:true,opacity:.85,depthTest:true,depthWrite:false}));guideBacking.renderOrder=4;scene.add(guideBacking);
  const bracketPositions=[-.22,.10,0,-.22,-.10,0,-.22,.10,0,-.12,.10,0,-.22,-.10,0,-.12,-.10,0,.22,.10,0,.22,-.10,0,.22,.10,0,.12,.10,0,.22,-.10,0,.12,-.10,0];
  const cargoTarget=new THREE.Group();cargoTarget.material=new THREE.MeshBasicMaterial({color:'#a6ffb1',transparent:true,opacity:.85,depthTest:true,depthWrite:false});
  const bracketBacking=new THREE.MeshBasicMaterial({color:'#08111d',transparent:true,opacity:.85,depthTest:true,depthWrite:false});
  for(let i=0;i<bracketPositions.length;i+=6){const a=new THREE.Vector3(...bracketPositions.slice(i,i+3)),b=new THREE.Vector3(...bracketPositions.slice(i+3,i+6)),direction=b.clone().sub(a),mid=a.clone().add(b).multiplyScalar(.5);
    for(const [width,material,order] of [[.012,bracketBacking,4],[.007,cargoTarget.material,5]]){const segment=new THREE.Mesh(new THREE.BoxGeometry(width,width,direction.length()),material);segment.position.copy(mid);segment.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),direction.clone().normalize());segment.renderOrder=order;cargoTarget.add(segment);}
  }scene.add(cargoTarget);
  const climbMarker=new THREE.Group();const climbPatch=new THREE.Mesh(new THREE.PlaneGeometry(1.22,1.04),new THREE.MeshBasicMaterial({color:'#ffcb64',transparent:true,opacity:.23,side:THREE.DoubleSide,depthWrite:false}));climbPatch.rotation.x=-Math.PI/2;climbMarker.add(climbPatch);
  const climbCorners=[new THREE.Vector3(-.525,0,-.455),new THREE.Vector3(.525,0,-.455),new THREE.Vector3(.525,0,.455),new THREE.Vector3(-.525,0,.455)];climbMarker.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(climbCorners),new THREE.LineBasicMaterial({color:'#ffd679',transparent:true,opacity:.75})));const climbBorder=new THREE.MeshBasicMaterial({color:'#ffd679',transparent:true,opacity:.85});
  for(const x of [-.61,.61])for(const z of [-.52,.52]){const alongX=new THREE.Mesh(new THREE.BoxGeometry(.22,.012,.026),climbBorder);alongX.position.set(x-Math.sign(x)*.11,.008,z);climbMarker.add(alongX);const alongZ=new THREE.Mesh(new THREE.BoxGeometry(.026,.012,.22),climbBorder);alongZ.position.set(x,.008,z-Math.sign(z)*.11);climbMarker.add(alongZ);}scene.add(climbMarker);
  const climbSigns=[2,3].map(level=>{const c=document.createElement('canvas');c.width=256;c.height=64;const ctx=c.getContext('2d');ctx.font='600 31px sans-serif';ctx.textAlign='center';ctx.fillStyle='#ffe0a1';ctx.fillText(`H · HAB L${level}`,128,43);const sign=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),transparent:true,opacity:.78,depthTest:true}));sign.scale.set(.75,.1875,1);scene.add(sign);return sign;});
  ink.outlineTree(scene);
  const dynamic=[...stations.flatMap(st=>[st.panel,st.ball,st.hatchIndicator,st.cargoIndicator]),...ports.flatMap(p=>[p.group,p.ball,p.retained]),target,guideBacking,cargoTarget,climbMarker,...climbSigns];
  const batching=batchStaticGeometry(scene,[...dynamic,...rocketGroups.map(g=>g.group)]);
  for(const g of rocketGroups){batchStaticGeometry(g.group,dynamic);prepareRocketOpacity(g);}
  // The field is static. Render its shadow map once; moving robots use a blob
  // contact shadow, avoiding a second full-scene draw on every drive frame.
  for(const object of dynamic)object.traverse(o=>{o.castShadow=false;});renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=64;const shadowCtx=shadowCanvas.getContext('2d'),shade=shadowCtx.createRadialGradient(32,32,6,32,32,32);shade.addColorStop(0,'#0008');shade.addColorStop(1,'#0000');shadowCtx.fillStyle=shade;shadowCtx.fillRect(0,0,64,64);const shadowTexture=new THREE.CanvasTexture(shadowCanvas);
  const robotShadow=new THREE.Mesh(new THREE.PlaneGeometry(1.35,1.45),new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,opacity:.65}));robotShadow.rotation.x=-Math.PI/2;scene.add(robotShadow);
  scene.add(camera);
  const pickupGlow=new THREE.Mesh(new THREE.SphereGeometry(CARGO_RADIUS*1.04,18,12),new THREE.MeshBasicMaterial({color:'#39ff14',transparent:true,opacity:.85,depthWrite:false}));scene.add(pickupGlow);
  const panelGlow=new THREE.Mesh(hatch.geometry,new THREE.MeshBasicMaterial({color:'#39ff14',transparent:true,opacity:.85,side:THREE.DoubleSide,depthWrite:false}));scene.add(panelGlow);
  let lastResolution='auto',wasOnlineAuto=false;
  const multiplayerQuality=createMultiplayerQuality();
  let renderFps=60,pixelRatio=Math.min(devicePixelRatio,1.15),qualityTime=0,frameCount=0;
  const kit={mat,metal,dark,red,blue,box,cylinder,hatch,cargo,ink};
  let robotModel,robot,carriage,heldPanel,heldCargo,transferPiece,profileId='',allianceId='';
  const buddyVisuals=[],opponentModels=new Map();
  function buildRobot(s){
    if(robot)scene.remove(robot);
    robotModel=createRobotModel(profileFor(s),s.alliance,kit);robot=robotModel.group;carriage=robotModel.carriage;heldPanel=robotModel.heldPanel;heldCargo=robotModel.heldCargo;scene.add(robot);
    robot.traverse(o=>o.castShadow=false);profileId=s.profileId;allianceId=s.alliance;
    for(const v of buddyVisuals)scene.remove(v.group);buddyVisuals.length=0;
  }
  let pieceVisuals=[],flightVisuals=[];
  const looseCargo=createCargoInstances(scene,ballGeometry,cargoMat,ink.silhouetteMaterial);
  transferPiece=new THREE.Group();const transferPanel=hatch(),transferCargo=cargo();transferPiece.add(transferPanel,transferCargo);scene.add(transferPiece);
  const stableCamera=createStableFollowCamera(),scoringCamera=createScoringCamera();
  let revision=0,smoothFov=50,lastMode='',smoothPosition=new THREE.Vector3(),smoothTarget=new THREE.Vector3();
  const resize=new ResizeObserver(()=>{renderer.setSize(container.clientWidth,container.clientHeight,false);ink.resize(container.clientWidth,container.clientHeight);camera.aspect=container.clientWidth/container.clientHeight;camera.updateProjectionMatrix();});resize.observe(container);
  const fitPoints=[];for(const x of [-8.45,8.45])for(const z of [-4.4,4.4])fitPoints.push(new THREE.Vector3(x,.1,z));for(const x of [-2.44,2.44])for(const z of [-3.55,3.55])fitPoints.push(new THREE.Vector3(x,3.17,z));
  function overviewPosition(screen){
    const reserve=screen==='game'&&container.clientWidth>=700&&!document.body.classList.contains('replaying')?Math.min(300,container.clientWidth*.28)/container.clientWidth:0;
    const targetX=screen==='menu'?-2:8.45*reserve/(.95-reserve);
    const yaw=screen==='menu'?-.18:0,elevation=screen==='menu'?.88:.94,targetPoint=new THREE.Vector3(targetX,.4,0),dir=new THREE.Vector3(Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(yaw)*Math.cos(elevation));
    let low=8,high=42;camera.fov=50;camera.updateProjectionMatrix();
    for(let i=0;i<11;i++){const d=(low+high)/2;camera.position.copy(targetPoint).addScaledVector(dir,d);camera.lookAt(targetPoint);camera.updateMatrixWorld();const fits=fitPoints.every(p=>{const v=p.clone().project(camera);return v.x>-.95&&v.x<.95-2*reserve&&Math.abs(v.y)<.82;});if(fits)high=d;else low=d;}
    return {position:targetPoint.clone().addScaledVector(dir,high*(screen==='menu'?.86:1)),target:targetPoint};
  }
  function render(s,{cameraMode='overview',screen='game',dt=1/60,replayView=false,autoPreview=false,settings={},refreshHz=60,multiplayer=false}={}){
    if(profileId!==s.profileId||allianceId!==s.alliance)buildRobot(s);
    const r=s.robot,p=profileFor(s);
    if(renderer.shadowMap.enabled!==(settings.shadows!==false)){renderer.shadowMap.enabled=settings.shadows!==false;renderer.shadowMap.needsUpdate=true;}
    const onlineAuto=multiplayer&&(!settings.resolution||settings.resolution==='auto');
    if(onlineAuto){
      const ratio=multiplayerQuality.sample({width:container.clientWidth,height:container.clientHeight,deviceScale:devicePixelRatio,hertz:Math.min(settings.fpsCap||refreshHz,refreshHz),dt});
      if(Math.abs(ratio-pixelRatio)>.01){pixelRatio=ratio;renderer.setPixelRatio(pixelRatio);}
    }else if(wasOnlineAuto||settings.resolution==='auto'&&lastResolution!=='auto'){
      multiplayerQuality.reset();pixelRatio=Math.min(devicePixelRatio,1.15);renderer.setPixelRatio(pixelRatio);
    }
    wasOnlineAuto=onlineAuto;lastResolution=settings.resolution||'auto';
    if(settings.resolution&&settings.resolution!=='auto'&&Math.abs(pixelRatio-Number(settings.resolution))>.01){pixelRatio=Number(settings.resolution);renderer.setPixelRatio(pixelRatio);}
    poseRobot(robotModel,r,p,{partners:s.partners||[],deployment:s.buddyDeployment||0,rampFold:s.buddyRampFold||0,intaking:!!s.action||s.assist?.type==='station',dt});
    const placingPort=s.ports.find(port=>port.id===r.placementPortId),placingProgress=r.placementProgress||0;
    const aimingHatch=s.assist?.kind==='hatch'&&s.assist.stage==='transfer'&&s.assist.portId===r.placementPortId;
    if(placingPort)poseHatchPlacement(robotModel,portAnchor(placingPort),placingProgress,{aim:aimingHatch,frame:r.placementFrame});
    else if(s.assist?.stage==='transfer'&&s.assist.type!=='station'){
      if(s.assist.kind==='hatch'){poseHatchPlacement(robotModel,portAnchor(s.ports.find(port=>port.id===s.assist.portId)),hatchStrokeProgress(s.assist.stageTime));}
      else robotModel.tool.position.z=Math.min(1,s.assist.stageTime/.5)*.12;
    }
    while(buddyVisuals.length<(s.partners||[]).length){const model=createRobotModel(PROFILES[1],s.alliance,kit);model.group.traverse(o=>o.castShadow=false);scene.add(model.group);buddyVisuals.push(model);}
    buddyVisuals.forEach((model,i)=>{const partner=s.partners?.[i];model.group.visible=!!partner;if(partner)poseRobot(model,{...partner,lift:.31,held:null,climb:null},PROFILES[1],{selected:false});});
    const activeOpponents=new Set((s.remoteRobots||[]).map(robot=>robot.id+':'+robot.alliance+':'+robot.profileId));
    for(const [key,model] of opponentModels)if(!activeOpponents.has(key)){
      scene.remove(model.group);
      opponentModels.delete(key);
    }
    for(const opponent of s.remoteRobots||[]){
      const key=opponent.id+':'+opponent.alliance+':'+opponent.profileId;
      let model=opponentModels.get(key);
      if(!model){
        model=createRobotModel(profileFor(opponent),opponent.alliance,kit);
        model.group.traverse(mesh=>mesh.castShadow=false);
        scene.add(model.group);
        opponentModels.set(key,model);
      }
      model.group.visible=true;
      poseRobot(model,opponent,profileFor(opponent),{selected:false,dt});
      const port=s.ports.find(candidate=>candidate.id===opponent.placementPortId);
      if(port)poseHatchPlacement(model,portAnchor(port),opponent.placementProgress||0,{aim:false,frame:opponent.placementFrame});
    }
    drawPins(s,screen);
    while(pieceVisuals.length<s.pieces.length)pieceVisuals.push(null);
    for(let i=0;i<pieceVisuals.length;i++){
      const g=s.pieces[i];if(!g){if(pieceVisuals[i])pieceVisuals[i].visible=false;continue;}
      if(!pieceVisuals[i]||pieceVisuals[i].userData.kind!==g.kind){if(pieceVisuals[i])scene.remove(pieceVisuals[i]);pieceVisuals[i]=g.kind==='hatch'?hatch():new THREE.Object3D();pieceVisuals[i].userData.kind=g.kind;pieceVisuals[i].traverse(o=>o.castShadow=false);scene.add(pieceVisuals[i]);}
      const v=pieceVisuals[i];v.visible=g.active;if(v.visible){v.position.set(g.x,g.y,g.z);v.scale.set(1,1,g.kind==='cargo'&&g.staged?(g.depotSquash||1):1);if(g.kind==='hatch')v.rotation.set(-Math.PI/2,0,0);else{
        v.rotation.set(g.rx??g.spin,g.ry||0,g.rz??g.spin*.31);
        Object.assign(v.userData,{squashX:g.squashX,squashY:g.squashY,squashZ:g.squashZ});
      }}
    }
    s.ports.forEach((p,i)=>{ports[i].panel.visible=p.hatch;ports[i].ball.visible=p.cargo;ports[i].retained.visible=p.cargo;});
    for(const station of stations){
      station.panel.visible=true;station.ball.visible=true;
      const own=station.side===(s.alliance==='red'?-1:1);
      station.hatchIndicator.material.color.set(own&&s.selectedPiece==='hatch'?'#ffd258':'#536174');
      station.cargoIndicator.material.color.set(own&&s.selectedPiece==='cargo'?'#ffd258':'#536174');
    }
    transferPiece.visible=false;
    if(s.assist?.type==='station'&&s.assist.stage==='transfer'){
      const a=s.assist,side=s.alliance==='red'?-1:1,station=stations.find(st=>st.side===side&&st.z===a.stationZ);
      if(station){
        robot.updateMatrixWorld(true);station.station.updateMatrixWorld(true);
        const supply=a.kind==='hatch'?station.panel:station.ball,held=a.kind==='hatch'?heldPanel:heldCargo;
        const pose=intakeTransferPose(supply.getWorldPosition(new THREE.Vector3()),held.getWorldPosition(new THREE.Vector3()),supply.getWorldQuaternion(new THREE.Quaternion()),held.getWorldQuaternion(new THREE.Quaternion()),a.stageTime/.65,{twoSided:a.kind==='hatch'});
        transferPiece.visible=true;transferPiece.position.copy(pose.position);transferPiece.quaternion.copy(pose.quaternion);
        transferPanel.visible=a.kind==='hatch';transferCargo.visible=a.kind==='cargo';supply.visible=false;
      }
    }else if(s.action?.source==='floor'&&s.action.stage!=='lower'){
      const a=s.action,g=s.pieces[a.pieceIndex];
      if(g&&g.active){
        robot.updateMatrixWorld(true);const held=a.kind==='hatch'?heldPanel:heldCargo;
        const sourceQuaternion=new THREE.Quaternion().setFromEuler(new THREE.Euler(g.kind==='hatch'?-Math.PI/2:g.rx||0,g.ry||0,g.rz||0));
        const pose=intakeTransferPose(new THREE.Vector3(g.x,g.y,g.z),held.getWorldPosition(new THREE.Vector3()),sourceQuaternion,held.getWorldQuaternion(new THREE.Quaternion()),a.time/a.duration,{floorHatch:a.kind==='hatch'});
        pieceVisuals[a.pieceIndex].visible=false;transferPiece.visible=true;transferPiece.position.copy(pose.position);transferPiece.quaternion.copy(pose.quaternion);
        transferPanel.visible=a.kind==='hatch';transferCargo.visible=a.kind==='cargo';
      }
    }
    looseCargo.update(pieceVisuals);
    while(flightVisuals.length<s.flights.length){const b=cargo();b.castShadow=false;scene.add(b);flightVisuals.push(b);}flightVisuals.forEach((b,i)=>{b.visible=i<s.flights.length;if(b.visible){const f=s.flights[i];b.position.set(f.x,f.y,f.z);b.rotation.x+=dt*5;}});
    const status=targetStatus(s),cargoAim=(r.held||s.selectedPiece)==='cargo';target.visible=!!status.highlight&&screen==='game'&&!cargoAim;cargoTarget.visible=!!status.highlight&&screen==='game'&&cargoAim;
    if(status.port){const a=portAnchor(status.port,r.held||s.selectedPiece);target.position.set(a.x+a.nx*.05,a.y,a.z+a.nz*.05);target.lookAt(target.position.clone().add(new THREE.Vector3(a.nx,0,a.nz)));target.material.color.set(status.willReject?'#ff3030':status.ready?'#a6ffb1':'#ffe090');cargoTarget.position.copy(target.position);cargoTarget.quaternion.copy(target.quaternion);cargoTarget.material.color.set(status.willReject?'#ff3030':'#a6ffb1');}
    const zone=climbZone(s);climbMarker.position.set(zone.x,.087,zone.z);climbMarker.visible=screen==='game'&&!replayView&&zone.near&&!r.climb&&!s.buddyRaised&&!['sandstorm','field-reset','settling','finished'].includes(s.phase);
    climbSigns.forEach((sign,i)=>{sign.visible=climbMarker.visible&&zone.target===i+2;sign.position.set(zone.x-(s.alliance==='red'?-1:1)*.35,.21,zone.z+(zone.z>0?-.74:.74));});
    const effective=autoPreview?'follow':effectiveCamera(s,screen,cameraMode),force=effective==='robot';
    robot.visible=effective!=='robot';
    if(effective==='robot'){
      const guide=sandstormScoringGuide(s,status);target.visible=guide.visible&&!cargoAim;cargoTarget.visible=guide.visible&&cargoAim;
      target.material.color.set(guide.color);cargoTarget.material.color.set(guide.color);target.material.opacity=cargoTarget.material.opacity=guide.opacity;
    }else{target.material.opacity=cargoTarget.material.opacity=GUIDE_OPACITY;cargoTarget.material.color.set(status.willReject?'#ff3030':'#a6ffb1');}
    guideBacking.visible=effective==='robot'&&target.visible;guideBacking.position.copy(target.position);guideBacking.quaternion.copy(target.quaternion);
    // Keep the held piece at the same world-space grip in every camera. A
    // camera-attached duplicate used to pop into view at the end of intake.
    if(effective==='robot'&&r.held){robot.updateMatrixWorld(true);const held=r.held==='hatch'?heldPanel:heldCargo;transferPiece.visible=true;transferPanel.visible=r.held==='hatch';transferCargo.visible=r.held==='cargo';transferPiece.position.copy(held.getWorldPosition(new THREE.Vector3()));transferPiece.quaternion.copy(held.getWorldQuaternion(new THREE.Quaternion()));}
    robotShadow.position.set(r.x,Math.max(0,r.y-.02)+.006,r.z);robotShadow.rotation.z=-r.heading;
    const pickup=intakeTarget(s,p);pickupGlow.visible=panelGlow.visible=false;
    if(pickup){
      const glow=pickup.kind==='cargo'?pickupGlow:panelGlow;
      if(pickup.type==='floor'){const g=pickup.piece;glow.position.set(g.x,g.y+.006,g.z);glow.rotation.set(pickup.kind==='hatch'?-Math.PI/2:0,0,0);if(s.action?.stage==='transfer'&&transferPiece.visible){glow.position.copy(transferPiece.position);glow.quaternion.copy(transferPiece.quaternion);}glow.visible=true;}
      else{const st=stations.find(st=>st.side===(s.alliance==='red'?-1:1)&&st.z===pickup.stationZ);if(st){st.station.updateMatrixWorld(true);const supply=pickup.kind==='cargo'?st.ball:st.panel;glow.position.copy(supply.getWorldPosition(new THREE.Vector3()));glow.quaternion.copy(supply.getWorldQuaternion(new THREE.Quaternion()));glow.visible=supply.visible;if(s.assist?.stage==='transfer'){glow.position.copy(transferPiece.position);glow.quaternion.copy(transferPiece.quaternion);glow.visible=true;}}}
    }
    let desiredPos,desiredTarget,rocketView=null;
    if(effective==='robot'){
      camera.fov=86;const pose=firstPersonPose(r);desiredPos=new THREE.Vector3(pose.position.x,pose.position.y,pose.position.z);desiredTarget=new THREE.Vector3(pose.target.x,pose.target.y,pose.target.z);
    }else if(effective==='stable'){
      camera.fov=65;if(lastMode!=='stablegame')stableCamera.reset();const pose=stableCamera.pose(s,dt);if(pose.turning)revision++;desiredPos=new THREE.Vector3(pose.position.x,pose.position.y,pose.position.z);desiredTarget=new THREE.Vector3(pose.target.x,pose.target.y,pose.target.z);

    }else if(effective==='follow'){
      camera.fov=72;const pose=followPose(r);desiredPos=new THREE.Vector3(pose.position.x,pose.position.y,pose.position.z);desiredTarget=new THREE.Vector3(pose.target.x,pose.target.y,pose.target.z);
    }else{const fit=overviewPosition(screen);desiredPos=fit.position;desiredTarget=fit.target;}
    if(effective==='stable'){
      if(lastMode!=='stablegame')scoringCamera.reset();
      const pose=scoringCamera.adjust(s,{position:desiredPos,target:desiredTarget},dt);if(pose.turning)revision++;rocketView=pose.rocketView;
      desiredPos.set(pose.position.x,pose.position.y,pose.position.z);desiredTarget.set(pose.target.x,pose.target.y,pose.target.z);
    }
    if(screen==='game')camera.fov=Math.min(110,camera.fov+(settings.fov||72)-72);
    const identity=effective+screen;if(!lastMode||force||lastMode==='robotgame'){smoothPosition.copy(desiredPos);smoothTarget.copy(desiredTarget);smoothFov=camera.fov;}else{smoothPosition.lerp(desiredPos,1-Math.exp(-dt*13));smoothTarget.lerp(desiredTarget,1-Math.exp(-dt*15));smoothFov+=(camera.fov-smoothFov)*(1-Math.exp(-dt*13));}camera.fov=smoothFov;
    lastMode=identity;camera.position.copy(smoothPosition);camera.lookAt(smoothTarget);camera.updateProjectionMatrix();
    const subjects=[{x:r.x,y:r.y+.3,z:r.z},{x:r.x+Math.sin(r.heading)*.5,y:r.y+r.lift,z:r.z+Math.cos(r.heading)*.5}];
    if(status.port&&status.ready){const a=portAnchor(status.port,r.held||s.selectedPiece);subjects.push(a);}
    for(const g of rocketGroups){const fade=screen==='game'&&effective!=='robot'&&!rocketScoringFaceVisible(rocketView,camera.position,r,g)&&subjects.some(subject=>rocketOccludes(camera.position,subject,g));const opacity=advanceCameraFade(g,fade,dt);if(opacity.moving)revision++;applyRocketOpacity(g,opacity.opacity);}
    // Adapt the pixel budget after sustained slow render frames, without
    // changing game speed, collision steps, or control response.
    renderFps+=(1/Math.max(.001,dt)-renderFps)*.08;qualityTime+=dt;frameCount++;
    if(!onlineAuto&&(!settings.resolution||settings.resolution==='auto')&&qualityTime>1.5&&frameCount>25){const next=renderFps<Math.min(settings.fpsCap||refreshHz,refreshHz)*.75?Math.max(.75,pixelRatio-.15):renderFps>Math.min(settings.fpsCap||refreshHz,refreshHz)*.95?Math.min(Math.min(devicePixelRatio,1.15),pixelRatio+.05):pixelRatio;if(Math.abs(next-pixelRatio)>.01){pixelRatio=next;renderer.setPixelRatio(pixelRatio);}qualityTime=0;frameCount=0;}
    renderer.render(scene,camera);
  }
  function thumbnails(profiles){
    const tr=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});tr.setSize(360,260);tr.setPixelRatio(1);tr.setClearColor('#152342',0);tr.toneMapping=THREE.NoToneMapping;
    const ti=createIllustratedMaterials();ti.resize(360,260);const tm=ti.material,ts=new THREE.Scene();ts.add(new THREE.HemisphereLight('#ffffff','#52627e',1.5));const light=new THREE.DirectionalLight('#ffffff',2.1);light.position.set(-2,5,4);ts.add(light);
    const tbox=(w,h,d,m,x=0,y=0,z=0,parent=ts)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);parent.add(o);return o;};
    const tcyl=(rt,rb,h,m,x,y,z,parent=ts,sides=24)=>{const o=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,sides),m);o.position.set(x,y,z);parent.add(o);return o;};
    const th=()=>hatch();
    const tk={mat:tm,metal:tm('#aab3c3'),dark:tm('#202835'),red:tm('#ed1c24'),blue:tm('#0057dc'),box:tbox,cylinder:tcyl,hatch:th,cargo:()=>{const b=new THREE.Mesh(ballGeometry,tm('#ffffff',{map:cargoTexture}));ti.outline(b);return b;},ink:ti};
    const images={};
    for(const p of profiles){const model=createRobotModel(p,'red',tk);ts.add(model.group);const rr={x:0,z:0,y:0,heading:-.30,lift:p.maxLevel>1?.8:.48,held:p.hatchOnly?'hatch':'cargo',climb:null};poseRobot(model,rr,p,{selected:false,deployment:p.buddyCapacity?1:0});
      const half=p.buddyCapacity?1.23:1.05,cam=new THREE.OrthographicCamera(-half*360/260,half*360/260,half,-half,.1,20);cam.position.set(2.5,2.2,3.5);cam.lookAt(0,.72,0);tr.render(ts,cam);images[p.id]=tr.domElement.toDataURL('image/png');ts.remove(model.group);
    }tr.dispose();tr.forceContextLoss();return images;
  }
  return {render,thumbnails,performance:()=>({fps:Math.round(renderFps),scale:Math.round(pixelRatio*100),calls:renderer.info.render.calls,batching}),revision:()=>revision,driveHeading(){const dir=new THREE.Vector3();camera.getWorldDirection(dir);return Math.atan2(dir.x,dir.z);},resetOverview(){revision++;stableCamera.reset();scoringCamera.reset();}};
}
