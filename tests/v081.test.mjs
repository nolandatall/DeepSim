import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createState,tick,collect,place,portAnchor,targetStatus,snapshot,validateReplay} from '../dist/engine.js';
import {DEPOTS,depotRails,DEPOT_RAIL_HEIGHT} from '../dist/depots.js';
import {SHIP_SPILL_DURATION} from '../dist/ship-spill.js';
import {sandstormScoringGuide} from '../dist/scoring-guide.js';
const advance=(s,seconds)=>{for(let i=0;i<Math.ceil(seconds*60);i++)tick(s);};
test('depots directly adjoin the HAB and have only a front rail and an outer rail',()=>{
 assert.equal(depotRails.length,8);for(const d of DEPOTS){assert.ok(Math.abs(Math.abs(d.z)-d.width/2-1.625)<1e-8);const rails=depotRails.filter(r=>r.depotId===d.id);assert.deepEqual(rails.map(r=>r.edge),['front','outer']);assert.ok(rails.every(r=>r.top===DEPOT_RAIL_HEIGHT));const outer=rails.find(r=>r.edge==='outer');assert.ok(d.lane>0?outer.z0>=1.625+d.width-1e-8:outer.z1<=-1.625-d.width+1e-8);}
});
test('untouched depot cargo stays in place during a Sandstorm L2 start on both alliances',()=>{
 for(const alliance of ['red','blue']){const s=createState('elevator',alliance,1,'match',{startingLevel:2});const before=s.pieces.filter(p=>p.depotId).map(p=>({x:p.x,y:p.y,z:p.z,staged:p.staged}));advance(s,14);assert.deepEqual(s.pieces.filter(p=>p.depotId).map(p=>({x:p.x,y:p.y,z:p.z,staged:p.staged})),before);}
});
test('depot staging shape survives replay import and becomes round after intake or actual contact',()=>{
 const s=createState();const g=s.pieces[0];const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:0,state:snapshot(s)}]}).frames[0].state;assert.equal(clean.pieces[0].depotSquash,.86);assert.equal(clean.pieces[0].staged,true);
 Object.assign(s.robot,{x:g.x+.62,z:g.z,y:0,heading:-Math.PI/2});tick(s);assert.equal(g.staged,false);
});
test('unsecured ship cargo rolls out slowly while its score is removed exactly once',()=>{
 const s=createState('elevator','red',1,'match');s.pieces=[];s.elapsed=14.99;tick(s);const spills=s.pieces.filter(p=>p.release);assert.equal(spills.length,4);assert.equal(s.score.red,0);assert.equal(s.score.blue,0);const g=spills[0],start={x:g.x,y:g.y,z:g.z};assert.ok(g.y<=.48&&g.y>.47);assert.equal(g.vy,0);
 advance(s,.5);assert.ok(g.release);assert.ok(Math.hypot(g.x-start.x,g.z-start.z)<.20);assert.ok(g.y>.40);advance(s,.7);assert.ok(g.release);advance(s,.9);assert.equal(g.release,undefined);assert.ok(g.y>=.165&&g.y<.18);assert.ok(Math.hypot(g.vx,g.vz)<.3);const score=s.score.red;advance(s,3);assert.equal(s.score.red,score);assert.ok(s.pieces.every(p=>p.y>=.165&&p.y<.20));assert.equal(s.events.filter(e=>e.type==='cargo-spill').length,4);assert.ok(SHIP_SPILL_DURATION>=1.5);
});
test('secured ship cargo stays put when Sandstorm ends',()=>{
 const s=createState('elevator','red',1,'match');s.pieces=[];for(const p of s.ports.filter(p=>p.structure==='ship')){p.hatch=true;p.cargo=true;}s.elapsed=14.99;tick(s);assert.equal(s.pieces.length,0);assert.ok(s.ports.filter(p=>p.structure==='ship').every(p=>p.cargo));
});
test('Sandstorm scoring markers use 85% opacity and green/red from actual scoring readiness',()=>{
 const s=createState('elevator','red',1,'match',{shotSeed:1}),p=s.ports.find(p=>p.id==='red-ship-front--0.37'),a=portAnchor(p,'hatch');Object.assign(s.robot,{x:a.x+a.nx*.91,z:a.z,y:0,heading:Math.PI/2,held:'hatch'});
 let status=targetStatus(s),guide=sandstormScoringGuide(s,status);assert.equal(guide.visible,true);assert.equal(guide.color,'#39ff14');assert.equal(guide.opacity,.85);place(s);guide=sandstormScoringGuide(s,targetStatus(s));assert.equal(guide.color,'#39ff14');
 s.assist=null;p.hatch=true;status=targetStatus(s);guide=sandstormScoringGuide(s,status);assert.equal(guide.visible,true);assert.equal(guide.color,'#ff3030');assert.equal(status.reason,'occupied');p.hatch=false;s.robot.x=p.x-2;guide=sandstormScoringGuide(s,targetStatus(s));assert.equal(guide.visible,true);assert.equal(guide.color,'#ff3030');
 s.phase='teleop';assert.equal(sandstormScoringGuide(s,targetStatus(s)).visible,false);s.phase='sandstorm';s.robot.held=null;assert.equal(sandstormScoringGuide(s,targetStatus(s)).visible,false);
});

