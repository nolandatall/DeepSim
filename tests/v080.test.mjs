import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createState,tick,place,collect,changeLevel,PROFILES,ALIGN_RANGE,targetStatus,newPiece,portAnchor,validateReplay,snapshot} from '../dist/engine.js';
import {routeRocketCargo,oppositeRocketPort} from '../dist/rocket-routing.js';
import {intakeTarget,mechanismProgress,STATION_ALIGN_RANGE} from '../dist/intake-target.js';
import {replayPhaseMarkers} from '../dist/replay-timeline.js';
import {DRIVER_CAMERAS,effectiveCamera,firstPersonPose,rocketOccludes} from '../dist/camera-policy.js';
import {DEPOTS,depotRails} from '../dist/depots.js';
import {batchStaticGeometry} from '../dist/static-batch.js';
const advance=(s,n=180)=>{for(let i=0;i<n;i++)tick(s);};
function frontShot(kind,seed=1){const s=createState('elevator','red',1,'sandbox',{shotSeed:seed});s.pieces=[];const p=kind==='cargo'?s.ports.find(p=>p.structure==='rocket'&&p.alliance==='red'&&p.level===1):s.ports.find(p=>p.id==='red-ship-front--0.37');p.hatch=kind==='cargo';if(kind==='cargo')oppositeRocketPort(s.ports,p).hatch=true;const a=portAnchor(p,kind);Object.assign(s.robot,{x:a.x+a.nx*.91,z:a.z+a.nz*.91,y:0,heading:Math.atan2(-a.nx,-a.nz),held:kind,lift:a.y});return {s,p};}
test('profile accuracies stay above 75%, mostly exceed 80%, and both hatch/cargo can miss after alignment',()=>{
 assert.ok(PROFILES.every(p=>p.accuracy>=.75&&p.accuracy<1));assert.ok(PROFILES.filter(p=>p.accuracy>=.80).length>=5);
 for(const kind of ['hatch','cargo'])for(const [seed,success] of [[1,true],[16000,false]]){const {s,p}=frontShot(kind,seed);assert.equal(targetStatus(s).ready,true);place(s);advance(s);assert.equal(p[kind],success);assert.equal(s.scored[kind],success?1:0);assert.equal(s.robot.held,null);if(!success){assert.equal(s.notice,'Not scored');assert.ok(s.pieces.some(p=>p.active&&p.kind===kind));assert.equal(s.events.at(-1).type,'mechanism-miss');}}
});
test('a shot outcome is recorded once and retained by replay validation',()=>{const {s}=frontShot('cargo',16000);place(s);while(!s.flights.length)tick(s);assert.equal(s.flights[0].accurate,false);const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.flights[0].accurate,false);advance(s);assert.equal(s.score.red,0);});
test('alignment requires the closer 1.05m approach and releases outside that range',()=>{assert.equal(ALIGN_RANGE,1.05);const {s,p}=frontShot('hatch');s.robot.x=p.x-1.06;assert.equal(targetStatus(s).ready,false);place(s);assert.equal(s.assist,null);assert.equal(s.robot.held,null);const {s:near,p:port}=frontShot('hatch');near.robot.x=port.x-1.04;assert.equal(targetStatus(near).ready,true);});
test('a full intended rocket compartment routes to its empty partner, retains or rolls out, and both full still reject',()=>{
 for(const hatch of [false,true]){const s=createState('elevator','red',1,'sandbox',{shotSeed:1});s.pieces=[];const p=s.ports.find(p=>p.structure==='rocket'&&p.alliance==='red'&&p.level===2&&p.nx<0),other=oppositeRocketPort(s.ports,p);p.hatch=p.cargo=true;other.hatch=hatch;
 assert.equal(routeRocketCargo(s.ports,p,0),other);const a=portAnchor(p,'cargo');Object.assign(s.robot,{x:a.x,z:a.z+a.nz*.91,y:0,heading:Math.atan2(-a.nx,-a.nz),level:2,lift:a.y,held:'cargo'});assert.equal(targetStatus(s).ready,true);place(s);advance(s);assert.equal(s.events.find(e=>e.type==='cargo-route').destinationPortId,other.id);assert.equal(other.cargo,hatch);assert.equal(s.score.red,hatch?3:0);assert.equal(p.cargo,true);
 other.cargo=true;s.robot.held='cargo';assert.equal(targetStatus(s).willReject,true);}
});
test('nearby floor cargo wins over station alignment and the highlight target matches the acquired piece',()=>{
 const s=createState();Object.assign(s.robot,{x:-7.14,z:-2.85,y:0,heading:-Math.PI/2});s.selectedPiece='cargo';s.pieces=[newPiece('cargo',-7.7,-2.8),newPiece('cargo',-7.5,-2.8)];const target=intakeTarget(s,PROFILES[0]);assert.equal(target.type,'floor');assert.equal(target.pieceIndex,1);collect(s);assert.equal(s.assist,null);assert.equal(s.action.pieceIndex,1);advance(s);assert.equal(s.robot.held,'cargo');assert.equal(s.pieces[1].active,false);assert.equal(s.pieces[0].active,true);
 const station=createState();station.pieces=[];station.robot.x=-7.14;station.robot.z=-2.85;assert.equal(intakeTarget(station,PROFILES[0]).type,'station');station.robot.x=-7.14+STATION_ALIGN_RANGE+.01;assert.equal(intakeTarget(station,PROFILES[0]),null);
});
test('mechanism status is hidden at rest, shows elevator motion, and gives intake progress priority',()=>{
 const s=createState();s.pieces=[];const p=PROFILES[0];assert.equal(mechanismProgress(s,p).visible,false);changeLevel(s,3);tick(s);assert.equal(mechanismProgress(s,p).label,'Elevator raising…');advance(s,240);assert.equal(mechanismProgress(s,p).visible,false);
 Object.assign(s.robot,{x:-7.14,z:2.85,y:0});s.selectedPiece='cargo';collect(s);let previous=-1;for(let i=0;i<250&&s.assist;i++){tick(s);if(s.assist){const status=mechanismProgress(s,p);assert.equal(status.label,'Intaking…');assert.ok(status.progress>=previous-1e-8);previous=status.progress;}}assert.equal(s.robot.held,'cargo');
});
test('depots have six cargo in exactly two columns of three on the carpet',()=>{
 const s=createState();for(const d of DEPOTS){const pieces=s.pieces.filter(p=>p.depotId===d.id);assert.equal(new Set(pieces.map(p=>p.z)).size,2);assert.equal(new Set(pieces.map(p=>p.x)).size,3);assert.ok(pieces.every(p=>p.y===.1651));for(const z of new Set(pieces.map(p=>p.z)))assert.equal(pieces.filter(p=>p.z===z).length,3);}
});
test('replay timeline labels match actual phase-frame indices, including partial and sandbox recordings',()=>{
 const states=[['sandstorm',0],['sandstorm',14],['field-reset',15],['teleop',18],['teleop',122],['endgame',123],['finished',153]];
 const data={frames:states.map(([phase,time])=>({time,state:{mode:phase==='finished'?'finished':'match',phase}}))},marks=replayPhaseMarkers(data);assert.deepEqual(marks.map(m=>[m.label,m.time,m.index]),[['Sandstorm',0,0],['Teleop',18,3],['Endgame',123,5]]);assert.ok(Math.abs(marks[1].position-18/153*100)<1e-9);assert.deepEqual(replayPhaseMarkers({frames:[{time:0,state:{mode:'sandbox'}},{time:1,state:{mode:'sandbox'}}]}),[]);
});
test('the robot camera follows stable follow in the cycle and tracks the elevator',()=>{
 assert.deepEqual(DRIVER_CAMERAS,['follow','stable','robot']);const s=createState();for(const selected of ['fixed','overview'])assert.equal(effectiveCamera(s,'game',selected),'follow');assert.equal(effectiveCamera(s,'game','robot'),'robot');s.mode='match';s.phase='sandstorm';assert.equal(effectiveCamera(s,'game','stable'),'robot');const low=firstPersonPose(s.robot);s.robot.lift+=1;const high=firstPersonPose(s.robot);assert.ok(Math.abs(high.position.y-low.position.y-1)<1e-12);assert.ok(Math.abs(high.target.y-low.target.y-1)<1e-12);s.phase='teleop';assert.equal(effectiveCamera(s,'game','stable'),'stable');assert.equal(effectiveCamera(s,'game','robot'),'robot');assert.equal(effectiveCamera(s,'setup','robot'),'overview');
});
test('rocket occlusion catches a blocked camera-to-robot line and leaves unrelated rockets opaque',()=>{
 const c={x:0,y:3,z:0},r={x:0,y:.5,z:6};assert.equal(rocketOccludes(c,r,{x:0,z:3}),true);assert.equal(rocketOccludes(c,r,{x:2,z:3}),false);assert.equal(rocketOccludes({x:0,y:8,z:0},{x:0,y:8,z:6},{x:0,z:3}),false);
});
test('static batching reduces draws while preserving world transforms and excluded moving parts',()=>{
 const root=new THREE.Group();root.position.set(3,0,2);const material=new THREE.MeshBasicMaterial(),moving=new THREE.Group();root.add(moving);const movable=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),material);moving.add(movable);
 for(let i=0;i<20;i++){const mesh=new THREE.Mesh(new THREE.BoxGeometry(.2,.4,.6),material);mesh.position.set(i*.5,.2,0);root.add(mesh);}root.updateMatrixWorld(true);const before=new THREE.Box3();for(const m of root.children.filter(c=>c!==moving))before.union(new THREE.Box3().setFromObject(m));const stats=batchStaticGeometry(root,[moving]);assert.deepEqual(stats,{removed:20,added:1});assert.equal(moving.children[0],movable);root.updateMatrixWorld(true);const merged=root.children.find(c=>c!==moving);const after=new THREE.Box3().setFromObject(merged);assert.ok(before.min.distanceTo(after.min)<1e-6);assert.ok(before.max.distanceTo(after.max)<1e-6);
});
