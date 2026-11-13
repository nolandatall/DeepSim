import * as THREE from './vendor/three.module.js';
import {SHIP_AFT,SHIP_FRONT,SHIP_HALF_WIDTH as W,SHIP_END_BULKHEAD as END,SHIP_ROOF_FRONT as ROOF,SHIP_SIDE_PITCH} from './ship-layout.js';
// Six side bays occupy the aft block. The end pair has its own net bulkhead,
// center divider, tapered canopy and blank corner panels along the sides.
export function createCargoShip(side,ports,kit){
 const {scene,box,mat,metal,dark,cream,red,blue}=kit,alliance=side<0?red:blue;
 box(SHIP_FRONT-SHIP_AFT,.17,1.15,dark,side*(SHIP_FRONT+SHIP_AFT)/2,.085,0);
 box(SHIP_FRONT-SHIP_AFT,.04,W*2,metal,side*(SHIP_FRONT+SHIP_AFT)/2,.195,0);
 box(ROOF-SHIP_AFT,.035,.46,alliance,side*(ROOF+SHIP_AFT)/2,1.215,0);
 const netMaterial=new THREE.LineBasicMaterial({color:'#111923',transparent:true,opacity:.88});
 function beam(a,b,width=.027){const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),direction=end.clone().sub(start);const o=box(width,width,1,metal,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),direction.clone().normalize());o.scale.z=direction.length();return o;}
 function net(a,b,c,d){const lines=[];for(let t=0;t<=1.001;t+=.1){const p=new THREE.Vector3(...a).lerp(new THREE.Vector3(...b),t),q=new THREE.Vector3(...d).lerp(new THREE.Vector3(...c),t);lines.push(p,q);const u=new THREE.Vector3(...a).lerp(new THREE.Vector3(...d),t),v=new THREE.Vector3(...b).lerp(new THREE.Vector3(...c),t);lines.push(u,v);}const o=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines),netMaterial);scene.add(o);return o;}
 function quad(points,material){const vertices=[];for(const i of [0,1,2,0,2,3])vertices.push(...points[i]);const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();const o=new THREE.Mesh(geometry,material);o.castShadow=true;o.receiveShadow=true;scene.add(o);return o;}
 const wingMaterial=mat('#b4bdc9',{side:THREE.DoubleSide});
 for(const p of ports){
  if(p.structure!=='ship'||Math.sign(p.x)!==side)continue;
  const front=Math.abs(p.nx)>.5,width=front?.69:SHIP_SIDE_PITCH,face=new THREE.Group();face.position.set(p.x,0,p.z);face.rotation.y=Math.atan2(p.nx,p.nz);scene.add(face);
  const outline=new THREE.Shape();outline.moveTo(-width/2,.215);outline.lineTo(width/2,.215);outline.lineTo(width/2,.80);outline.lineTo(-width/2,.80);outline.closePath();
  const aperture=new THREE.Path();aperture.absarc(0,.4826,.20955,0,Math.PI*2,true);outline.holes.push(aperture);
  face.add(new THREE.Mesh(new THREE.ExtrudeGeometry(outline,{depth:.025,bevelEnabled:false,curveSegments:40}),alliance));
  for(const x of [-width/2,width/2])box(.027,.59,.04,metal,x,.505,0,face);
  box(width,.026,.03,metal,0,.80,0,face);
  box(width-.035,.024,front?.62:.50,mat('#727b88'),0,.295,front?-.31:-.25,face);
  if(!front){
   for(const x of [p.x-width/2,p.x+width/2])beam([x,.8,p.z],[x,1.215,Math.sign(p.z)*.23]);
   beam([p.x-width/2,1.215,Math.sign(p.z)*.23],[p.x+width/2,1.215,Math.sign(p.z)*.23]);
   net([p.x-width/2,.30,Math.sign(p.z)*.16],[p.x+width/2,.30,Math.sign(p.z)*.16],[p.x+width/2,1.215,Math.sign(p.z)*.16],[p.x-width/2,1.215,Math.sign(p.z)*.16]);
   for(const x of [p.x-width/2,p.x+width/2])net([x,.30,p.z],[x,.30,Math.sign(p.z)*.16],[x,1.215,Math.sign(p.z)*.16],[x,1.215,Math.sign(p.z)*.23]);
  }
  const posts=[];for(const x of [-.24,.24])for(const y of [.33,.47,.61])posts.push(x,y,.038);const postGeometry=new THREE.BufferGeometry();postGeometry.setAttribute('position',new THREE.Float32BufferAttribute(posts,3));face.add(new THREE.Points(postGeometry,new THREE.PointsMaterial({color:'#d2d8df',size:.017,sizeAttenuation:true})));
 }
 // The end compartment cannot share the last side bay's cargo volume.
 net([side*END,.30,-W],[side*END,.30,W],[side*END,.80,W],[side*END,.80,-W]);
 net([side*END,.80,-W],[side*END,.80,W],[side*END,1.215,.23],[side*END,1.215,-.23]);
 net([side*END,.30,0],[side*SHIP_FRONT,.30,0],[side*ROOF,1.215,0],[side*END,1.215,0]);
 for(const lane of [-1,1]){beam([side*END,.30,lane*W],[side*END,.80,lane*W]);beam([side*END,.80,lane*W],[side*END,1.215,lane*.23]);}
 for(const z of [-W,0,W])beam([side*SHIP_FRONT,.80,z],[side*ROOF,1.215,z===0?0:Math.sign(z)*.23],.032);
 for(const lane of [-1,1]){
  box(SHIP_FRONT-END,.585,.025,alliance,side*(SHIP_FRONT+END)/2,.5075,lane*W);
  quad([[side*END,.80,lane*W],[side*SHIP_FRONT,.80,lane*W],[side*ROOF,1.215,lane*.23],[side*END,1.215,lane*.23]],wingMaterial);
  beam([side*END,.80,lane*W],[side*SHIP_FRONT,.80,lane*W]);
  beam([side*END,.80,lane*W],[side*END,1.215,lane*.23]);
 }
}
