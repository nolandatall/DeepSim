import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createState,newPiece,tick} from '../dist/engine.js';
import {createStableFollowCamera} from '../dist/camera-policy.js';
import {ROCKET_WING as W,wingBend,rocketWingContact} from '../dist/rocket-wings.js';
import {createRocket} from '../dist/rocket-model.js';
const R=.1651,radius=Math.hypot(4.05,1.89),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const settleCamera=(c,s)=>{let p;for(let i=0;i<90;i++)p=c.pose(s);return p;};
test('stable follow preserves the good cargo-ship side and reveals the opposite scoring face on both alliances',()=>{
 for(const alliance of ['red','blue']){const side=alliance==='red'?-1:1,s=createState('swerve',alliance);Object.assign(s.robot,{x:side*1.4,z:1.62,y:0,heading:0});const camera=createStableFollowCamera(),good=camera.pose(s);near(good.position.x,s.robot.x-side*4.05);near(good.position.z,s.robot.z+1.89);
  s.robot.z=-1.62;const first=camera.pose(s);assert.ok(first.turning);const p=settleCamera(camera,s);assert.ok(p.position.z<-.708,'camera must see the exterior of the far scoring face');near(p.position.z,s.robot.z-1.89);near(Math.hypot(p.position.x-s.robot.x,p.position.z-s.robot.z),radius);assert.equal(p.facing,alliance);s.robot.heading=2;assert.deepEqual(camera.pose(s),p);
  s.robot.z=1.62;const back=settleCamera(camera,s);near(back.position.x,good.position.x);near(back.position.z,good.position.z);
 }
});
test('cargo-ship camera correction eases around at constant distance and does not chatter at its approach boundary',()=>{
 const s=createState(),c=createStableFollowCamera();Object.assign(s.robot,{x:-4.5,z:-1.62,y:0});c.pose(s);s.robot.x=-3.7;let p=c.pose(s);for(let i=0;i<90;i++){const q=c.pose(s);near(Math.hypot(q.position.x-s.robot.x,q.position.z-s.robot.z),radius);assert.ok(Math.hypot(q.position.x-p.position.x,q.position.z-p.position.z)<1);p=q;}
 for(const x of [-3.85,-4.1,-3.79,-4.2]){s.robot.x=x;const q=c.pose(s);assert.equal(q.turning,false);assert.ok(q.position.z<s.robot.z);}
 s.robot.x=-4.3;assert.ok(c.pose(s).turning);const out=settleCamera(c,s);near(out.position.z,s.robot.z+1.89);
});
function fixture(rx,rz,sign,u=.78,y=R,speed=4){const s=createState();Object.assign(s.robot,{x:6,z:0,y:0});const inboard=-Math.sign(rz),front=-W.back+wingBend(u)+W.frontLayer,g=newPiece('cargo',rx+sign*u,rz+inboard*(front+.45),y);g.vx=-sign*.573*speed;g.vz=-inboard*.819*speed;s.pieces=[g];return {s,g,inboard,front};}
function wingTriangles(rx,rz){const scene=new THREE.Scene(),material=new THREE.MeshBasicMaterial(),box=(w,h,d,m,x=0,y=0,z=0,parent=scene)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);parent.add(o);return o;};const r=createRocket(Math.sign(rx),rz,{scene,box,mat:()=>material,metal:material,dark:material,red:material,blue:material});r.group.updateMatrixWorld(true);const triangles=[];
 r.group.traverse(o=>{if(o.name!=='rocket-wing')return;const a=o.geometry.attributes.position,index=o.geometry.index,count=index?index.count:a.count;for(let i=0;i<count;i+=3){const p=[0,1,2].map(k=>new THREE.Vector3().fromBufferAttribute(a,index?index.getX(i+k):i+k).applyMatrix4(o.matrixWorld));triangles.push(new THREE.Triangle(...p));}});return triangles;}
function clearOfRenderedWing(g,triangles){const point=new THREE.Vector3(g.x,g.y,g.z),q=new THREE.Vector3();let distance=Infinity;for(const t of triangles)distance=Math.min(distance,t.closestPointToPoint(point,q).distanceTo(point));assert.ok(distance>=R-.001,`rendered wing penetration ${R-distance}`);}
test('rolling and fast cargo rebound from both wings of all four rockets without penetrating the rendered surface',()=>{
 for(const rx of [-2.44,2.44])for(const rz of [-3.55,3.55]){const triangles=wingTriangles(rx,rz);for(const sign of [-1,1])for(const speed of [2,12]){const {s,g}=fixture(rx,rz,sign,.78,R,speed);for(let i=0;i<90;i++){tick(s);const overlap=rocketWingContact(g,rx,rz,R);assert.ok(!overlap||overlap.depth<.001);assert.ok(Math.abs(g.z)<=4.115-R-.009+1e-6);}clearOfRenderedWing(g,triangles);}}
});
test('cargo already behind a wing recovers toward the field instead of becoming wedged against the guardrail',()=>{
 for(const rx of [-2.44,2.44])for(const rz of [-3.55,3.55])for(const sign of [-1,1])for(const u of [.3,.55,.78,.95]){const {s,g,inboard,front}=fixture(rx,rz,sign,u);Object.assign(g,{z:rz+inboard*(front-.12),vx:0,vz:0});const before=g.z;tick(s);assert.ok(inboard*(g.z-before)>0);for(let i=0;i<120;i++)tick(s);clearOfRenderedWing(g,wingTriangles(rx,rz));assert.ok(!rocketWingContact(g,rx,rz,R));}
});
test('wing contacts are finite and leave cargo above or beside the wings unobstructed',()=>{
 const {g}=fixture(2.44,3.55,1);g.y=2.3;assert.equal(rocketWingContact(g,2.44,3.55,R),null);g.y=R;g.x=2.44+1.6;assert.equal(rocketWingContact(g,2.44,3.55,R),null);g.x=2.44+.78;g.z=2.7;assert.equal(rocketWingContact(g,2.44,3.55,R),null);
});
test('airborne cargo settles clear of wings and repeated robot pressure cannot push it through a wing',()=>{
 for(const rz of [-3.55,3.55]){const {s,g,inboard,front}=fixture(-2.44,rz,1,.6,2.25,0);g.z=rz+inboard*(front-.07);g.vy=-3;for(let i=0;i<240;i++)tick(s);clearOfRenderedWing(g,wingTriangles(-2.44,rz));assert.ok(!rocketWingContact(g,-2.44,rz,R));
  Object.assign(s.robot,{x:g.x,z:g.z+inboard*.55,heading:Math.atan2(0,-inboard),y:0});for(let i=0;i<90;i++){tick(s);const c=rocketWingContact(g,-2.44,rz,R);assert.ok(!c||c.depth<.001);}clearOfRenderedWing(g,wingTriangles(-2.44,rz));}
});

test('cargo directly behind a rocket clears the body/guardrail pocket as well as the wings',()=>{
 for(const rx of [-2.44,2.44])for(const rz of [-3.55,3.55]){const s=createState();Object.assign(s.robot,{x:6,z:0,y:0});const g=newPiece('cargo',rx,Math.sign(rz)*(4.115-R-.009));s.pieces=[g];for(let i=0;i<120;i++)tick(s);assert.ok(Math.hypot(g.x-rx,g.z-rz)>=.51+R-.001);assert.ok(Math.abs(g.z)<=4.115-R-.009+1e-6);assert.ok(!rocketWingContact(g,rx,rz,R));clearOfRenderedWing(g,wingTriangles(rx,rz));}
});
