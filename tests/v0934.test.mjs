import test from 'node:test';import assert from 'node:assert/strict';
import {createState,newPiece,tick,snapshot,validateReplay} from '../dist/engine.js';
import {shipCargoRest,shipBayBounds,SHIP_ROOF_HEIGHT} from '../dist/ship-layout.js';
import {cargoInsideShipBay} from '../dist/ship-occupancy.js';
const run=(s,n=180)=>{for(let i=0;i<n;i++)tick(s);};
function setup(alliance='red'){const s=createState('high-swerve',alliance);s.pieces=[];Object.assign(s.robot,{x:-5,z:0,y:0});return s;}
function cargo(p){const r=shipCargoRest(p);return newPiece('cargo',r.x,r.z,r.y);}
test('cargo already inside any of the sixteen bays scores without an aperture entry or intended target',()=>{
 for(const alliance of ['red','blue'])for(const id of setup().ports.filter(p=>p.structure==='ship'&&p.alliance===alliance).map(p=>p.id))for(const offset of [-.04,.04]){
  const s=setup(alliance),p=s.ports.find(p=>p.id===id);p.hatch=true;const g=cargo(p);g.x+=p.nz*offset;g.z-=p.nx*offset;g.vx=p.nz*.15;g.vz=-p.nx*.15;s.pieces=[g];run(s);assert.equal(p.cargo,true,id);assert.equal(s.score[alliance],3);assert.equal(s.scored.cargo,1);assert.equal(g.active,false);assert.equal(s.events.filter(e=>e.type==='score'&&e.piece==='cargo').length,1);run(s);assert.equal(s.score[alliance],3);
 }
});
test('two recorded cargo and a third unregistered ball reconcile to three cargo and nine points',()=>{
 const s=setup(),bays=s.ports.filter(p=>p.structure==='ship'&&p.alliance==='red'&&p.nz>0);for(const p of bays)p.hatch=true;for(const p of bays.slice(0,2))p.cargo=true;s.score.red=6;s.scored.cargo=2;s.breakdown.pieces=6;s.pieces=[cargo(bays[2])];run(s,6);assert.equal(s.score.red,9);assert.equal(s.scored.cargo,3);assert.equal(s.breakdown.pieces,9);assert.ok(bays.every(p=>p.cargo));assert.equal(s.notice,'Cargo retained · +3');
});
test('a shot scores the compartment it physically occupies even with missing or wrong flight metadata',()=>{
 for(const metadata of ['absent','wrong']){const s=setup(),bays=s.ports.filter(p=>p.structure==='ship'&&p.alliance==='red'&&p.nz>0),p=bays[2];p.hatch=true;const g=cargo(p),f={kind:'cargo',physics:'ship',x:g.x,y:g.y,z:g.z,vx:.1,vy:0,vz:-.1,time:0,duration:2.5};if(metadata==='wrong'){f.portId=bays[0].id;f.enteredPortId=bays[0].id;}s.flights=[f];run(s);assert.equal(p.cargo,true);assert.equal(bays[0].cargo,false);assert.equal(s.score.red,3);assert.equal(s.events.find(e=>e.type==='score').portId,p.id);}
});
test('the sensor rejects roofs, floor, rail-straddling balls, separators, and cargo outside a bay',()=>{
 for(const p of setup().ports.filter(p=>p.structure==='ship')){const r=shipCargoRest(p),b=shipBayBounds(p);assert.ok(cargoInsideShipBay(r,p));for(const q of [{...r,y:.1651},{...r,y:SHIP_ROOF_HEIGHT+.1651},{...r,y:.9},{...r,x:b.x0+.05},{...r,x:b.x1-.05},{...r,z:b.z0+.05},{...r,z:b.z1-.05}])assert.equal(cargoInsideShipBay(q,p),false,JSON.stringify({p:p.id,q}));}
});
test('multiple loose balls competing for an occupied bay never add duplicate points or score events',()=>{
 const s=setup(),p=s.ports.find(p=>p.structure==='ship'&&p.alliance==='red'&&p.nz>0);p.hatch=true;const a=cargo(p),b=cargo(p);b.x+=.03;s.pieces=[a,b];run(s,300);assert.equal(s.score.red,3);assert.equal(s.scored.cargo,1);assert.equal(s.events.filter(e=>e.type==='score'&&e.portId===p.id).length,1);assert.equal(s.pieces.filter(g=>g.active).length,1);
});
test('physical occupancy awards the bay alliance and does not count preset display cargo again',()=>{
 const s=setup(),p=s.ports.find(p=>p.structure==='ship'&&p.alliance==='blue');p.hatch=true;s.pieces=[cargo(p)];run(s);assert.equal(s.score.blue,3);assert.equal(s.score.red,0);assert.equal(s.scored.cargo,0);
 const preset=setup();for(const p of preset.ports.filter(p=>p.structure==='ship')){p.hatch=p.cargo=p.presetCargo=true;p.cargoScored=false;}run(preset);assert.deepEqual(preset.score,{red:0,blue:0});assert.equal(preset.scored.cargo,0);
});
test('unsecured contained cargo rolls out after Sandstorm and saved state preserves real occupancy',()=>{
 const s=setup(),p=s.ports.find(p=>p.structure==='ship'&&p.alliance==='red'&&p.nz>0);p.hatch=false;s.pieces=[cargo(p)];run(s);assert.equal(s.score.red,0);assert.equal(p.cargo,false);assert.ok(s.pieces.some(g=>g.active&&Math.abs(g.z)>Math.abs(p.z)));
 const a=setup(),bay=a.ports.find(p=>p.structure==='ship'&&p.alliance==='red'&&p.nz>0);bay.hatch=true;a.pieces=[cargo(bay)];run(a,6);const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:a.elapsed,state:snapshot(a)}]}).frames[0].state;assert.equal(clean.score.red,3);assert.equal(clean.scored.cargo,1);assert.equal(clean.ports.find(p=>p.id===bay.id).cargo,true);
});
