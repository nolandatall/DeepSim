import {test} from 'node:test';
import assert from 'node:assert/strict';
import {snapStartDrop} from '../dist/start-picker.js';
import {legalStart,defaultStart} from '../dist/starts.js';
import {PROFILES} from '../dist/engine.js';

test('drag placement snaps near deck edges to a legal complete robot footprint on either alliance',()=>{
  const profile=PROFILES[0];
  for(const alliance of ['red','blue'])for(const level of [1,2])for(const lane of [-1,1]){
    const start=defaultStart(profile,alliance,level,lane);
    const drop={...start,x:start.x+(alliance==='red'?-.21:.21),z:start.z+lane*.12};
    const placed=snapStartDrop(profile,alliance,drop);
    assert.ok(placed);assert.equal(placed.level,level);assert.ok(legalStart(profile,alliance,placed,level));
    assert.ok(Math.hypot(placed.x-drop.x,placed.z-drop.z)<=.55);
  }
});
test('dragging rejects L3, the other HAB, off-field drops, and L2 without drive-off capability',()=>{
  const tank=PROFILES[0],hatch=PROFILES.find(p=>p.id==='hatch');
  for(const alliance of ['red','blue']){
    const side=alliance==='red'?-1:1;
    for(const [x,z] of [[7.53,0],[-7.53,1.12],[8.8,1.12],[6.46,2],[0,0]])assert.equal(snapStartDrop(tank,alliance,{x:side*x,z,heading:-side*Math.PI/2}),null);
    assert.equal(snapStartDrop(hatch,alliance,defaultStart(tank,alliance,2,-1)),null);
  }
});
test('valid drops retain their exact position and heading, including buddy partner restrictions',()=>{
  for(const profile of PROFILES)for(const alliance of ['red','blue']){
    const start=defaultStart(profile,alliance,1,0);
    assert.deepEqual(snapStartDrop(profile,alliance,start),start);
  }
  const buddy=PROFILES.find(p=>p.buddyCapacity);
  assert.equal(snapStartDrop(buddy,'red',{...defaultStart(buddy,'red'),z:1.1}),null);
});
