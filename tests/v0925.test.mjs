import test from 'node:test';import assert from 'node:assert/strict';
import {createState} from '../dist/engine.js';
import {createTargetIndicator,bearingTarget,targetBearing} from '../dist/target-bearing.js';
const wrap=a=>((a+180)%360+360)%360-180;
function fixture(){const s=createState('high-swerve');Object.assign(s.robot,{x:-4,z:-1,heading:Math.PI/2,held:'hatch',y:0});const svg={style:{}},arrow={hidden:true,querySelector:()=>svg},distance={},indicator=createTargetIndicator(arrow,distance);return {s,svg,arrow,distance,indicator,angle:()=>parseFloat(svg.style.transform.slice(7))};}

test('diagonal target changes ease briefly, then settle exactly at the live bearing',()=>{
 for(const hz of [30,60,120]){const f=fixture(),heading=Math.PI/2;f.indicator.update(f.s,heading,1/hz);const before=f.angle();Object.assign(f.s.robot,{x:-3.18,z:-1.8});const raw=targetBearing(f.s.robot,bearingTarget(f.s),heading);assert.ok(Math.abs(wrap(raw-before))>30);
  f.indicator.update(f.s,heading,1/hz);assert.ok(Math.abs(wrap(f.angle()-before))<Math.abs(wrap(raw-before)));
  for(let i=0;i<hz/2;i++)f.indicator.update(f.s,heading,1/hz);assert.ok(Math.abs(wrap(f.angle()-raw))<.011);
 }
});
test('ordinary diagonal pose and camera updates remain immediate while angles cross 180 degrees continuously',()=>{
 const f=fixture();let previous=null;for(let i=0;i<120;i++){f.s.robot.x+=.0005;f.s.robot.z+=.0003;const heading=i/120*.4+2.8;f.indicator.update(f.s,heading,1/120);const raw=targetBearing(f.s.robot,bearingTarget(f.s),heading);assert.ok(Math.abs(wrap(f.angle()-raw))<1e-8);if(previous!==null)assert.ok(Math.abs(f.angle()-previous)<1);previous=f.angle();}
 f.s.robot.held=null;f.indicator.update(f.s,0);assert.equal(f.arrow.hidden,true);f.s.robot.held='hatch';f.indicator.update(f.s,-2);assert.equal(f.arrow.hidden,false);assert.ok(Math.abs(wrap(f.angle()-targetBearing(f.s.robot,bearingTarget(f.s),-2)))<1e-8);
});
