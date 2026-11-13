import * as THREE from './vendor/three.module.js';
// Separate flat front and hatch faces: openings never straddle a cylinder edge.
export function createRocket(side,z,kit){
 const {scene,box,mat,metal,dark,cream,red,blue}=kit,group=new THREE.Group(),cx=side*2.44,inboard=-Math.sign(z),alliance=side<0?red:blue;
 group.name='rocket';scene.add(group);
 const base=new THREE.Mesh(new THREE.CylinderGeometry(.57,.63,.10,24),dark);base.position.set(cx,.05,z);group.add(base);
 function face(x,zz,nx,nz,width,front){
  const g=new THREE.Group();g.name=front?'rocket-front-face':'rocket-hatch-face';g.position.set(x,0,zz);g.rotation.y=Math.atan2(nx,nz);group.add(g);
  const shape=new THREE.Shape();shape.moveTo(-width/2,.12);shape.lineTo(width/2,.12);shape.lineTo(width/2,2.35);shape.lineTo(-width/2,2.35);shape.closePath();
  for(let level=1;level<=3;level++){
   const hole=new THREE.Path(),y=(front?.70:.48)+(level-1)*.71;
   if(front)hole.absarc(0,y,.204,0,Math.PI*2,true);
   else{hole.moveTo(-.21,y-.29);hole.lineTo(-.21,y+.25);hole.lineTo(-.14,y+.33);hole.lineTo(.14,y+.33);hole.lineTo(.21,y+.25);hole.lineTo(.21,y-.29);hole.closePath();}
   shape.holes.push(hole);
   if(front){const rim=new THREE.Mesh(new THREE.TorusGeometry(.211,.010,6,40),metal);rim.position.set(0,y,.020);g.add(rim);}
   else{
    // Dark compartment with a flat sill and a small upper hatch backstop.
    box(.39,.48,.018,dark,0,y,-.11,g);box(.40,.018,.18,metal,0,y-.27,-.07,g);box(.20,.04,.07,metal,0,y+.20,-.025,g);
   }
  }
  const mesh=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.016,bevelEnabled:false,curveSegments:40}),cream);mesh.name='rocket-flat-panel';mesh.castShadow=true;g.add(mesh);
  for(const x of [-width/2,width/2])box(.018,2.24,.025,metal,x,1.235,.009,g);
  for(const y of [.12,.90,1.61,2.34])box(width,.018,.020,alliance,0,y,.018,g);
 }
 face(cx,z+inboard*.52,0,inboard,.52,true);
 for(const sign of [-1,1])face(cx+sign*.44,z+inboard*.33,sign*.8,inboard*.6,.64,false);
 // Back skin and narrow seams close the shell behind the three scoring faces.
 box(1.05,2.23,.025,cream,cx,1.235,z+.045*-inboard,group);
 const roof=new THREE.Mesh(new THREE.ConeGeometry(.55,.78,6),alliance);roof.position.set(cx,2.74,z);group.add(roof);
 return {group,x:cx,z,fade:1};
}
