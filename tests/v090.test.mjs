import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSettings,loadSettings,rebindKey,canonicalKey,gamepadInput,DEFAULT_KEYS} from '../dist/settings-core.js';
import {DriverInput} from '../dist/input.js';

test('precision driving scales normalized translation and turning while a Shift key stays held',()=>{
 const input=new DriverInput(),prefs=normalizeSettings();
 assert.equal(prefs.precisionSpeed,50);
 assert.equal(canonicalKey(prefs,'ShiftRight'),'ShiftLeft');
 input.down('KeyW');input.down('KeyA');input.down('KeyJ');
 input.setPrecision('ShiftLeft',true);input.setPrecision('ShiftRight',true);
 const slow=input.sample({},prefs.precisionSpeed);
 assert.ok(Math.abs(Math.hypot(slow.forward,slow.strafe)-.5)<1e-9);
 assert.equal(slow.turn,.5);
 input.setPrecision('ShiftLeft',false);
 const custom=input.sample({},30);
 assert.ok(Math.abs(Math.hypot(custom.forward,custom.strafe)-.3)<1e-9);
 assert.equal(custom.turn,.3);
 input.setPrecision('ShiftRight',false);
 const normal=input.sample({},30);
 assert.ok(Math.abs(Math.hypot(normal.forward,normal.strafe)-1)<1e-9);
 assert.equal(normal.turn,1);
 input.setPrecision('ShiftLeft',true);input.clear();
 assert.equal(input.precision,false);
 const legacy=loadSettings({getItem:()=>JSON.stringify({precisionSpeed:35,keys:{KeyE:'ShiftLeft'}})});
 assert.equal(legacy.precisionSpeed,35);
 assert.equal(canonicalKey(legacy,'ShiftLeft'),'KeyE');
 assert.equal(canonicalKey(legacy,'ShiftRight'),'ShiftLeft');
});
import {createState,tick,place,validateReplay,snapshot} from '../dist/engine.js';
test('settings tolerate missing/corrupt storage and clamp performance/input values',()=>{
 assert.equal(loadSettings({getItem(){throw Error();}}).fpsCap,0);assert.equal(loadSettings({getItem:()=>'{bad'}).fpsCap,0);
 const s=normalizeSettings({fpsCap:17,deadzone:8,turnSensitivity:-1,fov:200,resolution:'bad',keys:{KeyW:'Escape'}});assert.equal(s.fpsCap,0);assert.equal(s.deadzone,.4);assert.equal(s.turnSensitivity,.25);assert.equal(s.fov,100);assert.equal(s.resolution,'auto');assert.deepEqual(s.keys,DEFAULT_KEYS);
});
test('rebindings swap conflicts, support unbinding, and leave defaults unchanged',()=>{
 const s=normalizeSettings();rebindKey(s,'KeyW','KeyS');assert.equal(canonicalKey(s,'KeyS'),'KeyW');assert.equal(s.keys.KeyS,'KeyW');assert.equal(DEFAULT_KEYS.KeyW,'KeyW');
 s.keys.KeyA='';s.keys.KeyD='';const clean=normalizeSettings(s);assert.equal(clean.keys.KeyA,'');assert.equal(clean.keys.KeyD,'');assert.equal(canonicalKey(clean,'KeyA'),null);
 const stored=loadSettings({getItem:()=>JSON.stringify(s)});assert.deepEqual(stored.keys,s.keys);
});
test('controller input filters stick drift, normalizes diagonals, supports mappings and disconnects',()=>{
 const prefs=normalizeSettings(),pad={connected:true,axes:[.1,.1,.1],buttons:Array.from({length:16},()=>({pressed:false,value:0}))};assert.deepEqual(gamepadInput(pad,prefs),{forward:0,strafe:0,turn:0,actions:[]});
 pad.axes=[1,-1,-1];pad.buttons[0].pressed=true;let input=gamepadInput(pad,prefs);assert.ok(Math.abs(Math.hypot(input.forward,input.strafe)-1)<1e-9);assert.equal(input.turn,1);assert.deepEqual(input.actions,['KeyE']);
 prefs.invertTurn=true;assert.equal(gamepadInput(pad,prefs).turn,-1);pad.connected=false;assert.equal(gamepadInput(pad,prefs).forward,0);prefs.controller=false;pad.connected=true;assert.deepEqual(gamepadInput(pad,prefs).actions,[]);
});
test('auto-align time changes elapsed approach time without changing reach or score, and survives replay',()=>{
 const run=scale=>{const s=createState('elevator','red',1,'sandbox',{alignTimeScale:scale,shotSeed:1});s.pieces=[];const port=s.ports.find(p=>p.id==='red-ship-front--0.37');Object.assign(s.robot,{x:-3.7,z:-.37,y:0,heading:0,held:'hatch'});place(s);for(let i=0;i<600&&!port.hatch;i++)tick(s);assert.equal(s.score.red,2);return s;};
 const fast=run(.5),slow=run(2);assert.ok(slow.elapsed>fast.elapsed+.3);const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:slow.elapsed,state:snapshot(slow)}]}).frames[0].state;assert.equal(clean.alignTimeScale,2);
});
