import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createReplaySampler,replayIndexAt} from '../dist/replay-playback.js';
import {replayPhaseMarkers} from '../dist/replay-timeline.js';
test('playback smoothly interpolates between sparse snapshots without mutating the recording',()=>{
 const state=(x,heading)=>({robot:{x,y:0,z:0,heading,lift:x},pieces:[{kind:'cargo',active:true,x,y:1,z:0}],flights:[],partners:[]});
 const data={frames:[{time:0,state:state(0,3.1)},{time:.2,state:state(2,-3.1)},{time:1,state:state(10,0)}]},original=JSON.stringify(data),sample=createReplaySampler(data);
 const a=sample(0,.05);assert.equal(a.robot.x,.5);assert.equal(a.pieces[0].x,.5);assert.ok(a.robot.heading>3.1&&a.robot.heading<Math.PI);
 assert.equal(sample(0,.1),a);assert.equal(a.robot.x,1);assert.equal(sample(1,.6).robot.x,6);assert.equal(JSON.stringify(data),original);
 assert.equal(replayIndexAt(data,.19),0);assert.equal(replayIndexAt(data,.2),1);assert.equal(replayIndexAt(data,1),2);
});
test('piece ownership transitions do not interpolate unrelated pieces across the field',()=>{
 const data={frames:[{time:0,state:{robot:{},pieces:[{kind:'hatch',active:true,x:1}],partners:[],flights:[]}},{time:1,state:{robot:{},pieces:[{kind:'cargo',active:true,x:10}],partners:[],flights:[]}}]};
 assert.equal(createReplaySampler(data)(0,.5).pieces[0].x,1);
});
test('full legacy match recordings get Sandstorm, Teleop and Endgame ticks positioned by time',()=>{
 const data={frames:[0,14,20,100,150,153].map(time=>({time,state:{mode:'match'}}))};
 assert.deepEqual(replayPhaseMarkers(data).map(m=>[m.label,m.time]),[['Sandstorm',0],['Teleop',18],['Endgame',123]]);
 assert.ok(Math.abs(replayPhaseMarkers(data)[2].position-123/153*100)<1e-9);
 assert.deepEqual(replayPhaseMarkers({frames:[{time:0,state:{mode:'sandbox'}},{time:153,state:{mode:'sandbox'}}]}),[]);
});
