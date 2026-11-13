// Engine-generated full-match fixture for timeline and playback QA.
import {writeFile} from 'node:fs/promises';
import {createState,tick,snapshot} from '../../dist/engine.js';
const s=createState('swerve','red',1,'match'),frames=[{time:0,state:snapshot(s)}];
for(let i=1;i<=9180;i++){tick(s,{forward:Math.sin(i/120)*.3,strafe:Math.cos(i/120)*.3,turn:.3,referenceHeading:Math.PI});if(i%12===0||s.mode==='finished')frames.push({time:s.elapsed,state:snapshot(s)});if(s.mode==='finished')break;}
await writeFile('/private/tmp/deepsim-replay-v089.json',JSON.stringify({format:'deepspacesim-replay-v2',frames}));
console.log(frames.length+' recorded frames');
