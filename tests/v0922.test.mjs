import test from 'node:test';
import assert from 'node:assert/strict';
import {PROFILES,createState} from '../dist/engine.js';
import {defaultStart,legalStart} from '../dist/starts.js';
import {shipBays} from '../dist/ship-presets.js';
import {createHandlingPresets,handlingDefaults} from '../dist/handling-presets.js';
import {loadSetupPreferences,saveSetupPreferences,normalizeSetupPreferences,SETUP_STORAGE_KEY} from '../dist/setup-preferences.js';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)};};

test('match setup round-trips robot, legal pose, preloads, match options, handling and both ship layouts',()=>{
 for(const profile of PROFILES)for(const alliance of ['red','blue'])for(const level of profile.hab2Drop?[1,2]:[1]){
  const store=memory(),pose=defaultStart(profile,alliance,level,profile.buddyCapacity?0:1),matchBay=shipBays(alliance)[1].id,sandboxBay=shipBays(alliance)[4].id;
  const saved=saveSetupPreferences({profileId:profile.id,alliance,mode:'match',startPose:pose,startingLevel:level,preload:profile.hatchOnly?'none':'cargo',matchType:'playoff',sandstormView:'blind',handling:{[profile.id]:{speedScale:.8,turnScale:1.9,alignTimeScale:1.5,acceleration:15.6}},shipPresets:{match:{[matchBay]:'cargo'},sandbox:{[sandboxBay]:'empty'}}},store);
  const loaded=loadSetupPreferences(store);assert.deepEqual(loaded,saved);assert.ok(legalStart(profile,alliance,loaded.startPose,loaded.startingLevel));assert.equal(loaded.profileId,profile.id);assert.equal(loaded.startingLevel,level);assert.equal(loaded.shipPresets.match[matchBay],'cargo');assert.equal(loaded.shipPresets.sandbox[sandboxBay],'empty');
  const handling=createHandlingPresets(PROFILES,loaded.handling);assert.equal(handling.get(profile.id).turnScale,1.9);
  const s=createState(loaded.profileId,loaded.alliance,handling.get(profile.id).speedScale,loaded.mode,{...loaded,...handling.get(profile.id),shipPresets:loaded.shipPresets.match});
  assert.equal(s.robot.x,pose.x);assert.equal(s.robot.z,pose.z);assert.equal(s.startingLevel,level);assert.equal(s.ports.find(p=>p.id===matchBay).cargo,true);assert.equal(s.ports.find(p=>p.id===matchBay).hatch,false);assert.equal(s.score[alliance],0);assert.equal(s.matchType,'playoff');
 }
});

test('saved setup rejects malformed values and resolves unsupported or outdated starts safely',()=>{
 const store=memory();for(const raw of ['{broken','null','[]','42','{"version":999}']){store.setItem(SETUP_STORAGE_KEY,raw);assert.deepEqual(loadSetupPreferences(store),normalizeSetupPreferences());}
 const v=normalizeSetupPreferences({profileId:'high-swerve',alliance:'blue',startingLevel:2,startPose:{x:99,z:30,heading:0},preload:'unknown',handling:{'high-swerve':{turnScale:999,speedScale:-30},unknown:{}}});
 assert.equal(v.startingLevel,1);assert.ok(legalStart(PROFILES.find(p=>p.id===v.profileId),'blue',v.startPose,1));assert.equal(v.handling['high-swerve'].turnScale,2);assert.equal(v.handling['high-swerve'].speedScale,.7);assert.equal(v.preload,'hatch');assert.equal(Object.keys(v.handling).length,1);
 assert.equal(normalizeSetupPreferences({profileId:'hatch',preload:'cargo'}).preload,'hatch');
});

test('saving setup remains nonfatal when browser storage is unavailable',()=>{
 const blocked={getItem(){throw Error('disabled');},setItem(){throw Error('full');}};
 assert.doesNotThrow(()=>loadSetupPreferences(blocked));assert.equal(saveSetupPreferences({profileId:'high-swerve'},blocked).profileId,'high-swerve');
});

test('handling snapshots persist separate archetypes and restoring one leaves the other intact',()=>{
 const h=createHandlingPresets(PROFILES);h.set('high-swerve',{turnScale:1.9});h.set('elevator',{speedScale:.75});const snapshot=h.snapshot();snapshot['high-swerve'].turnScale=.75;assert.equal(h.get('high-swerve').turnScale,1.9);
 const restored=createHandlingPresets(PROFILES,h.snapshot());assert.equal(restored.get('elevator').speedScale,.75);assert.equal(restored.get('high-swerve').turnScale,1.9);restored.reset('high-swerve');const loaded=createHandlingPresets(PROFILES,restored.snapshot());assert.deepEqual(loaded.get('high-swerve'),handlingDefaults(PROFILES.find(p=>p.id==='high-swerve')));assert.equal(loaded.get('elevator').speedScale,.75);
});

test('a custom dragged start restores its exact coordinates and orientation',()=>{
 const store=memory(),profile=PROFILES.find(p=>p.id==='high-swerve');
 for(const alliance of ['red','blue']){const side=alliance==='red'?-1:1,pose={x:side*6.46,z:.37,heading:-side*Math.PI/2+.02};assert.ok(legalStart(profile,alliance,pose,1));saveSetupPreferences({profileId:profile.id,alliance,startPose:pose,startingLevel:1},store);assert.deepEqual(loadSetupPreferences(store).startPose,pose);}
});
