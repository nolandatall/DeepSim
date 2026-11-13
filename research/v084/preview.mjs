// Deterministic engine-generated visual fixture, not recorded match footage.
import {writeFile} from 'node:fs/promises';
import {createState,place,tick,snapshot,portAnchor} from '../../dist/engine.js';
const s=createState('elevator','red',1,'sandbox',{shotSeed:15000});s.pieces=[];s.elapsed=20;
const p=s.ports.find(p=>p.id==='red-rocket--3.55--1-2'),a=portAnchor(p,'hatch');
Object.assign(s.robot,{x:a.x+a.nx*.91,z:a.z+a.nz*.91,heading:Math.atan2(-a.nx,-a.nz),y:0,held:'hatch',level:2,lift:a.y});
const frames=[{time:s.elapsed,state:snapshot(s)}];place(s);
for(let i=0;i<120;i++){tick(s,i>=70&&i<105?{forward:-1}:i>=105?{turn:1}:{});frames.push({time:s.elapsed,state:snapshot(s)});}
await writeFile('/private/tmp/deepsim-hatch-bounce.json',JSON.stringify({format:'deepspacesim-replay-v2',frames}));
console.log('/private/tmp/deepsim-hatch-bounce.json');
