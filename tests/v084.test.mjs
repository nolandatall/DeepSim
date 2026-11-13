import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createState,tick,place,collect,portAnchor,newPiece} from '../dist/engine.js';
import {updateHatchPanels} from '../dist/hatch-physics.js';
const radius=.2413;
test('failed aligned hatches rebound outside every rocket face and level without scoring',()=>{
  for(const alliance of ['red','blue'])for(const lane of [-3.55,3.55])for(const face of [-1,1])for(const level of [1,2,3]){
    const s=createState('elevator',alliance,1,'sandbox',{shotSeed:15000});s.pieces=[];
    const p=s.ports.find(p=>p.id===`${alliance}-rocket-${lane}-${face}-${level}`),a=portAnchor(p,'hatch'),r=s.robot;
    Object.assign(r,{x:a.x+a.nx*.91,z:a.z+a.nz*.91,heading:Math.atan2(-a.nx,-a.nz),y:0,held:'hatch',level,lift:a.y});place(s);
    let bounced=false;
    for(let i=0;i<180;i++){
      tick(s);const panel=s.pieces.find(g=>g.kind==='hatch');if(!panel)continue;
      const rx=Math.sign(p.x)*2.44,d=Math.hypot(panel.x-rx,panel.z-lane);
      assert.ok(d>=(panel.y<.115?.63:.525)+radius-1e-7);
      bounced||=panel.vx*a.nx+panel.vz*a.nz>0;
    }
    assert.ok(bounced);assert.equal(s.score[alliance],0);assert.equal(p.hatch,false);assert.equal(s.robot.held,null);assert.equal(s.pieces[0].y,.009);
  }
});
test('fast loose panels do not tunnel through rockets, the ship, or the adjacent wall',()=>{
  for(const lane of [-3.55,3.55]){
    const g=newPiece('hatch',.8,lane,1.2);g.vx=25;const s={pieces:[g]};
    for(let i=0;i<10;i++){updateHatchPanels(s,1/30);assert.ok(Math.hypot(g.x-2.44,g.z-lane)>=.525+radius-1e-8);}
    assert.ok(g.vx<0);
    Object.assign(g,{x:2.44,z:Math.sign(lane)*4,y:1.2,vx:0,vz:Math.sign(lane),vy:0});updateHatchPanels(s,1/60);
    assert.ok(Math.abs(g.z)<=4.115-radius-.009+1e-8);assert.ok(Math.hypot(g.x-2.44,g.z-lane)>=.525+radius-1e-8);
  }
  const g=newPiece('hatch',-3.1,0,.48);g.vx=20;updateHatchPanels({pieces:[g]},1/30);assert.ok(g.x<=-2.68-radius);assert.ok(g.vx<0);
});
test('a panel embedded by an old state is expelled without NaNs and can still be collected',()=>{
  const s=createState('ground-tank');s.pieces=[newPiece('hatch',-2.44,-3.55,.48)];
  for(let i=0;i<120;i++)tick(s);
  const g=s.pieces[0];assert.ok([g.x,g.y,g.z,g.vx,g.vz].every(Number.isFinite));assert.equal(g.y,.009);assert.ok(Math.hypot(g.x+2.44,g.z+3.55)>=.63+radius);
  const dx=g.x+2.44,dz=g.z+3.55,d=Math.hypot(dx,dz),nx=dx/d,nz=dz/d;
  Object.assign(s.robot,{x:g.x+nx*.8,z:g.z+nz*.8,y:0,heading:Math.atan2(-nx,-nz),held:null});s.selectedPiece='hatch';collect(s);
  for(let i=0;i<180;i++)tick(s);assert.equal(s.robot.held,'hatch');assert.equal(g.active,false);
});
test('successful hatch attachment remains unchanged and creates no loose panel',()=>{
  const s=createState('elevator','red',1,'sandbox',{shotSeed:1});s.pieces=[];const p=s.ports.find(p=>p.structure==='rocket'&&p.level===2&&p.alliance==='red'),a=portAnchor(p,'hatch');
  Object.assign(s.robot,{x:a.x+a.nx*.91,z:a.z+a.nz*.91,heading:Math.atan2(-a.nx,-a.nz),level:2,lift:a.y,held:'hatch',y:0});place(s);
  for(let i=0;i<180;i++)tick(s);assert.equal(p.hatch,true);assert.equal(s.score.red,2);assert.equal(s.pieces.length,0);
});
