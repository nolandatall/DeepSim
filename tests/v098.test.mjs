import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatchCountdown} from '../dist/match-countdown.js';

test('pre-match countdown lasts three seconds at different render rates and completes once',()=>{
 for(const fps of [30,60,90,144]){
  const c=createMatchCountdown();c.start('match');assert.equal(c.seconds,3);
  for(let i=0;i<fps*3-1;i++){assert.equal(c.step(1/fps),false);assert.ok(c.active);}
  assert.equal(c.seconds,1);assert.equal(c.step(1/fps),true);assert.equal(c.active,false);assert.equal(c.seconds,0);assert.equal(c.step(1/fps),false);
 }
 const c=createMatchCountdown();c.start('match');c.step(1);assert.equal(c.seconds,2);c.step(1);assert.equal(c.seconds,1);c.step(1);assert.equal(c.seconds,0);
});

test('sandbox skips countdown, match restarts reset it, and invalid deltas do not advance it',()=>{
 const c=createMatchCountdown();c.start('sandbox');assert.equal(c.active,false);c.start('match');c.step(.7);c.start('match');assert.equal(c.remaining,3);
 for(const dt of [-1,NaN,Infinity])c.step(dt);assert.equal(c.remaining,3);
 c.start('sandbox');assert.equal(c.remaining,0);assert.equal(c.step(1),false);
});
