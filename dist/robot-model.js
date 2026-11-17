import {BUDDY_DECK,buddyPlatformPose} from './buddy-platforms.js';
import {batchStaticGeometry} from './static-batch.js';
import * as THREE from './vendor/three.module.js';
import {terrainHeight} from './hab.js';
function roundedRect(w,h,r){const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;}
export function createRobotModel(p,alliance,kit){
  const {mat,metal,dark,red,blue,box,cylinder,hatch,cargo,ink}=kit,g=new THREE.Group();
  const ringShape=roundedRect(.86,.98,.075),inner=roundedRect(.70,.82,.035);const hole=new THREE.Path(inner.getPoints());ringShape.holes.push(hole);
  const bumperGeometry=new THREE.ExtrudeGeometry(ringShape,{depth:.117,bevelEnabled:true,bevelSegments:4,steps:1,bevelSize:.014,bevelThickness:.014,curveSegments:8});bumperGeometry.rotateX(-Math.PI/2);
  const bumper=new THREE.Mesh(bumperGeometry,alliance==='red'?red:blue);bumper.position.y=.04;bumper.castShadow=true;g.add(bumper);
  box(.76,.045,.87,dark,0,.035,0,g);box(.65,.055,.76,metal,0,.205,0,g);
  const accent=mat(p.color),graphite=mat('#303946');
  // A clean aluminum electronics deck replaces the old crosshatched braces.
  for(const x of [-.295,.295]){box(.035,.035,.70,dark,x,.247,0,g);box(.037,.009,.34,accent,x,.270,.13,g);}
  box(.58,.014,.075,accent,0,.244,.325,g);
  box(.145,.105,.215,graphite,-.205,.285,-.23,g); // battery
  box(.125,.012,.16,dark,-.205,.343,-.23,g);
  for(const x of [-.24,-.17])box(.022,.018,.024,metal,x,.355,-.19,g);
  box(.19,.048,.16,accent,.015,.261,-.24,g); // controller cover
  box(.13,.012,.095,dark,.015,.292,-.24,g);
  for(const x of [-.025,.015,.055])box(.012,.006,.025,metal,x,.300,-.24,g);
  box(.12,.050,.18,graphite,.225,.263,-.235,g); // power distribution
  for(const z of [-.29,-.25,-.21])box(.077,.008,.012,metal,.225,.292,z,g);
  const wire=(points,material)=>{const curve=new THREE.CatmullRomCurve3(points.map(q=>new THREE.Vector3(...q))),mesh=new THREE.Mesh(new THREE.TubeGeometry(curve,8,.006,5,false),material);g.add(mesh);};
  wire([[-.17,.355,-.19],[-.11,.36,-.135],[.14,.31,-.12],[.225,.295,-.17]],red);
  wire([[-.24,.355,-.19],[-.27,.31,-.12],[-.09,.25,.03],[.015,.295,-.19]],dark);
  if(p.drive==='swerve')for(const x of [-.25,.25])for(const z of [-.04,.235]){box(.11,.025,.11,graphite,x,.250,z,g);box(.075,.008,.016,accent,x,.267,z,g);}
  else for(const x of [-.19,.19]){box(.095,.035,.18,graphite,x,.253,.18,g);box(.055,.010,.15,accent,x,.277,.18,g);}
  const movingMast=new THREE.Group(),innerMast=new THREE.Group();g.add(movingMast);movingMast.add(innerMast);
  const carriage=new THREE.Group(),tool=new THREE.Group();carriage.add(tool);
  const bars=[],mast=p.model!=='fourbar'&&p.model!=='scoop';
  const railHeight=p.maxLevel>1?1.13:.72,railBase=.14;
  (mast?innerMast:g).add(carriage);
  if(mast){
    for(const [parent,x,height,z] of [[g,.23,railHeight,-.10],[movingMast,.185,railHeight-.06,-.045],[innerMast,.14,railHeight-.12,.005]]){
      for(const side of [-1,1])box(.032,height,.038,metal,side*x,railBase+height/2,z,parent);
      box(x*2+.034,.032,.045,dark,0,railBase+height,z,parent);
      box(x*2+.034,.04,.055,metal,0,railBase+.04,z,parent);
      if(parent!==g)for(const side of [-1,1])box(.068,.17,.09,dark,side*x,railBase+.12,z,parent);
    }
    box(.17,.028,.018,accent,0,railBase+railHeight,-.070,g);
    for(const x of [-.23,.23]){box(.080,.13,.13,graphite,x,.28,-.10,g);box(.055,.045,.014,accent,x,.30,-.025,g);const pulley=cylinder(.043,.043,.028,dark,x,railBase+railHeight-.035,-.065,g,12);pulley.rotation.z=Math.PI/2;const brace=box(.018,.65,.018,dark,x,.49,-.13,g);brace.rotation.z=x<0?.48:-.48;}
  }else{
    for(const x of [-.24,.24]){box(.055,.31,.06,dark,x,.35,-.25,g);for(const y of [.33,.49]){const link=box(.026,.026,1,metal,x,y,0,g);bars.push({link,x,y});const pivot=cylinder(.046,.046,.04,mat(p.color),x,y,-.25,g,12);pivot.rotation.z=Math.PI/2;}}
  }
  const cable=cylinder(.008,.008,1,dark,0,.5,.01,g,8);cable.visible=mast;
  // Slider blocks stay on the inner rails while only the end effector extends.
  box(.39,.15,.065,metal,0,0,.035,carriage);
  for(const x of [-.14,.14]){
    // Deep guide shoes wrap the inner rails; the forks overlap both the
    // crossplate and intake plate instead of ending at their edges.
    box(.085,.20,.10,dark,x,0,.005,carriage);
    box(.052,.065,.32,metal,x,-.045,.16,carriage);
    const brace=box(.035,.03,Math.hypot(.26,.065),metal,x,-.0475,.16,carriage);brace.rotation.x=-Math.atan2(.065,.26);
    box(.075,.06,.11,metal,x,0,.28,carriage);
  }
  box(.52,.05,.22,accent,0,0,.24,tool);
  box(.34,.012,.12,graphite,0,.032,.23,tool);
  for(const x of [-.27,.27])box(.035,.075,.29,metal,x,-.025,.30,tool);
  const rollers=[];
  if(!p.hatchOnly){
    for(const y of [-.06,.095]){const roller=cylinder(.045,.045,.49,dark,0,y,.405,tool,16);roller.rotation.z=Math.PI/2;rollers.push(roller);for(const x of [-.18,-.06,.06,.18]){const wheel=cylinder(.052,.052,.055,mat(p.color),x,y,.405,tool,12);wheel.rotation.z=Math.PI/2;rollers.push(wheel);}}
    for(const x of [-.282,.270]){
      const shape=new THREE.Shape();shape.moveTo(-.16,-.095);shape.lineTo(-.455,-.095);shape.lineTo(-.42,.14);shape.lineTo(-.20,.14);shape.closePath();
      const cheek=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.012,bevelEnabled:false}),accent);cheek.rotation.y=Math.PI/2;cheek.position.x=x;tool.add(cheek);
      for(const z of [.22,.38]){const axle=cylinder(.027,.027,.018,metal,x+.006,.025,z,tool,12);axle.rotation.z=Math.PI/2;}
    }
  }
  if(p.hatchOnly){box(.42,.045,.055,accent,0,0,.33,tool);for(const x of [-.17,.17]){const piston=cylinder(.017,.017,.16,metal,x,.03,.26,tool,10);piston.rotation.x=Math.PI/2;}}
  if(p.floorHatch){
    for(const x of [-.23,.23]){const scoop=box(.075,.018,.32,metal,x,-.09,.43,tool);scoop.rotation.x=.17;box(.026,.04,.29,mat('#f1c53d'),x,-.065,.43,tool);}
    box(.52,.035,.045,metal,0,-.09,.30,tool);
  }
  const grip=cylinder(p.hatchOnly?.115:.075,p.hatchOnly?.115:.075,.04,dark,0,.03,.38,tool,24);grip.rotation.x=Math.PI/2;
  const heldPanel=hatch();heldPanel.position.set(0,.02,.47);tool.add(heldPanel);const heldCargo=cargo();heldCargo.position.set(0,.025,.44);tool.add(heldCargo);
  const legs=[];for(const x of [-.26,.26])for(const z of [-.30,.30]){const leg=cylinder(.021,.021,1,metal,x,0,z,g,10),foot=box(.11,.028,.13,dark,x,0,z,g);legs.push({x,z,leg,foot});}
  let buddy=null;
  if(p.buddyCapacity){const beam=box(.78,.018,.065,metal,0,.015,0,g),platforms=[];
    for(const side of [-1,1]){
      const housing=box(.50,.018,.075,dark,side*.15,.015,0,g),middle=box(.50,.014,.05,metal,side*.15,.015,0,g),rail=box(.50,.010,.032,metal,side*.15,.015,0,g);
      const platform=new THREE.Group();g.add(platform);
      const outer=new THREE.Group(),rear=new THREE.Group(),outerRear=new THREE.Group();platform.add(outer,rear);outer.add(outerRear);
      // Local inner quarter is x[-.51,0], z[0,.56]. The other quarters
      // pivot at real seams instead of scaling their dimensions.
      function leaf(parent,sx,sz,y=0){
        const group=new THREE.Group();group.position.y=y;parent.add(group);
        for(const x of [.035,.475])box(.06,.03,.56,metal,side*sx*x,0,sz*.28,group);
        for(const z of [.035,.525])box(.50,.03,.045,metal,side*sx*.255,0,sz*z,group);
        const pin=cylinder(.022,.022,.08,dark,0,.01,sz*.06,group,10);pin.rotation.x=Math.PI/2;
        batchStaticGeometry(group);return group;
      }
      leaf(platform,-1,1);leaf(outer,1,1);leaf(rear,-1,-1);leaf(outerRear,1,-1);
      const tip=new THREE.Group();rear.add(tip);for(const x of [-.44,-.07])box(.06,.018,.20,metal,side*x,0,-.10,tip);
      // A nested upright connects the side arm to the folding ladder root.
      const sleeve=box(.020,.25,.020,dark,0,.20,0,g),post=box(.020,.25,.020,metal,0,.20,0,g);
      platforms.push({side,platform,outer,rear,outerRear,ramp:tip,housing,middle,rail,column:sleeve,hinge:post});
    }
    buddy={beam,platforms};
  }
  const selection=new THREE.Mesh(new THREE.RingGeometry(.61,.625,64),new THREE.MeshBasicMaterial({color:'#ffdb75',side:THREE.DoubleSide,transparent:true,opacity:.85}));selection.rotation.x=-Math.PI/2;selection.position.y=.008;g.add(selection);
  const arrow=new THREE.Mesh(new THREE.ConeGeometry(.07,.19,3),new THREE.MeshBasicMaterial({color:'#ffe09b'}));arrow.rotation.x=Math.PI/2;arrow.position.set(0,.02,.67);g.add(arrow);ink.outlineTree(g);
  batchStaticGeometry(g,[movingMast,carriage,cable,...legs.flatMap(l=>[l.leg,l.foot]),...(buddy?[buddy.beam,...buddy.platforms.flatMap(p=>[p.column,p.hinge,p.platform,p.housing,p.middle,p.rail])]:[]),selection,arrow,...bars.map(b=>b.link)]);
  batchStaticGeometry(movingMast,[innerMast]);batchStaticGeometry(innerMast,[carriage]);batchStaticGeometry(carriage,[tool]);batchStaticGeometry(tool,[heldPanel,heldCargo,...rollers]);
  return {group:g,bars,mast,railHeight,railBase,carriage,tool,movingMast,innerMast,cable,heldPanel,heldCargo,legs,rollers,buddy,selection,arrow};
}
export function poseRobot(model,r,p,{partners=[],deployment=0,rampFold=0,selected=true,intaking=false,dt=0}={}){
  model.group.position.set(r.x,r.y,r.z);model.group.rotation.set(r.pitch||0,r.heading,r.roll||0,'YXZ');
  const extension=model.mast?Math.max(0,r.lift+.14-(model.railBase+model.railHeight-.12)):0;
  model.movingMast.position.y=extension/2;model.innerMast.position.y=extension/2;model.tool.position.z=0;
  model.carriage.position.y=r.lift-extension;
  const top=model.railBase+model.railHeight-.12+extension;model.cable.scale.y=Math.max(.025,Math.abs(top-r.lift));model.cable.position.y=(top+r.lift)/2;
  for(const part of model.bars){const z0=-.25,z1=.22,y0=part.y,y1=r.lift+(part.y-.33);part.link.position.set(part.x,(y0+y1)/2,(z0+z1)/2);part.link.scale.z=Math.hypot(z1-z0,y1-y0);part.link.rotation.x=-Math.atan2(y1-y0,z1-z0);}
  model.heldPanel.visible=r.held==='hatch';model.heldCargo.visible=r.held==='cargo';model.selection.visible=selected;model.arrow.visible=selected;
  for(const roller of model.rollers)roller.rotation.x+=intaking?dt*12:0;
  for(const part of model.legs){const c=r.climb;part.leg.visible=part.foot.visible=!!c;if(!c)continue;
    const foot=c.feet?.find(f=>f.x===part.x&&f.z===part.z);const fx=r.x+part.x*Math.cos(r.heading)+part.z*Math.sin(r.heading),fz=r.z-part.x*Math.sin(r.heading)+part.z*Math.cos(r.heading);
    const footY=foot?.y??terrainHeight(fx,fz)+.02,mount=r.y+.18,length=Math.max(.005,mount-footY);
    part.leg.scale.y=length;part.leg.position.y=.18-length/2;part.foot.position.y=footY-r.y;
  }
  if(model.buddy){
    const pose=buddyPlatformPose(deployment,r.y,rampFold);
    model.group.updateMatrixWorld(true);const inv=model.group.getWorldQuaternion(new THREE.Quaternion()).invert();
    for(const part of model.buddy.platforms){
      const world=new THREE.Vector3(r.x+part.side*pose.x*Math.cos(r.heading)-.07*(1-pose.reach)*Math.sin(r.heading),r.y+pose.y+(part.side>0?.13:0)*(1-pose.reach),r.z-part.side*pose.x*Math.sin(r.heading)-.07*(1-pose.reach)*Math.cos(r.heading));
      part.platform.position.copy(model.group.worldToLocal(world));part.platform.quaternion.copy(inv).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0,r.heading,0)));
      part.outer.position.y=.035*pose.foldOuter/Math.PI;part.outer.rotation.z=part.side*pose.foldOuter;
      part.rear.position.y=.035*pose.foldRear/Math.PI;part.rear.rotation.x=pose.foldRear;
      part.outerRear.position.y=.035*pose.foldRear/Math.PI;part.outerRear.rotation.x=-pose.foldRear;
      part.ramp.position.set(0,.02,-.56);part.ramp.rotation.x=pose.foldRear;
      const y=pose.y+(part.side>0?.13:0)*(1-pose.reach),x=part.side*pose.x,dy=y-.015;
      const kneeX=x+part.side*Math.sqrt(Math.max(0,.25*.25-dy*dy/4)),kneeY=(y+.015)/2;
      for(const [link,ax,ay,bx,by] of [[part.column,x,.015,kneeX,kneeY],[part.hinge,kneeX,kneeY,x,y]]){link.position.set((ax+bx)/2,(ay+by)/2,0);link.rotation.z=-Math.atan2(bx-ax,by-ay);}
      part.middle.position.x=part.side*(.15+.38*pose.reach);part.rail.position.x=part.side*(.15+.76*pose.reach);

    }
  }
}
