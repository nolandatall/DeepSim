import * as THREE from './vendor/three.module.js';
import {terrainHeight} from './hab.js';
function roundedRect(w,h,r){const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;}
export function createRobotModel(p,alliance,kit){
  const {mat,metal,dark,red,blue,box,cylinder,hatch,cargo,ink}=kit,g=new THREE.Group();
  const ringShape=roundedRect(.86,.98,.085),inner=roundedRect(.66,.78,.035);const hole=new THREE.Path(inner.getPoints());ringShape.holes.push(hole);
  const bumperGeometry=new THREE.ExtrudeGeometry(ringShape,{depth:.20,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.012,bevelThickness:.008,curveSegments:8});bumperGeometry.rotateX(-Math.PI/2);
  const bumper=new THREE.Mesh(bumperGeometry,alliance==='red'?red:blue);bumper.position.y=.06;bumper.castShadow=true;g.add(bumper);
  box(.76,.045,.87,dark,0,.035,0,g);box(.65,.075,.76,metal,0,.29,0,g);
  for(let x=-.25;x<=.26;x+=.125)box(.018,.012,.65,dark,x,.334,0,g);
  for(let z=-.28;z<=.29;z+=.14)box(.57,.013,.015,dark,0,.335,z,g);
  box(.24,.10,.25,mat(p.color),0,.40,-.15,g);
  const height=p.maxLevel>1?1.05:.77;
  for(const x of [-.23,.23])box(.037,height,.037,metal,x,.36+height/2,.10,g);box(.50,.035,.04,metal,0,.36+height,.10,g);
  const movingMast=new THREE.Group();g.add(movingMast);const movingHeight=p.maxLevel>1?.95:.67;
  for(const x of [-.18,.18])box(.028,movingHeight,.028,metal,x,.36+movingHeight/2,.15,movingMast);box(.39,.028,.035,dark,0,.36+movingHeight,.15,movingMast);
  const cable=cylinder(.008,.008,1,dark,0,.5,.15,g,8),carriage=new THREE.Group();g.add(carriage);
  box(.52,.05,.22,mat(p.color),0,0,.24,carriage);
  for(const x of [-.27,.27])box(.035,.075,.29,metal,x,-.025,.30,carriage);
  const rollers=[];
  if(!p.hatchOnly){const roller=cylinder(.055,.055,.52,dark,0,-.035,.405,carriage,16);roller.rotation.z=Math.PI/2;rollers.push(roller);}
  if(p.floorHatch){const scoop=box(.52,.018,.26,metal,0,-.09,.43,carriage);scoop.rotation.x=.17;for(const x of [-.16,.16])box(.025,.04,.28,mat('#f1c53d'),x,-.07,.43,carriage);}
  const grip=cylinder(.095,.095,.04,dark,0,.03,.38,carriage,24);grip.rotation.x=Math.PI/2;
  const heldPanel=hatch();heldPanel.position.set(0,.02,.47);carriage.add(heldPanel);const heldCargo=cargo();heldCargo.position.set(0,.025,.44);carriage.add(heldCargo);
  const legs=[];for(const x of [-.26,.26])for(const z of [-.30,.30]){const leg=cylinder(.021,.021,1,metal,x,0,z,g,10),foot=box(.11,.028,.13,dark,x,0,z,g);legs.push({x,z,leg,foot});}
  let buddy=null;
  if(p.buddyCapacity){const beam=box(2.4,.055,.065,metal,0,.34,-.22,g),platforms=[];
    for(const side of [-1,1]){const column=cylinder(.023,.023,1,metal,side*1.12,.1,-.22,g,12),platform=box(.80,.024,.84,metal,side*1.12,.024,0,g);for(const z of [-.28,0,.28])box(.71,.015,.018,dark,0,.018,z,platform);platforms.push({side,column,platform});}
    buddy={beam,platforms};
  }
  const selection=new THREE.Mesh(new THREE.RingGeometry(.61,.625,64),new THREE.MeshBasicMaterial({color:'#ffdb75',side:THREE.DoubleSide,transparent:true,opacity:.85}));selection.rotation.x=-Math.PI/2;selection.position.y=.008;g.add(selection);
  const arrow=new THREE.Mesh(new THREE.ConeGeometry(.07,.19,3),new THREE.MeshBasicMaterial({color:'#ffe09b'}));arrow.rotation.x=Math.PI/2;arrow.position.set(0,.02,.67);g.add(arrow);ink.outlineTree(g);
  return {group:g,carriage,movingMast,cable,heldPanel,heldCargo,legs,rollers,buddy,selection,arrow};
}
export function poseRobot(model,r,p,{partners=[],deployment=0,selected=true,intaking=false,dt=0}={}){
  model.group.position.set(r.x,r.y,r.z);model.group.rotation.y=r.heading;model.carriage.position.y=r.lift;
  model.movingMast.position.y=p.maxLevel>1?Math.max(0,r.lift-.65)*.54:0;
  const top=.36+(p.maxLevel>1?.95:.67)+model.movingMast.position.y;model.cable.scale.y=Math.max(.025,Math.abs(top-r.lift));model.cable.position.y=(top+r.lift)/2;
  model.heldPanel.visible=r.held==='hatch';model.heldCargo.visible=r.held==='cargo';model.selection.visible=selected;model.arrow.visible=selected;
  for(const roller of model.rollers)roller.rotation.x+=intaking?dt*12:0;
  for(const part of model.legs){const c=r.climb;part.leg.visible=part.foot.visible=!!c;if(!c)continue;
    const foot=c.feet?.find(f=>f.x===part.x&&f.z===part.z);const fx=r.x+part.x*Math.cos(r.heading)+part.z*Math.sin(r.heading),fz=r.z-part.x*Math.sin(r.heading)+part.z*Math.cos(r.heading);
    const footY=foot?.y??terrainHeight(fx,fz)+.02,mount=r.y+.18,length=Math.max(.005,mount-footY);
    part.leg.scale.y=length;part.leg.position.y=.18-length/2;part.foot.position.y=footY-r.y;
  }
  if(model.buddy){model.buddy.beam.scale.x=.31+.69*deployment;
    for(let i=0;i<2;i++){const part=model.buddy.platforms[i],mate=partners[i],x=part.side*(.31+.81*deployment),base=mate?mate.y-r.y:0.024;
      part.platform.position.set(x,base-.012,0);part.platform.scale.x=.25+.75*deployment;
      part.column.position.set(x,(.34+base)/2,-.22);part.column.scale.y=Math.max(.02,.34-base);}
  }
}
