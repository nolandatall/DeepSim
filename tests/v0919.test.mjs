import test from 'node:test';import assert from 'node:assert/strict';
import {createState,place,tick,targetStatus,portAnchor,snapshot,validateReplay} from '../dist/engine.js';
import {sandstormScoringGuide} from '../dist/scoring-guide.js';

test('full rocket levels still align, animate release and rebound extra cargo from the front for zero points',()=>{
 for(const alliance of ['red','blue'])for(const zSign of [-1,1])for(const level of [1,2,3]){
  const s=createState('high-swerve',alliance,undefined,'sandbox',{shotSeed:1});s.pieces=[];
  const rocket=s.ports.filter(p=>p.structure==='rocket'&&p.alliance===alliance&&Math.sign(p.z)===zSign);for(const p of rocket){p.hatch=true;p.cargo=true;}
  s.score[alliance]=18;s.scored.cargo=6;const p=rocket.find(p=>p.level===level),a=portAnchor(p,'cargo');Object.assign(s.robot,{x:a.x,z:a.z+a.nz*.91,y:0,heading:Math.atan2(-a.nx,-a.nz),level,lift:.48,held:'cargo'});
  const before=rocket.map(p=>[p.id,p.hatch,p.cargo]);assert.equal(targetStatus(s).ready,true);assert.equal(targetStatus(s).willReject,true);place(s);assert.ok(s.assist);assert.equal(s.robot.held,'cargo');assert.equal(s.pieces.length,0);
  let transfer=false,bounced=false,released=false;
  for(let i=0;i<360;i++){tick(s);transfer||=s.assist?.stage==='transfer';const g=s.pieces.find(g=>g.kind==='cargo'&&g.active);if(g){released=true;bounced||=g.vx*a.nx+g.vz*a.nz>.05;assert.ok([g.x,g.y,g.z,g.vx,g.vy,g.vz].every(Number.isFinite));}}
  assert.ok(transfer);assert.ok(released);assert.ok(bounced,`no outward rebound ${alliance} ${zSign} L${level}`);assert.equal(s.robot.held,null);assert.equal(s.assist,null);assert.equal(s.score[alliance],18);assert.equal(s.scored.cargo,6);assert.deepEqual(rocket.map(p=>[p.id,p.hatch,p.cargo]),before);assert.equal(s.notice,'Not scored');assert.equal(s.events.filter(e=>e.type==='cargo-rejected-full').length,1);
  const replay=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]});assert.equal(replay.frames[0].state.score[alliance],18);assert.ok(replay.frames[0].state.pieces.some(g=>g.kind==='cargo'&&g.active));
 }
});
test('full rocket targets show a red Sandstorm guide while allowing the release attempt',()=>{
 const s=createState('elevator','red',undefined,'match');s.pieces=[];const ports=s.ports.filter(p=>p.structure==='rocket'&&p.alliance==='red'&&p.z<0&&p.level===1);for(const p of ports){p.hatch=p.cargo=true;}const a=portAnchor(ports[0],'cargo');Object.assign(s.robot,{x:a.x,z:a.z+a.nz*.91,y:0,heading:Math.atan2(0,-a.nz),held:'cargo',lift:a.y});const status=targetStatus(s);assert.equal(status.ready,true);assert.equal(status.willReject,true);assert.equal(sandstormScoringGuide(s,status).color,'#ff3030');place(s);assert.ok(s.assist);assert.equal(sandstormScoringGuide(s,targetStatus(s)).color,'#ff3030');
});
