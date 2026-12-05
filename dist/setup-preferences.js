import {normalizeAutoPlan} from './auto-plan.js';
import {PROFILES} from './engine.js';
import {normalizeHandling} from './handling-presets.js';
import {normalizeShipPresets} from './ship-presets.js';
import {resolveStart} from './starts.js';

export const SETUP_STORAGE_KEY='deepsim-setup-v1';
const MULTIPLAYER_ROBOT_KEY='deepsim-multiplayer-robot-v1';
export function loadMultiplayerRobot(profiles,fallback,storage){
 let saved;
 try{saved=(storage??globalThis.localStorage).getItem(MULTIPLAYER_ROBOT_KEY);}catch{/* Storage can be unavailable. */}
 return [saved,fallback].find(id=>profiles.some(profile=>profile.id===id))??'high-swerve';
}
export function saveMultiplayerRobot(id,storage){
 try{(storage??globalThis.localStorage).setItem(MULTIPLAYER_ROBOT_KEY,id);}catch{/* Storage can be unavailable. */}
}
const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
export function normalizeSetupPreferences(input={}){
 const v=object(input),p=PROFILES.find(p=>p.id===v.profileId)||PROFILES[0],alliance=v.alliance==='blue'?'blue':'red';
 const start=resolveStart(p,alliance,{startingLevel:v.startingLevel,startPose:object(v.startPose)}),handling={};
 for(const p of PROFILES)if(Object.hasOwn(object(v.handling),p.id))handling[p.id]=normalizeHandling(p,object(v.handling[p.id]));
 return {version:1,profileId:p.id,alliance,mode:v.mode==='sandbox'?'sandbox':'match',startingLevel:start.level,
  startPose:{x:start.x,z:start.z,heading:start.heading},preload:['hatch','none',...(!p.hatchOnly?['cargo']:[])].includes(v.preload)?v.preload:'hatch',
  autoPlan:normalizeAutoPlan(v.autoPlan),matchType:'playoff',sandstormView:v.sandstormView==='blind'?'blind':'robot',handling,
  shipPresets:{match:normalizeShipPresets(object(v.shipPresets).match,'match'),sandbox:normalizeShipPresets(object(v.shipPresets).sandbox,'sandbox')}};
}
export function loadSetupPreferences(storage){
 try{const raw=JSON.parse((storage??globalThis.localStorage).getItem(SETUP_STORAGE_KEY)||'{}');return normalizeSetupPreferences(raw?.version===1||raw?.version===undefined?raw:{});}
 catch{return normalizeSetupPreferences();}
}
export function saveSetupPreferences(value,storage){
 const next=normalizeSetupPreferences(value);
 try{(storage??globalThis.localStorage).setItem(SETUP_STORAGE_KEY,JSON.stringify(next));}catch{/* Play remains available when browser storage is disabled or full. */}
 return next;
}
