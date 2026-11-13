import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {HAB_RAMP_TRIANGLES} from '../dist/hab-ramps.js';
import {terrainHeight} from '../dist/hab.js';
import {createCargoShipBridge} from '../dist/ship-model.js';
import {SHIP_AFT,SHIP_HALF_WIDTH,SHIP_ROOF_HEIGHT,SHIP_ROOF_HALF_WIDTH,SHIP_SHOULDER_HEIGHT} from '../dist/ship-layout.js';

test('HAB corner ramp triangles rise off carpet and match the continuous terrain surface',()=>{
 let area=0;
 for(const triangle of HAB_RAMP_TRIANGLES){
  assert.ok(triangle.some(v=>v[1]>.07),'no flat triangle can overlap the carpet');
  const [a,b,c]=triangle;area+=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))/2;
  for(const weights of [[1/3,1/3,1/3],[.1,.2,.7],[.7,.2,.1]]){
   const p=[0,1,2].map(axis=>triangle.reduce((sum,v,i)=>sum+weights[i]*v[axis],0));
   for(const side of [-1,1])assert.ok(Math.abs(terrainHeight(side*p[0],p[2])-p[1])<1e-10,'render and collision slopes agree');
  }
 }
 assert.ok(Math.abs(area-(.29*3.25+2*.91*.29+2*.29*.29))<1e-10);
});

test('clear center cover follows the adjacent cargo ships at the shoulders and narrow roof',()=>{
 const scene=new THREE.Scene(),material=new THREE.MeshBasicMaterial(),box=(w,h,d,m,x,y,z,parent=scene)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);mesh.position.set(x,y,z);parent.add(mesh);return mesh;};
 const group=createCargoShipBridge({scene,box,metal:material,mat:(color,options)=>new THREE.MeshBasicMaterial({color,...options})});
 const panels=group.children.filter(o=>o.name==='bridge-profile-panel');assert.equal(panels.length,5);
 let slopes=0;
 for(const panel of panels){
  const vertices=panel.geometry.attributes.position,normals=panel.geometry.attributes.normal;
  assert.ok(panel.material.transparent);assert.equal(panel.material.depthWrite,false);
  if(Math.abs(normals.getY(0))>.1&&Math.abs(normals.getZ(0))>.1)slopes++;
  for(let i=0;i<vertices.count;i++){
   const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
   assert.ok(Math.abs(Math.abs(x)-SHIP_AFT)<1e-6);
   if(Math.abs(y-SHIP_ROOF_HEIGHT)<1e-6)assert.ok(Math.abs(z)<=SHIP_ROOF_HALF_WIDTH+1e-6,'upper cover must not keep the full rectangular width');
   if(Math.abs(y-SHIP_SHOULDER_HEIGHT)<1e-6)assert.ok(Math.abs(Math.abs(z)-SHIP_HALF_WIDTH)<1e-6);
  }
 }
 assert.equal(slopes,2);
});
