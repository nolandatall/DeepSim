import test from 'node:test';import assert from 'node:assert/strict';
import {createState,place,tick,PROFILES,portAnchor} from '../dist/engine.js';
import {mechanismProgress} from '../dist/intake-target.js';import {BUDDY_FRAME,BUDDY_DECK,buddyDeckHeight,deckSlot,supportedPartner} from '../dist/buddy-platforms.js';
function scoring(profile='high-swerve',scale){const s=createState(profile);s.shotSeed=1;s.pieces=[];s.partners=[];if(scale)s.alignTimeScale=scale;const port=s.ports.find(p=>p.alliance==='red'&&p.structure==='rocket'&&p.level===1&&p.nx<0),a=portAnchor(port);Object.assign(s.robot,{x:a.x+a.nx*1.02,z:a.z+a.nz*1.02,y:0,heading:Math.atan2(-a.nx,-a.nz)+.65,lift:a.y,held:'hatch'});place(s);return {s,port,a};}
test('longer hatch placement moves throughout its stroke and cannot score in the old subsecond window',()=>{
 const {s,port}=scoring();while(s.assist?.stage!=='transfer')tick(s);for(let i=0;i<60;i++)tick(s);assert.equal(s.robot.held,'hatch');assert.equal(port.hatch,false);assert.ok(s.robot.placementProgress>.7&&s.robot.placementProgress<.95);const bar=mechanismProgress(s,PROFILES.find(p=>p.id===s.profileId));assert.ok(bar.progress>.9&&bar.progress<.95);let count=0;while(s.robot.held&&count++<90)tick(s);assert.equal(port.hatch,true);assert.ok(count>=40&&count<=50);assert.equal(s.robot.placementProgress,1);
});
test('every swerve default takes longer to align while manual drive and turn defaults stay unchanged',()=>{
 const old={swerve:[1,1.1,1.6],'mid-swerve':[1.05,.90,1.70],'high-swerve':[1.4,.80,1.50],'ground-swerve':[1.2,1.15,1.55],'swerve-buddy':[1.6,.82,1.38]};
 for(const p of PROFILES.filter(p=>p.drive==='swerve')){const [align,speed,turn]=old[p.id];assert.ok(p.handling.alignTimeScale/align>1.13&&p.handling.alignTimeScale/align<1.18);assert.equal(p.handling.speedScale,speed);assert.equal(p.handling.turnScale,turn);const run=scale=>{const {s}=scoring(p.id,scale);let frames=0;while(s.assist?.stage!=='transfer'&&frames++<600)tick(s);assert.equal(s.assist?.stage,'transfer');return frames;};assert.ok(run()>run(align),p.id);}
});
test('compact frames carry an underside contact patch while leaving bumpers free to overhang',()=>{
 assert.ok(BUDDY_FRAME.width/1.30>.74&&BUDDY_FRAME.width/1.30<.80);assert.ok(BUDDY_FRAME.length/.84>.59&&BUDDY_FRAME.length/.84<.66);assert.ok(BUDDY_FRAME.hingeX+BUDDY_FRAME.tube/2<.38);assert.ok(BUDDY_FRAME.length/2+BUDDY_FRAME.tube/2<.435);
 for(const alliance of ['red','blue']){const s=createState('buddy-lifter',alliance);s.buddyDeployment=1;for(let i=0;i<2;i++){const sign=Math.sign(deckSlot(s,i));Object.assign(s.partners[i],{x:s.robot.x,z:s.robot.z,y:s.robot.y+buddyDeckHeight(s,i),heading:s.robot.heading});const h=s.robot.heading,dx=deckSlot(s,i);s.partners[i].x=s.robot.x+dx*Math.cos(h)+BUDDY_DECK.z*Math.sin(h);s.partners[i].z=s.robot.z-dx*Math.sin(h)+BUDDY_DECK.z*Math.cos(h);assert.ok(supportedPartner(s,s.partners[i],i));assert.ok(Math.abs(dx)-.445>.43);s.partners[i].y+=.1;assert.equal(supportedPartner(s,s.partners[i],i),false);}}
});
test('compact open frames do not retain the previous oversized robot collision envelope',()=>{
 const s=createState('buddy-lifter');s.pieces=[];Object.assign(s.robot,{x:4,z:2,y:0,heading:0,held:null});s.buddyDeployment=1;s.buddyArmed=true;s.partners=[{...s.partners[0],x:4.98,z:2.92,y:0,heading:0,stage:'idle'}];for(let i=0;i<30;i++)tick(s,{forward:-1});assert.ok(s.robot.z<1.96);
});
