import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createState,portAnchor} from '../dist/engine.js';
import {createStableFollowCamera,createScoringCamera,rocketScoringFaceVisible} from '../dist/camera-policy.js';
import {createRocket} from '../dist/rocket-model.js';
const radius=Math.hypot(4.05,1.89),close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
function fixture(x,z,face,level,kind){const s=createState('high-swerve',x<0?'red':'blue'),inboard=-Math.sign(z);s.selectedPiece=kind;Object.assign(s.robot,{x:x+face*(kind==='cargo'?.85:1.168),z:z+inboard*(kind==='cargo'?.9:.876),heading:Math.atan2(-face*.8,-inboard*.6),y:0,level,lift:.48+(level-1)*.71,held:kind});return s;}
function basePose(s,mode){if(mode==='stable')return createStableFollowCamera().pose(s);const r=s.robot;return {position:{x:r.x-Math.sin(r.heading)*3.6,y:2.7,z:r.z-Math.cos(r.heading)*3.6},target:{x:r.x+Math.sin(r.heading)*.8,y:.45,z:r.z+Math.cos(r.heading)*.8}};}
function settle(c,s,b){let pose;for(let i=0;i<150;i++)pose=c.adjust(s,b);return pose;}
function triangles(x,z){const scene=new THREE.Scene(),m=new THREE.MeshBasicMaterial(),box=(w,h,d,mat,x=0,y=0,z=0,parent=scene)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;};const r=createRocket(Math.sign(x),z,{scene,box,mat:()=>m,metal:m,dark:m,red:m,blue:m});r.group.updateMatrixWorld(true);const list=[];
 r.group.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position,index=o.geometry.index;for(let i=0;i<(index?.count||a.count);i+=3){const points=[0,1,2].map(k=>new THREE.Vector3().fromBufferAttribute(a,index?index.getX(i+k):i+k).applyMatrix4(o.matrixWorld));list.push(points);}});return list;
}
function unobstructed(from,to,mesh){const start=new THREE.Vector3(from.x,from.y,from.z),end=new THREE.Vector3(to.x,to.y,to.z),distance=start.distanceTo(end),ray=new THREE.Ray(start,end.clone().sub(start).normalize()),hit=new THREE.Vector3();for(const tri of mesh){if(ray.intersectTriangle(...tri,false,hit))assert.ok(start.distanceTo(hit)>distance-.03,`rocket intersects view ${(distance-start.distanceTo(hit)).toFixed(3)} m before subject`);}}

function request(s,face,level,kind){const port=s.ports.find(p=>p.structure==='rocket'&&Math.sign(p.x)===Math.sign(s.robot.x)&&Math.sign(p.z)===Math.sign(s.robot.z)&&Math.sign(p.nx)===face&&p.level===level);s.assist={portId:port.id,kind,stage:'approach',stageTime:0,time:0};return port;}
const yawOf=(pose,r)=>Math.atan2(pose.position.x-r.x,pose.position.z-r.z),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
test('both driver cameras use a bounded requested scoring view at every rocket face and level',()=>{
 for(const x of [-2.44,2.44])for(const z of [-3.55,3.55]){const mesh=triangles(x,z);for(const face of [-1,1])for(const level of [1,2,3])for(const kind of ['hatch','cargo'])for(const mode of ['stable','follow']){
  const s=fixture(x,z,face,level,kind),base=basePose(s,mode),camera=createScoringCamera();request(s,face,level,kind);const pose=settle(camera,s,base);assert.equal(pose.turning,false);assert.equal(pose.scoringTarget.phase,'held');assert.ok(Math.abs(wrap(yawOf(pose,s.robot)-yawOf(base,s.robot)))<=Math.PI/6+1e-8);
  close(Math.hypot(pose.position.x-s.robot.x,pose.position.z-s.robot.z),mode==='stable'?radius:3.6);assert.equal(pose.position.y,base.position.y);
  if(rocketScoringFaceVisible(pose.rocketView,pose.position,s.robot,{x,z})){try{unobstructed(pose.position,{...s.robot,y:.3},mesh);unobstructed(pose.position,pose.rocketView.anchor,mesh);}catch(error){throw new Error(JSON.stringify({x,z,face,level,kind,mode,pose}),{cause:error});}}
 }}
});
test('rocket proximity alone leaves the driving view unchanged',()=>{
 const s=fixture(-2.44,-3.55,-1,3,'hatch'),c=createScoringCamera(),b=basePose(s,'stable'),pose=settle(c,s,b);assert.deepEqual(pose.position,b.position);assert.deepEqual(pose.target,b.target);assert.equal(pose.scoringTarget,null);
});
test('the selected scoring face stays locked through robot turns, piece selection and release',()=>{
 const s=fixture(2.44,3.55,1,2,'cargo'),c=createScoringCamera(),b=basePose(s,'stable');request(s,1,2,'cargo');const pose=settle(c,s,b);s.assist=null;s.robot.held=null;s.selectedPiece='hatch';s.robot.level=1;
 for(const heading of [0,1,-1,Math.PI]){s.robot.heading=heading;assert.deepEqual(c.adjust(s,b),pose);}
});
test('ship and rocket driving views are preserved without a scoring request',()=>{
 for(const x of [-1.4,1.4])for(const z of [-1.62,1.62]){const s=createState();Object.assign(s.robot,{x,z,y:0});const b=basePose(s,'stable'),pose=createScoringCamera().adjust(s,b);assert.deepEqual(pose.position,b.position);assert.deepEqual(pose.target,b.target);assert.equal(pose.rocketView,null);}
});
test('only a scoring rocket seen from outside its face bypasses the occlusion fallback',()=>{
 const s=fixture(-2.44,-3.55,1,1,'hatch'),c=createScoringCamera();const p=request(s,1,1,'hatch'),pose=settle(c,s,basePose(s,'stable')),view=pose.rocketView;assert.ok(view.anchor.nx>0);assert.equal(portAnchor(p).nx,.8);
 assert.equal(rocketScoringFaceVisible(view,pose.position,s.robot,{x:2.44,z:-3.55}),false);assert.equal(rocketScoringFaceVisible(view,{x:-2.44,y:3,z:-4},s.robot,{x:-2.44,z:-3.55}),false);
});
