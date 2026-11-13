import {createScoringCamera,createStableFollowCamera} from '../dist/camera-policy.js';
import test from 'node:test';import assert from 'node:assert/strict';
import {createState,newPiece,tick,snapshot,validateReplay} from '../dist/engine.js';
import {SHIP_ROOF_HEIGHT as TOP,SHIP_HALF_WIDTH as W} from '../dist/ship-layout.js';
const R=.1651,run=(s,n=360)=>{for(let i=0;i<n;i++)tick(s);};
function setup(alliance='red'){const s=createState('high-swerve',alliance);s.pieces=[];Object.assign(s.robot,{x:alliance==='red'?-6:6,z:0,y:.08,held:null});return s;}

test('cargo dropped from L2/L3 elevator heights falls through open side bays and scores at bay height',()=>{
 for(const alliance of ['red','blue'])for(const lane of [-1,1])for(const index of [0,1,2])for(const height of [1.19,1.90]){
  const s=setup(alliance),ports=s.ports.filter(p=>p.structure==='ship'&&p.alliance===alliance&&p.nz===lane),p=ports[index];p.hatch=true;const g=newPiece('cargo',p.x,lane*.45,height);s.pieces=[g];run(s);
  assert.equal(p.cargo,true,`${alliance} ${lane} ${index} ${height}`);assert.equal(s.score[alliance],3);assert.equal(s.scored.cargo,1);assert.equal(g.active,false);assert.equal(s.flights.length,0);
 }
});
test('cargo alongside the upper ship no longer rests on the old invisible rectangular roof',()=>{
 for(const alliance of ['red','blue'])for(const lane of [-1,1]){const s=setup(alliance),side=alliance==='red'?-1:1,g=newPiece('cargo',side*1.09,lane*.80,1.90);s.pieces=[g];run(s,600);assert.ok(g.active);assert.ok(g.y<R+.02,`${g.y}`);assert.ok(Math.abs(g.z)>W+R-.02);assert.equal(s.score[alliance],0);}
});
test('the true narrow roof supports cargo while tapered end fairings shed it down their actual slope',()=>{
 for(const side of [-1,1]){
  const s=setup(side<0?'red':'blue'),roof=newPiece('cargo',side*1.09,0,1.9),slope=newPiece('cargo',side*2.25,.55,1.9);s.pieces=[roof,slope];run(s,600);
  assert.ok(Math.abs(roof.y-(TOP+.0175+R))<.002,`roof ${roof.y}`);assert.ok(slope.y<R+.03,`slope ${slope.y}`);assert.ok(slope.z>W+R-.03);assert.equal(s.score[s.alliance],0);
 }
});
test('an occupied bay cannot score a second dropped cargo or overwrite its retained cargo',()=>{
 const s=setup(),p=s.ports.find(p=>p.structure==='ship'&&p.alliance==='red'&&p.nz>0);p.hatch=p.cargo=true;s.score.red=3;s.scored.cargo=1;const g=newPiece('cargo',p.x,.45,1.9);s.pieces=[g];run(s,600);assert.equal(s.score.red,3);assert.equal(s.scored.cargo,1);assert.equal(p.cargo,true);assert.ok(g.active);assert.ok([g.x,g.y,g.z,g.vx,g.vy,g.vz].every(Number.isFinite));
});

test('a loose cargo entering a bay cannot request the scoring camera, including in replays',()=>{
 const s=setup(),p=s.ports.find(p=>p.structure==='ship'&&p.alliance==='red'&&p.nz<0);p.hatch=true;s.pieces=[newPiece('cargo',p.x,-.45,1.9)];
 for(let i=0;i<180&&!s.flights.length;i++)tick(s);assert.ok(s.flights[0].fromLoose);const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.flights[0].fromLoose,true);assert.equal(createScoringCamera().adjust(clean,createStableFollowCamera().pose(clean)).scoringTarget,null);
});
