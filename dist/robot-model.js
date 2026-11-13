import * as THREE from './vendor/three.module.js';
import {terrainHeight} from './hab.js';
function roundedRect(w,h,r){const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;}
export function createRobotModel(p,alliance,kit){
  const {mat,metal,dark,red,blue,box,cylinder,hatch,cargo,ink}=kit,g=new THREE.Group();
  const ringShape=roundedRect(.86,.98,.075),inner=roundedRect(.70,.82,.035);const hole=new THREE.Path(inner.getPoints());ringShape.holes.push(hole);
  const bumperGeometry=new THREE.ExtrudeGeometry(ringShape,{depth:.117,bevelEnabled:true,bevelSegments:4,steps:1,bevelSize:.014,bevelThickness:.014,curveSegments:8});bumperGeometry.rotateX(-Math.PI/2);
  const bumper=new THREE.Mesh(bumperGeometry,alliance==='red'?red:blue);bumper.position.y=.04;bumper.castShadow=true;g.add(bumper);
  box(.76,.045,.87,dark,0,.035,0,g);box(.65,.055,.76,metal,0,.205,0,g);
  for(let x=-.25;x<=.26;x+=.125)box(.018,.012,.65,dark,x,.239,0,g);
  for(let z=-.28;z<=.29;z+=.14)box(.57,.013,.015,dark,0,.240,z,g);
  box(.24,.10,.25,mat(p.color),0,.29,-.23,g);
  const movingMast=new THREE.Group();g.add(movingMast);const carriage=new THREE.Group();g.add(carriage);
  const bars=[],mast=p.model!=='fourbar'&&p.model!=='scoop';
  const railHeight=p.maxLevel>1?1.03:.63,railBase=.24,lean=p.model==='angled'?-.18:p.model==='compact'?.09:0;
  if(mast){
    for(const x of [-.23,.23]){const rail=box(.037,railHeight,.037,metal,x,railBase+railHeight/2,-.10,g);rail.rotation.x=lean;}
    box(.50,.035,.05,metal,0,railBase+railHeight,-.10+Math.sin(lean)*railHeight/2,g);
    if(p.maxLevel>1){for(const x of [-.18,.18])box(.028,.91,.03,metal,x,.24+.455,-.045,movingMast);box(.39,.028,.035,dark,0,1.15,-.045,movingMast);}
    for(const x of [-.23,.23]){const brace=box(.018,.78,.018,dark,x,.63,-.10,g);brace.rotation.z=x<0?.46:-.46;}
  }else{
    // Parallel links and a compact upright replace the generic tall elevator.
    for(const x of [-.24,.24]){box(.055,.31,.06,dark,x,.35,-.25,g);for(const y of [.33,.49]){const link=box(.026,.026,1,metal,x,y,0,g);bars.push({link,x,y});const pivot=cylinder(.046,.046,.04,mat(p.color),x,y,-.25,g,12);pivot.rotation.z=Math.PI/2;}}
  }
  const cable=cylinder(.008,.008,1,dark,0,.5,-.045,g,8);cable.visible=mast;
  box(.52,.05,.22,mat(p.color),0,0,.24,carriage);
  for(const x of [-.27,.27])box(.035,.075,.29,metal,x,-.025,.30,carriage);
  const rollers=[];
  if(!p.hatchOnly){
    for(const y of [-.06,.095]){const roller=cylinder(.045,.045,.49,dark,0,y,.405,carriage,16);roller.rotation.z=Math.PI/2;rollers.push(roller);for(const x of [-.18,-.06,.06,.18]){const wheel=cylinder(.052,.052,.055,mat(p.color),x,y,.405,carriage,12);wheel.rotation.z=Math.PI/2;rollers.push(wheel);}}
    for(const x of [-.265,.265])box(.025,.22,.23,dark,x,.015,.30,carriage);
  }
  if(p.floorHatch){
    for(const x of [-.23,.23]){const scoop=box(.075,.018,.32,metal,x,-.09,.43,carriage);scoop.rotation.x=.17;box(.026,.04,.29,mat('#f1c53d'),x,-.065,.43,carriage);}
    box(.52,.035,.045,metal,0,-.09,.30,carriage);
  }
  const grip=cylinder(p.hatchOnly?.115:.075,p.hatchOnly?.115:.075,.04,dark,0,.03,.38,carriage,24);grip.rotation.x=Math.PI/2;
  const heldPanel=hatch();heldPanel.position.set(0,.02,.47);carriage.add(heldPanel);const heldCargo=cargo();heldCargo.position.set(0,.025,.44);carriage.add(heldCargo);
  const legs=[];for(const x of [-.26,.26])for(const z of [-.30,.30]){const leg=cylinder(.021,.021,1,metal,x,0,z,g,10),foot=box(.11,.028,.13,dark,x,0,z,g);legs.push({x,z,leg,foot});}
  let buddy=null;
  if(p.buddyCapacity){const beam=box(2.4,.055,.065,metal,0,.34,-.22,g),platforms=[];
    for(const side of [-1,1]){const column=cylinder(.023,.023,1,metal,side*1.12,.1,-.22,g,12),platform=box(.80,.024,.84,metal,side*1.12,.024,0,g);for(const z of [-.28,0,.28])box(.71,.015,.018,dark,0,.018,z,platform);platforms.push({side,column,platform});}
    buddy={beam,platforms};
  }
  const selection=new THREE.Mesh(new THREE.RingGeometry(.61,.625,64),new THREE.MeshBasicMaterial({color:'#ffdb75',side:THREE.DoubleSide,transparent:true,opacity:.85}));selection.rotation.x=-Math.PI/2;selection.position.y=.008;g.add(selection);
  const arrow=new THREE.Mesh(new THREE.ConeGeometry(.07,.19,3),new THREE.MeshBasicMaterial({color:'#ffe09b'}));arrow.rotation.x=Math.PI/2;arrow.position.set(0,.02,.67);g.add(arrow);ink.outlineTree(g);
  return {group:g,bars,mast,carriage,movingMast,cable,heldPanel,heldCargo,legs,rollers,buddy,selection,arrow};
}
export function poseRobot(model,r,p,{partners=[],deployment=0,selected=true,intaking=false,dt=0}={}){
  model.group.position.set(r.x,r.y,r.z);model.group.rotation.set(r.pitch||0,r.heading,r.roll||0,'YXZ');model.carriage.position.y=r.lift;
  model.movingMast.position.y=model.mast&&p.maxLevel>1?Math.max(0,r.lift-.65)*.54:0;
  const top=.36+(p.maxLevel>1?.95:.67)+model.movingMast.position.y;model.cable.scale.y=Math.max(.025,Math.abs(top-r.lift));model.cable.position.y=(top+r.lift)/2;
  for(const part of model.bars){const z0=-.25,z1=.22,y0=part.y,y1=r.lift+(part.y-.33);part.link.position.set(part.x,(y0+y1)/2,(z0+z1)/2);part.link.scale.z=Math.hypot(z1-z0,y1-y0);part.link.rotation.x=-Math.atan2(y1-y0,z1-z0);}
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
