import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createState as rawCreateState,tick,place,collect,newPiece,targetStatus,snapshot,validateReplay,PROFILES,robotBlocked,portAnchor} from '../dist/engine.js';
import {routeRocketCargo,oppositeRocketPort,nextShotRandom} from '../dist/rocket-routing.js';
import {bodyContacts,terrainHeight} from '../dist/hab.js';
import {hatchPickupPose} from '../dist/pickup-pose.js';
import {createRobotModel,poseRobot} from '../dist/robot-model.js';
import {DEPOTS} from '../dist/depots.js';
import {fieldOverviewMarkup} from '../dist/field-preview.js';
const advance=(s,input={},seconds=1)=>{for(let i=0;i<Math.ceil(seconds*60);i++)tick(s,input);};
function shot(seed=1){const s=createState('elevator','red',1,'sandbox',{shotSeed:seed});s.pieces=[];const p=s.ports.find(p=>p.structure==='rocket'&&p.alliance==='red'&&p.level===1&&p.nx<0);p.hatch=true;const a=portAnchor(p,'cargo');Object.assign(s.robot,{x:a.x,z:a.z+a.nz*.91,y:0,heading:Math.atan2(-a.nx,-a.nz),held:'cargo',lift:a.y});return {s,p,other:oppositeRocketPort(s.ports,p)};}
function createState(id='elevator',alliance='red',speed=1,mode='sandbox',options={}){return rawCreateState(id,alliance,speed,mode,{shotSeed:1,...options});}
test('rocket routing has exact 60/40 threshold and only pairs faces on the same rocket level',()=>{
  const {s,p,other}=shot();for(const sample of [0,.1,.599999])assert.equal(routeRocketCargo(s.ports,p,sample),p);for(const sample of [.6,.8,.999999])assert.equal(routeRocketCargo(s.ports,p,sample),other);
  other.cargo=true;assert.equal(routeRocketCargo(s.ports,p,.99),p);other.cargo=false;assert.equal(routeRocketCargo(s.ports,p,.99,[other.id]),p);
  assert.equal(other.level,p.level);assert.equal(Math.sign(other.z),Math.sign(p.z));assert.equal(other.alliance,p.alliance);
  let correct=0;for(let i=0;i<10000;i++)correct+=routeRocketCargo(s.ports,p,(i+.5)/10000)===p;assert.equal(correct,6000);
});
test('rocket correct, opposite retained, opposite rollout, and occupied opposite shots reconcile once',()=>{
  for(const [seed,hatch,occupied] of [[1,false,false],[11000,true,false],[11000,false,false],[11000,false,true]]){
    const {s,p,other}=shot(seed);assert.equal(nextShotRandom({shotSeed:seed})<.6,seed===1);other.hatch=hatch;other.cargo=occupied;
    assert.equal(targetStatus(s).ready,true);place(s);let replayed;
    for(let i=0;i<180;i++){tick(s);if(s.flights.length&&!replayed)replayed=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;}
    const route=s.events.find(e=>e.type==='cargo-route'),correct=seed===1||occupied;
    assert.equal(route.destinationPortId,correct?p.id:other.id);assert.equal(replayed.flights[0].portId,route.destinationPortId);
    assert.equal(s.score.red,correct||hatch?3:0);assert.equal(p.cargo,correct);assert.equal(other.cargo,occupied||!correct&&hatch);
    if(!correct&&!hatch){assert.equal(s.pieces.length,1);assert.equal(s.events.at(-1).type,'cargo-rollout');assert.ok((s.pieces[0].x-other.x)*other.nx+(s.pieces[0].z-other.z)*other.nz>0);}
    assert.equal(s.assist,null);assert.equal(s.flights.length,0);
  }
});
test('full cargo-ship bays and attached hatches reject repeats without dropping or locking the robot',()=>{
  for(const mode of ['match','sandbox'])for(const structure of ['ship','rocket'])for(const kind of (structure==='rocket'?['hatch']:['hatch','cargo'])){
    const s=createState('swerve','red',1,mode);s.pieces=[];s.elapsed=20;s.phase=mode==='match'?'teleop':'sandbox';const p=s.ports.find(p=>p.alliance==='red'&&p.structure===structure&&p.level===1);p.hatch=true;p.cargo=true;if(structure==='rocket')oppositeRocketPort(s.ports,p).cargo=true;const a=portAnchor(p,kind);Object.assign(s.robot,{x:a.x+a.nx*.91,z:a.z+a.nz*.91,y:0,heading:Math.atan2(-a.nx,-a.nz),held:kind});const score=s.score.red;
    assert.equal(targetStatus(s).reason,'occupied');assert.match(place(s),/full/);advance(s);assert.equal(s.assist,null);assert.equal(s.robot.held,kind);assert.equal(s.pieces.length,0);assert.equal(s.score.red,score);
    const x=s.robot.x;advance(s,{forward:1,referenceHeading:-Math.PI/2},.1);assert.notEqual(s.robot.x,x);
  }
});
test('an in-flight cargo reserves its destination against a second shot',()=>{
  const {s,p,other}=shot();other.cargo=true;place(s);while(!s.flights.length)tick(s);s.robot.held='cargo';assert.equal(targetStatus(s).willReject,true);place(s);advance(s,{},2);assert.equal(s.robot.held,null);assert.equal(s.score.red,3);assert.ok(s.events.some(e=>e.type==='cargo-rejected-full'));
});
test('each alliance has two correctly sized depots seeded with six non-overlapping cargo',()=>{
  const s=createState();assert.equal(DEPOTS.length,4);assert.equal(s.pieces.filter(p=>p.kind==='cargo').length,24);
  for(const d of DEPOTS){const cargo=s.pieces.filter(p=>p.depotId===d.id);assert.equal(cargo.length,6);assert.ok(cargo.every(p=>Math.abs(p.x-d.x)+.1651<d.length/2+.001&&Math.abs(p.z-d.z)+Math.sqrt(.1651**2-(.1651-.028575)**2)<d.width/2+.001));for(let i=0;i<6;i++)for(let j=0;j<i;j++)assert.ok(Math.hypot(cargo[i].x-cargo[j].x,cargo[i].y-cargo[j].y,(cargo[i].z-cargo[j].z)/(cargo[i].depotSquash||1))>=.3302);}
});
test('the field overview draws six cargo in each of the four depots',()=>{
  const groups=[...fieldOverviewMarkup().matchAll(/<g data-field-depot="([^"]+)">(.*?)<\/g>/gs)];
  assert.deepEqual(groups.map(([,id])=>id),DEPOTS.map(depot=>depot.id));
  for(const [,id,markup] of groups)assert.equal([...markup.matchAll(/<circle\b/g)].length,6,id);
});
test('swerve accepts only the current camera reference, including old robot/field options',()=>{
  for(const old of ['robot','field','camera']){const s=createState('swerve','red',1,'sandbox',{driveFrame:old});s.pieces=[];s.driveFrame=old;Object.assign(s.robot,{x:4.2,z:0,y:0,heading:2.1});advance(s,{forward:1,referenceHeading:.6,turn:1},.2);assert.ok(Math.abs(Math.atan2(s.robot.vx,s.robot.vz)-.6)<1e-8);const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.driveFrame,'camera');}
});
test('L2 and L3 descents keep the complete underside above HAB terrain and remain driveable',()=>{
  for(const alliance of ['red','blue'])for(const level of [2,3])for(const id of ['elevator','swerve']){
    const s=createState(id,alliance),side=alliance==='red'?-1:1;s.pieces=[];Object.assign(s.robot,{x:side*7.51,z:level===3?0:1.12,y:level===3?.56:.23,heading:-side*Math.PI/2});let tipped=false,fell=false;
    for(let i=0;i<240;i++){tick(s,{forward:1,referenceHeading:-side*Math.PI/2});tipped||=Math.abs(s.robot.pitch)>.1;fell||=s.robot.vy<-.1;for(const q of bodyContacts(s.robot))assert.ok(q.y>=terrainHeight(q.x,q.z)-1e-8,`${id}/${alliance}/L${level}`);}
    assert.ok(tipped);assert.ok(fell);assert.ok(Math.abs(s.robot.x)<5.35);assert.equal(s.robot.y,0);
  }
});
test('an already overlapping chassis can back away from a ship instead of becoming permanently stuck',()=>{
  for(const id of ['elevator','swerve']){const s=createState(id);s.pieces=[];Object.assign(s.robot,{x:-3.15,z:0,y:0,heading:-Math.PI/2});assert.ok(robotBlocked(s.robot.x,s.robot.z,s.robot.heading));advance(s,{forward:1,referenceHeading:-Math.PI/2},.5);assert.ok(s.robot.x<-3.5);assert.equal(robotBlocked(s.robot.x,s.robot.z,s.robot.heading),false);}
});
test('ground hatch pickup stays above the carpet at every heading and joins the grip without a snap',()=>{
  for(const heading of [0,Math.PI/2,Math.PI,-Math.PI/2]){
    const start=new THREE.Vector3(4,.009,2.6),end=new THREE.Vector3(4,.35,2.47),q=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,heading,0));
    for(let i=0;i<=100;i++){const pose=hatchPickupPose(start,end,q,i/100);for(let j=0;j<48;j++){const a=j*Math.PI/24,p=new THREE.Vector3(Math.cos(a)*.2413,Math.sin(a)*.2413,0).applyQuaternion(pose.quaternion).add(pose.position);assert.ok(p.y>.002);}}
    const pose=hatchPickupPose(start,end,q,1);assert.ok(pose.position.distanceTo(end)<1e-9);assert.ok(pose.quaternion.angleTo(q)<1e-7);
    const s=createState('ground-swerve');Object.assign(s.robot,{x:4,z:2,y:0,heading});s.pieces=[newPiece('hatch',4+Math.sin(heading)*.65,2+Math.cos(heading)*.65)];collect(s);let clean;for(let i=0;i<180;i++){tick(s);if(s.action?.stage==='transfer')clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;}assert.equal(s.robot.held,'hatch');assert.ok(s.robot.lift>.32);assert.equal(clean.action.kind,'hatch');
  }
});
test('telescoping rails remain overlapped and support the carriage throughout the entire lift range',()=>{
  const material=new THREE.MeshBasicMaterial();const kit={mat:()=>material,metal:material,dark:material,red:material,blue:material,ink:{outlineTree(){}},hatch:()=>new THREE.Group(),cargo:()=>new THREE.Group(),box:(w,h,d,m,x,y,z,parent)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);parent.add(b);return b;},cylinder:(a,b,h,m,x,y,z,parent)=>{const c=new THREE.Mesh(new THREE.CylinderGeometry(a,b,h),m);c.position.set(x,y,z);parent.add(c);return c;}};
  for(const p of PROFILES.filter(p=>!['fourbar','scoop'].includes(p.model))){const m=createRobotModel(p,'red',kit);for(let lift=.12;lift<=Math.max(1.04,.48+(p.maxLevel-1)*.71)+.01;lift+=.05){poseRobot(m,{x:0,y:0,z:0,heading:0,lift,held:null},p);const outerTop=m.railBase+m.railHeight,midBase=m.railBase+m.movingMast.position.y,innerBase=midBase+m.innerMast.position.y,innerTop=innerBase+m.railHeight-.12;assert.ok(midBase<outerTop-.05);assert.ok(innerBase<midBase+m.railHeight-.11);assert.ok(innerTop>=lift+.13);assert.ok(innerBase<lift+.08);assert.equal(m.carriage.position.z,0);assert.equal(m.carriage.parent,m.innerMast);m.group.updateMatrixWorld(true);assert.ok(Math.abs(m.carriage.getWorldPosition(new THREE.Vector3()).y-lift)<1e-8);}}
});

test('staged depot cargo waits for contact, then becomes pushable and collectible',()=>{
  const s=createState();advance(s,{},3);assert.equal(s.pieces.filter(p=>p.staged).length,24);
  const g=s.pieces.find(p=>p.depotId===DEPOTS[0].id);Object.assign(s.robot,{x:g.x+.7,z:g.z,y:0,heading:-Math.PI/2});tick(s);assert.ok(s.pieces.filter(p=>p.depotId===g.depotId).every(p=>!p.staged));s.selectedPiece='cargo';collect(s);advance(s,{},3);assert.equal(s.robot.held,'cargo');assert.equal(s.pieces.filter(p=>p.depotId===g.depotId&&p.active).length,5);
  const fresh=createState(),ball=fresh.pieces[0],hit=newPiece('cargo',ball.x+.34,ball.z,ball.y);hit.vx=-1;fresh.pieces.push(hit);tick(fresh);assert.equal(ball.staged,false);
});
