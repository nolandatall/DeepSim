import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createState,tick,place,portAnchor,snapshot,validateReplay} from '../dist/engine.js';
function aim(s,p,kind){s.sandstormAwarded=true;const a=portAnchor(p,kind);Object.assign(s.robot,{x:a.x+a.nx*.91,z:a.z+a.nz*.91,y:0,heading:Math.atan2(-a.nx,-a.nz),held:kind,lift:a.y,level:1});}
function advance(s,n=180){for(let i=0;i<n;i++)tick(s);}
test('NULL hatches and unsecured preset cargo start at zero on both alliances',()=>{
 const s=createState('elevator','red',1,'match');assert.deepEqual(s.score,{red:0,blue:0});assert.equal(s.breakdown.preset,0);
 assert.ok(s.ports.filter(p=>p.structure==='ship'&&p.hatch).every(p=>p.nullHatch));s.elapsed=14.99;tick(s);assert.deepEqual(s.score,{red:0,blue:0});assert.ok(s.events.filter(e=>e.type==='cargo-spill').every(e=>e.points===0));
});
test('securing preset cargo in Sandstorm adds five once and survives the transition and replay',()=>{
 for(const alliance of ['red','blue']){const s=createState('elevator',alliance,1,'match',{shotSeed:1});s.pieces=[];const p=s.ports.find(p=>p.alliance===alliance&&p.id.includes('ship-front'));aim(s,p,'hatch');place(s);advance(s);
 assert.equal(s.score[alliance],5);assert.equal(s.breakdown.pieces,2);assert.equal(s.breakdown.preset,3);assert.ok(p.cargoScored);s.robot.held='hatch';place(s);assert.equal(s.score[alliance],5);
 s.elapsed=14.99;tick(s);assert.equal(s.score[alliance],5);assert.ok(p.cargo);const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;assert.ok(clean.ports.find(q=>q.id===p.id).cargoScored);assert.equal(clean.score[alliance],5);}
});
test('cargo placed behind a NULL hatch earns only three and does not score the NULL hatch',()=>{
 const s=createState('elevator','red',1,'match',{shotSeed:1});s.pieces=[];const p=s.ports.find(p=>p.alliance==='red'&&p.structure==='ship'&&p.nullHatch);aim(s,p,'cargo');place(s);advance(s);assert.equal(s.score.red,3);assert.ok(p.nullHatch);assert.equal(s.scored.hatch,0);assert.equal(s.scored.cargo,1);
});
test('L2 Sandstorm exit awards six only after the full bumper clears, and only once',()=>{
 for(const alliance of ['red','blue']){
  const s=createState('elevator',alliance,1,'match',{startingLevel:2}),side=alliance==='red'?-1:1;s.pieces=[];
  Object.assign(s.robot,{x:side*5.4,z:1.12,y:0,heading:-side*Math.PI/2});tick(s);assert.equal(s.score[alliance],0);
  Object.assign(s.robot,{x:side*5.28});tick(s);assert.equal(s.score[alliance],6);assert.equal(s.breakdown.sandstorm,6);assert.match(s.notice,/\+6/);
  for(let i=0;i<60;i++)tick(s);assert.equal(s.score[alliance],6);assert.equal(s.events.filter(e=>e.type==='hab-exit').length,1);
 }
});