test('all eight cargo-ship bays have separate retained cargo volumes and stable IDs',async()=>{
 const {shipCargoRest,shipBayBounds,SHIP_SIDE_IDS,SHIP_SIDE_CENTERS}=await import('../dist/ship-layout.js');
 for(const alliance of ['red','blue']){const s=createState('elevator',alliance),ports=s.ports.filter(p=>p.structure==='ship'&&p.alliance===alliance),side=alliance==='red'?-1:1;assert.equal(ports.length,8);
  for(let i=0;i<3;i++){const p=ports.find(p=>p.id===`${alliance}-ship-${SHIP_SIDE_IDS[i]}--0.708`);assert.equal(p.x,side*SHIP_SIDE_CENTERS[i]);}
  for(const p of ports){const q=shipCargoRest(p),b=shipBayBounds(p),r=.1651;assert.ok(q.x-r>=b.x0&&q.x+r<=b.x1&&q.z-r>=b.z0&&q.z+r<=b.z1);for(const other of ports.filter(o=>o!==p)){const v=shipCargoRest(other);assert.ok(Math.hypot(q.x-v.x,q.z-v.z)>.3302);}}
 }
});

test('ship geometry includes a dedicated net bulkhead behind the end pair',async()=>{
 const THREE=await import('../dist/vendor/three.module.js'),{createCargoShip}=await import('../dist/ship-model.js'),{SHIP_END_BULKHEAD}=await import('../dist/ship-layout.js');
 for(const side of [-1,1]){const scene=new THREE.Group(),material=new THREE.MeshBasicMaterial(),kit={scene,mat:()=>material,metal:material,dark:material,cream:material,red:material,blue:material,box:(w,h,d,m,x=0,y=0,z=0,parent=scene)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);mesh.position.set(x,y,z);parent.add(mesh);return mesh;}};
 createCargoShip(side,createState().ports,kit);let apertures=0,bulkhead=false;scene.traverse(o=>{if(o.geometry?.type==='ExtrudeGeometry'&&o.geometry.parameters.shapes.holes.length===1)apertures++;if(o.isLineSegments){const p=o.geometry.attributes.position;let same=true,min=Infinity,max=-Infinity;for(let i=0;i<p.count;i++){same&&=Math.abs(p.getX(i)-side*SHIP_END_BULKHEAD)<1e-5;min=Math.min(min,p.getZ(i));max=Math.max(max,p.getZ(i));if(Math.abs(p.getX(i))>=SHIP_END_BULKHEAD-1e-5&&p.getY(i)>.8)assert.ok(Math.abs(p.getZ(i))<=.708-(.708-.23)*(p.getY(i)-.8)/.415+1e-5);}if(same&&min<-.70&&max>.70)bulkhead=true;}});assert.equal(apertures,8);assert.equal(bulkhead,true);
 }
});
