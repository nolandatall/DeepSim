import {DEFAULT_FONT,normalizeFont} from './font-options.js';
export const ACTIONS={KeyW:'Drive forward',KeyS:'Drive backward',KeyA:'Strafe left',KeyD:'Strafe right',KeyJ:'Turn left',KeyL:'Turn right',ShiftLeft:'Precision drive (hold)',KeyE:'Intake',Space:'Align & score',KeyK:'Switch piece',KeyQ:'Drop piece',Digit1:'Low scoring height',Digit2:'Mid scoring height',Digit3:'High scoring height',KeyC:'Switch climb type',KeyH:'Climb',KeyB:'Load buddies',Tab:'Change camera',Backquote:'Restart session'};
export const DEFAULT_KEYS=Object.fromEntries(Object.keys(ACTIONS).map(k=>[k,k]));
export const DEFAULT_SETTINGS={font:DEFAULT_FONT,fpsCap:0,showFps:false,resolution:'auto',shadows:true,fov:72,defaultCamera:'follow',volume:0,controller:true,precisionSpeed:50,deadzone:.15,turnSensitivity:1,invertTurn:false,axisX:0,axisY:1,axisTurn:2,touch:false,autoSave:true,replaySpeed:1,keys:DEFAULT_KEYS,buttons:{KeyE:0,KeyQ:1,KeyK:2,Space:3,KeyC:4,KeyH:5,KeyB:6,Tab:8,Digit3:12,Digit1:13,Digit2:15}};
const number=(v,lo,hi,fallback)=>Number.isFinite(Number(v))?Math.max(lo,Math.min(hi,Number(v))):fallback;
export const keyName=code=>!code?'Unbound':code==='Backquote'?'`':code==='Space'?'Space':code==='ShiftLeft'?'Shift':code==='ShiftRight'?'Right Shift':code.startsWith('Key')?code.slice(3):code.startsWith('Digit')?code.slice(5):code.replace('Arrow','');
export function normalizeSettings(value={}){
 const d=DEFAULT_SETTINGS,s={...d,keys:{...DEFAULT_KEYS},buttons:{...d.buttons}};
 for(const k of ['showFps','shadows','controller','invertTurn','touch','autoSave'])s[k]=typeof value[k]==='boolean'?value[k]:d[k];
 s.font=normalizeFont(value.font);
 s.fpsCap=[0,30,60,90,120,144].includes(+value.fpsCap)?+value.fpsCap:d.fpsCap;s.resolution=['auto','0.75','1','1.5','2'].includes(String(value.resolution))?String(value.resolution):d.resolution;
 s.precisionSpeed=Math.round(number(value.precisionSpeed,10,100,d.precisionSpeed));
 s.fov=number(value.fov,55,100,72);s.volume=number(value.volume,0,100,0);s.deadzone=number(value.deadzone,.05,.4,.15);s.turnSensitivity=number(value.turnSensitivity,.25,2,1);s.replaySpeed=[.25,.5,1,1.5,2].includes(+value.replaySpeed)?+value.replaySpeed:1;s.defaultCamera=value.defaultCamera==='stable'?'stable':'follow';
 for(const k of ['axisX','axisY','axisTurn'])s[k]=Math.round(number(value[k],0,7,d[k]));
 const keys={...value.keys};
 if(keys.ShiftLeft==null){
  const used=new Set(Object.values(keys));
  keys.ShiftLeft=!used.has('ShiftLeft')?'ShiftLeft':!used.has('ShiftRight')?'ShiftRight':'';
 }
 const assigned=Object.keys(ACTIONS).map(k=>keys[k]??k);if(assigned.every(k=>typeof k==='string'&&(k===''||/^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|Tab|Shift(Left|Right)|Enter|Backspace|Bracket(Left|Right)|Comma|Period|Slash|Semicolon|Quote|Minus|Equal|Backquote)$/.test(k)))&&new Set(assigned.filter(Boolean)).size===assigned.filter(Boolean).length)s.keys=Object.fromEntries(Object.keys(ACTIONS).map((k,i)=>[k,assigned[i]]));
 for(const k of Object.keys(s.buttons))if(Number.isInteger(+value.buttons?.[k])&&+value.buttons[k]>=-1&&+value.buttons[k]<=31)s.buttons[k]=+value.buttons[k];
 return s;
}
export function rebindKey(settings,action,code){if(!ACTIONS[action])return;const other=Object.keys(settings.keys).find(k=>code&&settings.keys[k]===code);if(other)settings.keys[other]=settings.keys[action];settings.keys[action]=code;}
export function canonicalKey(settings,code){
 const exact=Object.keys(settings.keys).find(k=>code&&settings.keys[k]===code);
 if(exact)return exact;
 if(code==='ShiftRight'&&settings.keys.ShiftLeft==='ShiftLeft')return 'ShiftLeft';
 return null;
}
export function gamepadInput(pad,s){
 if(!s.controller||!pad?.connected)return {forward:0,strafe:0,turn:0,actions:[]};
 const axis=i=>{const n=Math.max(-1,Math.min(1,pad.axes[i]||0)),v=Math.abs(n);return v<=s.deadzone?0:Math.sign(n)*(v-s.deadzone)/(1-s.deadzone);};
 let forward=-axis(s.axisY),strafe=-axis(s.axisX),length=Math.max(1,Math.hypot(forward,strafe));
 return {forward:forward/length||0,strafe:strafe/length||0,turn:Math.max(-1,Math.min(1,-axis(s.axisTurn)*s.turnSensitivity*(s.invertTurn?-1:1)))||0,actions:Object.entries(s.buttons).filter(([,i])=>pad.buttons[i]?.pressed||pad.buttons[i]?.value>.5).map(([k])=>k)};
}
export function loadSettings(storage){try{return normalizeSettings(JSON.parse(storage.getItem('deepsim-settings-v1')||'{}'));}catch{return normalizeSettings();}}
