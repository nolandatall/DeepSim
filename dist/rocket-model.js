import {wingBend,wingOutline,ROCKET_WING} from './rocket-wings.js';
import * as THREE from './vendor/three.module.js';
// Flat scoring faces retain the engine's existing anchors. Cosmetic shell,
// nosecone and guardrail-mounted wings follow 2019 Manual Figures 4-12–4-15.
export function rocketHatchCutout(y){
 const hole=new THREE.Path(),r=.20955,w=.1016,neck=.3175,theta=Math.acos(w/r),h=Math.sqrt(r*r-w*w);
 hole.moveTo(-w,y-neck);hole.lineTo(w,y-neck);hole.lineTo(w,y-h);hole.absarc(0,y,r,-theta,theta,false);hole.lineTo(w,y+neck);hole.lineTo(-w,y+neck);hole.lineTo(-w,y+h);hole.absarc(0,y,r,Math.PI-theta,Math.PI+theta,false);hole.closePath();return hole;
}
function badge(text,color,width,height){
 if(typeof document==='undefined')return null;const c=document.createElement('canvas');c.width=256;c.height=128;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.font='bold 66px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,128,64);
 const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;const mesh=new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,side:THREE.DoubleSide}));mesh.name='rocket-print';return mesh;
}
export function createRocket(side,z,kit){
 const {scene,box,mat,metal,dark,red,blue}=kit,group=new THREE.Group(),cx=side*2.44,inboard=-Math.sign(z),alliance=side<0?red:blue,skin=mat('#d0d4d6'),black=mat('#12191e'),seam=mat('#79838b'),boltPoints=[];
 group.name='rocket';scene.add(group);
 const bendWing=geometry=>{const a=geometry.attributes.position;for(let i=0;i<a.count;i++){a.setZ(i,a.getZ(i)+wingBend(a.getX(i)));}a.needsUpdate=true;geometry.computeVertexNormals();return geometry;};
 const base=new THREE.Mesh(new THREE.CylinderGeometry(.57,.63,.08,24),dark);base.position.set(cx,.04,z);group.add(base);
 function face(x,zz,nx,nz,width,front){
  const g=new THREE.Group();g.name=front?'rocket-front-face':'rocket-hatch-face';g.position.set(x,0,zz);const angle=Math.atan2(nx,nz);g.rotation.y=angle;group.add(g);
  const shape=new THREE.Shape();shape.moveTo(-width/2,.12);shape.lineTo(width/2,.12);shape.lineTo(width/2,2.35);shape.lineTo(-width/2,2.35);shape.closePath();
  for(let level=1;level<=3;level++){
   const y=(front?.70:.48)+(level-1)*.71;
   if(front){const hole=new THREE.Path();hole.absarc(0,y,.204,0,Math.PI*2,true);shape.holes.push(hole);const rim=new THREE.Mesh(new THREE.TorusGeometry(.207,.005,5,40),metal);rim.position.set(0,y,.020);g.add(rim);}
   else{
    shape.holes.push(rocketHatchCutout(y));
    // Exposed lower ramp and short upper backstop, rather than a black box
    // covering the opening. Hook tape sits beside the hatch on the flat skin.
    const ramp=box(.39,.018,.26,metal,0,y-.19,-.12,g);ramp.rotation.x=-.32;
    box(.20,.075,.018,skin,0,y+.235,-.065,g);
    for(const sx of [-1,1])box(.0508,.254,.003,black,sx*.240,y,.020,g);
   }
   for(const px of [-width/2+.025,width/2-.025])for(const py of [y-.28,y,y+.28])boltPoints.push(x+Math.cos(angle)*px+nx*.019,py,zz-Math.sin(angle)*px+nz*.019);
  }
  const mesh=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.016,bevelEnabled:false,curveSegments:40}),skin);mesh.name='rocket-flat-panel';mesh.castShadow=true;g.add(mesh);
  for(const px of [-width/2,width/2])box(.010,2.24,.019,seam,px,1.235,.008,g);
  for(const y of [.12,.90,1.61,2.34])box(width,.007,.018,seam,0,y,.009,g);
 }
 face(cx,z+inboard*.52,0,inboard,.52,true);
 for(const sign of [-1,1])face(cx+sign*.44,z+inboard*.33,sign*.8,inboard*.6,.64,false);
 box(1.05,2.23,.018,skin,cx,1.235,z-.045*inboard,group);
 for(const sign of [-1,1]){const a=[cx+sign*.632,.12,z+inboard*.074],b=[cx+sign*.525,.12,z-inboard*.045],c=[b[0],2.35,b[2]],d=[a[0],2.35,a[2]],v=[];for(const q of [a,b,c,a,c,d])v.push(...q);const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(v,3));geometry.computeVertexNormals();group.add(new THREE.Mesh(geometry,mat('#d0d4d6',{side:THREE.DoubleSide})));}

 // Curved ogive silhouette, alliance front, black rear and black upper tip.
 const profile=[];for(let i=0;i<=16;i++){const t=i/16;profile.push(new THREE.Vector2(.55*Math.sin(t*Math.PI/2),3.17-.82*t));}profile.reverse();
 const nose=new THREE.Group();nose.name='rocket-nose';nose.position.set(cx,0,z);nose.rotation.y=inboard>0?0:Math.PI;group.add(nose);
 for(const [points,start,length,material] of [[profile,Math.PI/2,Math.PI,black],[profile.slice(13),-Math.PI/2,Math.PI,black],[profile.slice(0,14),-Math.PI/2,Math.PI,alliance]]){const m=new THREE.Mesh(new THREE.LatheGeometry(points,24,start,length),material);m.name='rocket-curved-nose';m.castShadow=true;nose.add(m);}
 const first=badge('FIRST','#ffffff',.23,.115);if(first){first.position.set(cx,2.56,z+inboard*.51);first.rotation.y=inboard>0?0:Math.PI;group.add(first);}
 for(const sign of [-1,1]){
  const outer=new THREE.Shape(),outline=wingOutline();outer.moveTo(sign*outline[0].u,outline[0].y);for(const q of outline.slice(1))outer.lineTo(sign*q.u,q.y);outer.closePath();
  const wing=new THREE.Mesh(bendWing(new THREE.ExtrudeGeometry(outer,{depth:ROCKET_WING.thickness,bevelEnabled:false,curveSegments:16})),black);wing.name='rocket-wing';wing.position.set(cx,0,z-inboard*ROCKET_WING.back);wing.rotation.y=inboard>0?0:Math.PI;group.add(wing);
  const inner=new THREE.Shape();inner.moveTo(sign*.49,.145);inner.lineTo(sign*1.08,.145);inner.bezierCurveTo(sign*.86,.44,sign*.65,1.12,sign*.49,1.72);inner.closePath();const colored=new THREE.Mesh(bendWing(new THREE.ShapeGeometry(inner,16)),alliance);colored.position.set(cx,0,z-inboard*.535);colored.rotation.y=inboard>0?0:Math.PI;colored.name='rocket-wing-insert';group.add(colored);
  const patch=new THREE.Shape();patch.moveTo(sign*.49,.15);patch.lineTo(sign*.87,.15);patch.lineTo(sign*.49,.80);patch.closePath();const white=new THREE.Mesh(bendWing(new THREE.ShapeGeometry(patch)),skin);white.position.set(cx,0,z-inboard*.530);white.rotation.y=inboard>0?0:Math.PI;group.add(white);
  const year=badge('2019',side<0?'#d51c27':'#1354c7',.23,.09);if(year){year.position.set(cx+sign*.66,.25,z-inboard*.16);year.rotation.y=Math.atan2(sign*.7,inboard);group.add(year);}
 }
 const bolts=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(boltPoints,3)),new THREE.PointsMaterial({color:'#263139',size:.009,sizeAttenuation:true}));bolts.name='rocket-rivets';group.add(bolts);
 return {group,x:cx,z,fade:1};
}
