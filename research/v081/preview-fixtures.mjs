import fs from 'node:fs';
import {createState,tick,snapshot,portAnchor} from '../../dist/engine.js';
fs.mkdirSync('/private/tmp/biosim-v081',{recursive:true});
const frames=[];
for(const [i,kind,full] of [[0,'hatch',false],[1,'hatch',true],[2,'cargo',false]]){
 const s=createState('elevator','red',1,'match',{shotSeed:1,preload:kind});s.elapsed=2+i;
 const p=s.ports.find(p=>kind==='hatch'?p.id==='red-ship-front--0.37':p.id==='red-ship-2.21--0.708');if(kind==='hatch'&&full){p.hatch=true;s.score.red+=2;}const a=portAnchor(p,kind);Object.assign(s.robot,{x:a.x+a.nx*.91,z:a.z+a.nz*.91,y:0,heading:Math.atan2(-a.nx,-a.nz),lift:a.y,held:kind});frames.push({time:s.elapsed,state:snapshot(s)});
}
fs.writeFileSync('/private/tmp/biosim-v081/scoring-guides.json',JSON.stringify({format:'deepspacesim-replay-v2',frames}));
const s=createState('elevator','red',1,'match',{shotSeed:1});s.elapsed=14;Object.assign(s.robot,{x:-3.8,z:-1.1,y:0,heading:Math.PI/2,held:null});const spill=[];for(let i=0;i<=360;i++){if(i%6===0)spill.push({time:s.elapsed,state:snapshot(s)});tick(s);}fs.writeFileSync('/private/tmp/biosim-v081/spill.json',JSON.stringify({format:'deepspacesim-replay-v2',frames:spill}));
const depot=createState('elevator');Object.assign(depot.robot,{x:-5.6,z:-2.5,y:0,heading:-Math.PI/2});fs.writeFileSync('/private/tmp/biosim-v081/depot.json',JSON.stringify({format:'deepspacesim-replay-v2',frames:[{time:0,state:snapshot(depot)},{time:1,state:snapshot(depot)}]}));
