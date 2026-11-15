import test from 'node:test';import assert from 'node:assert/strict';
import {createState,targetStatus,portAnchor} from '../dist/engine.js';
import {bearingTarget,createTargetIndicator,targetBearing} from '../dist/target-bearing.js';
function hud(){let transforms=0,labels=0,lastTransform='',lastText='';const svg={style:{set transform(v){lastTransform=v;transforms++;},get transform(){return lastTransform;}}},arrow={hidden:true,querySelector:()=>svg},distance={set textContent(v){lastText=v;labels++;},get textContent(){return lastText;}};return {arrow,distance,get transforms(){return transforms;},get labels(){return labels;},get transform(){return lastTransform;}};}
function fixture(){const s=createState('high-swerve');Object.assign(s.robot,{x:-4,z:0,y:0,held:'hatch',level:1});return s;}

test('bearing updates every rendered pose and camera change without refreshing unchanged DOM',()=>{
 const s=fixture(),h=hud(),indicator=createTargetIndicator(h.arrow,h.distance);for(let i=0;i<60;i++){s.robot.x+=.002;s.robot.z+=.001;indicator.update(s,Math.PI+i*.005);const expected=targetBearing(s.robot,bearingTarget(s),Math.PI+i*.005);assert.equal(h.transform,`rotate(${expected}deg)`);}assert.equal(h.transforms,60);assert.ok(h.labels<10);assert.equal(h.arrow.hidden,false);
 const writes=h.transforms,labels=h.labels;for(let i=0;i<60;i++)indicator.update(s,Math.PI+59*.005);assert.equal(h.transforms,writes);assert.equal(h.labels,labels);s.robot.held=null;indicator.update(s,Math.PI);assert.equal(h.arrow.hidden,true);assert.equal(h.distance.textContent,'');
});
test('fast bearing target selection stays consistent with scoring HUD targets',()=>{
 for(const alliance of ['red','blue'])for(const kind of ['hatch','cargo'])for(const level of [1,2,3]){const s=fixture();s.alliance=alliance;s.robot.held=kind;s.robot.level=level;assert.deepEqual(bearingTarget(s),targetStatus(s).anchor);const p=s.ports.find(p=>p.structure==='rocket'&&p.alliance===alliance&&p.level===level);s.assist={portId:p.id,kind,stage:'approach',time:0,stageTime:0};assert.deepEqual(bearingTarget(s),portAnchor(p,kind));}
 const s=fixture();for(const type of ['station','climb','buddy']){s.assist={type};assert.equal(bearingTarget(s),null);}s.assist=null;s.phase='field-reset';assert.equal(bearingTarget(s),null);
});
