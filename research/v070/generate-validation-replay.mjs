// Deterministic visual regression reel. Import through the normal replay UI.
import fs from 'node:fs';
import {createState,tick,snapshot,collect,place,portAnchor} from '../../dist/engine.js';
import {oppositeRocketPort} from '../../dist/rocket-routing.js';
const frames=[],labels=[];let clock=0;
function clip(label,s,seconds,input=()=>({})){labels.push({label,index:frames.length,time:clock});for(let i=0;i<seconds*60;i++){tick(s,input(i));if(i%3===0){const state=snapshot(s);state.elapsed=clock;frames.push({time:clock,state});}clock+=1/60;}}
let s=createState();Object.assign(s.robot,{x:-4.2,z:1.8,y:0,level:3,held:'cargo'});clip('Connected elevator extending to L3',s,4);
s=createState('ground-swerve');Object.assign(s.robot,{x:-4.3,z:1.8,y:0,heading:Math.PI/2});s.pieces.push({kind:'hatch',x:-3.65,z:1.8,y:.009,vx:0,vy:0,vz:0,active:true,spin:0});collect(s);clip('Whole hatch floor pickup at 90 degrees',s,3);
for(const retain of [false,true]){s=createState('elevator','red',1,'sandbox',{shotSeed:11000});const p=s.ports.find(p=>p.structure==='rocket'&&p.alliance==='red'&&p.level===2&&p.nx<0),other=oppositeRocketPort(s.ports,p);p.hatch=true;other.hatch=retain;const a=portAnchor(p,'cargo');Object.assign(s.robot,{x:a.x,z:a.z+a.nz*.91,y:0,heading:Math.atan2(-a.nx,-a.nz),level:2,lift:a.y,held:'cargo'});place(s);clip(retain?'Opposite side retains cargo':'Opposite side has no hatch and cargo rolls out',s,4);}
s=createState('elevator');Object.assign(s.robot,{x:-7.51,z:0,y:.56,heading:Math.PI/2});clip('L3 descent clears every HAB surface',s,3,()=>({forward:1}));
fs.writeFileSync('/private/tmp/biosim-v070-visual-reel.json',JSON.stringify({format:'deepspacesim-replay-v2',frames}));fs.writeFileSync(new URL('reel-index.json',import.meta.url),JSON.stringify(labels,null,2));console.log(labels);
