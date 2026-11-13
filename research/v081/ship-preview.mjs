import fs from 'node:fs';
import {createState,snapshot} from '../../dist/engine.js';
const s=createState();Object.assign(s.robot,{x:-3.75,z:-1.0,y:0,heading:Math.PI/3});for(const p of s.ports)if(p.structure==='ship'&&p.alliance==='red')p.hatch=p.cargo=true;s.score.red=40;s.scored={hatch:8,cargo:8};s.elapsed=30;
fs.writeFileSync('/private/tmp/biosim-v081/ship.json',JSON.stringify({format:'deepspacesim-replay-v2',frames:[{time:30,state:snapshot(s)},{time:31,state:snapshot(s)}]}));
