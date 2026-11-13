import test from 'node:test';
import assert from 'node:assert/strict';
import {createLiveView} from '../dist/live-view.js';
import {createState,snapshot,PROFILES,collect,place,tick,portAnchor} from '../dist/engine.js';
import {createStableFollowCamera} from '../dist/camera-policy.js';
test('station pickup fields do not leak into subsequent hatch scoring render views',()=>{
 const s=createState('high-swerve'),live=createLiveView();s.assist={type:'station',kind:'hatch',stationZ:-2.85,stage:'transfer',stageTime:.6,time:1,navigationStage:'done',reverse:true};live.capture(s);live.sample(s,1);
 s.robot.held='hatch';s.assist=null;live.capture(s);live.sample(s,1);
 s.assist={portId:'red-rocket--1--1-L1',kind:'hatch',stage:'approach',stageTime:0,time:0};live.capture(s);let v=live.sample(s,.5);
 assert.equal(v.assist.type,undefined);assert.equal(v.assist.stationZ,undefined);assert.equal(v.assist.navigationStage,undefined);assert.equal(v.assist.reverse,undefined);
 s.assist.stage='transfer';s.assist.stageTime=.31;v=live.sample(s,1);assert.equal(v.assist.type,undefined);assert.equal(v.assist.portId,s.assist.portId);assert.equal(v.assist.stage,'transfer');assert.deepEqual(s.assist,{portId:'red-rocket--1--1-L1',kind:'hatch',stage:'transfer',stageTime:.31,time:0});
});
test('reused pose buffers discard expired pickup, flight and climb metadata without mutating authoritative state',()=>{
 const s=createState(),live=createLiveView();s.action={type:'collect',source:'floor',pieceIndex:3,kind:'cargo',stage:'transfer',time:.2,duration:.62};s.pieces[0].release={time:.2};live.capture(s);live.sample(s,1);
 s.action={type:'shoot',source:'ship-shot',kind:'cargo',stage:'raise',time:0,duration:.12,portId:s.ports[0].id};delete s.pieces[0].release;live.capture(s);const before=snapshot(s),v=live.sample(s,.5);assert.equal(v.action.pieceIndex,undefined);assert.equal(v.pieces[0].release,undefined);assert.deepEqual(snapshot(s),before);
});
test('stable follow is slightly closer on both halves and remains independent of robot orientation',()=>{
 for(const alliance of ['red','blue'])for(const x of [-4,4]){const s=createState('swerve',alliance),camera=createStableFollowCamera();Object.assign(s.robot,{x,z:1,y:0,heading:0});const p=camera.pose(s);const radius=Math.hypot(p.position.x-x,p.position.z-1);assert.ok(Math.abs(radius/Math.hypot(4.5,2.1)-.9)<1e-8);assert.ok(Math.abs(p.position.y-4.05)<1e-8);s.robot.heading=2;assert.deepEqual(camera.pose(s),p);}
});

test('loading-station pickup followed by rocket hatch placement uses the scoring transfer for every archetype',()=>{
 for(const p of PROFILES)for(const alliance of ['red','blue'])for(const level of [...new Set([1,p.maxLevel])]){
  const s=createState(p.id,alliance,undefined,'sandbox',{shotSeed:1}),live=createLiveView(),side=alliance==='red'?-1:1;s.pieces=[];Object.assign(s.robot,{x:side*7.14,z:-2.85,y:0,heading:side*Math.PI/2,held:null});s.selectedPiece='hatch';
  assert.match(collect(s),/Aligning/);for(let i=0;i<600&&!s.robot.held;i++){live.capture(s);tick(s);live.sample(s,.5);}assert.equal(s.robot.held,'hatch');
  const port=s.ports.find(q=>q.structure==='rocket'&&q.alliance===alliance&&q.level===level&&q.z<0&&Math.sign(q.nx)===side),a=portAnchor(port,'hatch');s.robot.level=level;Object.assign(s.robot,{x:a.x+a.nx*1.01,z:a.z+a.nz*1.01,heading:Math.atan2(-a.nx,-a.nz)});assert.match(place(s),/engaged/);let transferred=false;
  for(let i=0;i<600&&s.assist;i++){live.capture(s);tick(s);const view=live.sample(s,.5);if(view.assist){assert.equal(view.assist.type,undefined);assert.equal(view.assist.stationZ,undefined);assert.equal(view.assist.portId,port.id);if(view.assist.stage==='transfer')transferred=true;}}
  assert.ok(transferred,`${p.id} ${alliance} L${level}`);assert.equal(s.robot.held,null);assert.equal(port.hatch,true);assert.equal(s.scored.hatch,1);assert.equal(s.events.filter(e=>e.type==='mechanism-miss').length,0);
 }
});
