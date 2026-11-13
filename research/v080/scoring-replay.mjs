import fs from 'node:fs';
import {createState,place,tick,snapshot} from '../../dist/engine.js';
const s=createState('swerve','red',1,'sandbox',{shotSeed:1}),frames=[];s.pieces=[];Object.assign(s.robot,{x:-2.21,z:-1.7,y:0,heading:0,lift:1.04,held:'cargo'});place(s);for(let i=0;i<240;i++){if(i%3===0)frames.push({time:s.elapsed,state:snapshot(s)});tick(s);}fs.writeFileSync('/private/tmp/biosim-v080/occlusion-reel.json',JSON.stringify({format:'deepspacesim-replay-v2',frames}));console.log({score:s.score.red});
