import fs from 'node:fs';
import {createState,tick,changeLevel,snapshot} from '../../dist/engine.js';
const s=createState('elevator','red',1,'match',{shotSeed:1,preload:'cargo'}),frames=[];changeLevel(s,3);
for(let i=0;i<=9180;i++){if(i%12===0)frames.push({time:s.elapsed,state:snapshot(s)});if(s.mode==='finished')break;tick(s);}
fs.writeFileSync('/private/tmp/biosim-v080/full-match-reel.json',JSON.stringify({format:'deepspacesim-replay-v2',frames}));console.log({frames:frames.length,end:frames.at(-1).time});
