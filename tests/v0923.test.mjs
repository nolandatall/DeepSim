import test from 'node:test';import assert from 'node:assert/strict';
import {createState,PROFILES,place,tick,portAnchor,snapshot,validateReplay} from '../dist/engine.js';
import {mechanismProgress} from '../dist/intake-target.js';
import {stepAlignment} from '../dist/alignment.js';
function raised(level,alliance='red',lane=-1,z=level===2?1.05:1.1){const s=createState('high-swerve',alliance);s.pieces=[];const p=s.ports.filter(p=>p.structure==='ship'&&p.alliance===alliance&&p.nz===lane)[1];Object.assign(s.robot,{x:p.x,z:lane*z,y:0,heading:lane<0?0:Math.PI,held:'cargo',lift:.48+(level-1)*.71,level});return s;}
function outcomes(s,n=600){const list=[];let last=s.noticeId;for(let i=0;i<n;i++){tick(s);if(s.noticeId!==last){list.push(s.notice);last=s.noticeId;}}return list;}

test('raised L2/L3 cargo releases show no miss before successfully entering a ship bay',()=>{
 for(const level of [2,3])for(const alliance of ['red','blue'])for(const lane of [-1,1]){const s=raised(level,alliance,lane);assert.equal(place(s),'Cargo released.');assert.equal(s.pieces[0].pendingScore,true);assert.equal(s.events.some(e=>e.type==='miss'),false);const messages=outcomes(s);assert.equal(s.score[alliance],3,`${level}/${alliance}/${lane}`);assert.deepEqual(messages,['Cargo retained · +3']);assert.equal(s.events.filter(e=>e.type==='cargo-physical-miss').length,0);}
});
test('a released cargo miss waits for the carpet or a settled support and is announced once',()=>{
 const s=raised(2);Object.assign(s.robot,{x:-4,z:2,heading:0});assert.equal(place(s),'Cargo released.');assert.equal(s.notice,'');tick(s);assert.notEqual(s.notice,'Not scored');const messages=outcomes(s);assert.deepEqual(messages,['Not scored']);assert.equal(s.score.red,0);assert.equal(s.events.filter(e=>e.type==='cargo-physical-miss').length,1);
 const roof=raised(3,'red',-1,.9);place(roof);assert.deepEqual(outcomes(roof),['Not scored']);assert.equal(roof.score.red,0);
});
test('unresolved cargo feedback survives replay validation',()=>{const s=raised(2);place(s);const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:0,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.pieces[0].pendingScore,true);});

test('scoring alignment progress covers movement, elevator and transfer, then hides after completion',()=>{
 for(const profile of PROFILES)for(const alliance of ['red','blue']){const s=createState(profile.id,alliance,undefined,'sandbox',{shotSeed:1});s.pieces=[];const p=s.ports.find(p=>p.structure==='rocket'&&p.alliance===alliance&&p.level===profile.maxLevel),a=portAnchor(p);Object.assign(s.robot,{x:a.x+a.nx*1.01,z:a.z+a.nz*1.01,y:0,heading:Math.atan2(-a.nx,-a.nz)+.25,held:'hatch',level:p.level,lift:.48});assert.match(place(s),/engaged/);let previous=0,sawTransfer=false;
  for(let i=0;i<600&&s.assist;i++){tick(s);if(!s.assist)break;const v=mechanismProgress(s,profile);assert.equal(v.label,'Aligning…');assert.equal(v.aligning,true);assert.ok(v.progress>=previous-1e-6,`${profile.id} ${v.progress}/${previous}`);assert.ok(v.progress<=1);previous=v.progress;sawTransfer||=s.assist.stage==='transfer';}
  assert.equal(s.assist,null);assert.ok(sawTransfer);assert.ok(previous>.9);for(let i=0;i<120;i++)tick(s);assert.equal(mechanismProgress(s,profile).aligning,undefined);
 }
});
test('blocked alignment cannot complete its progress by waiting and cancellation hides the bar',()=>{
 const s=createState('high-swerve'),r=s.robot,assist={},goal={x:r.x+1,z:r.z,heading:r.heading};for(let i=0;i<120;i++)assert.equal(stepAlignment(r,PROFILES[4],assist,goal,1,1/60,()=>{}),false);assert.equal(assist.navigationProgress,0);
 s.assist={...assist,portId:s.ports.find(p=>p.structure==='rocket').id,kind:'hatch',stage:'approach',time:2,stageTime:0};assert.equal(mechanismProgress(s,PROFILES[4]).aligning,true);s.assist=null;assert.equal(mechanismProgress(s,PROFILES[4]).aligning,undefined);
});

test('target arrow rotates toward the bay in the current camera view',async()=>{
 const {targetBearing}=await import('../dist/target-bearing.js'),r={x:0,z:0},near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a}/${b}`);
 for(const heading of [0,Math.PI/2,Math.PI,-Math.PI/2,.7]){const sin=Math.sin(heading),cos=Math.cos(heading);near(targetBearing(r,{x:sin,z:cos},heading),0);near(targetBearing(r,{x:-cos,z:sin},heading),90);near(targetBearing(r,{x:cos,z:-sin},heading),-90);near(Math.abs(targetBearing(r,{x:-sin,z:-cos},heading)),180);}
 assert.equal(targetBearing(r,null,0),null);assert.equal(targetBearing(r,r,0),null);assert.equal(targetBearing(r,{x:1,z:0},undefined),null);
});
