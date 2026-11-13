import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createState,tick,finishPractice,snapshot,validateReplay} from '../dist/engine.js';
import {completeRocket,rankingPoints,resultBreakdown} from '../dist/match-results.js';
import {normalizeSettings,canonicalKey,keyName} from '../dist/settings-core.js';
import {replayPhaseMarkers} from '../dist/replay-timeline.js';
test('qualification RP implement wins, ties, docking threshold, and a complete rocket',()=>{
 const s=createState('elevator','red',1,'match');s.score={red:50,blue:40};s.habPoints={red:14,blue:15};
 let rp=rankingPoints(s);assert.deepEqual(rp.red,{result:2,docking:0,rocket:0,total:2});assert.equal(rp.blue.total,1);
 s.habPoints.red=15;for(const p of s.ports.filter(p=>p.alliance==='red'&&p.structure==='rocket'&&p.z<0)){p.hatch=true;p.cargo=true;}
 rp=rankingPoints(s);assert.equal(rp.red.total,4);s.score.blue=50;assert.equal(rankingPoints(s).red.total,3);assert.equal(rankingPoints(s).blue.result,1);
 s.matchType='playoff';assert.equal(rankingPoints(s),null);s.matchType='practice';assert.equal(rankingPoints(s),null);
});
test('two partial rockets and NULL panels never count as one complete rocket',()=>{
 const s=createState();for(const p of s.ports.filter(p=>p.alliance==='red'&&p.structure==='rocket'&&p.level<3)){p.hatch=true;p.cargo=true;}assert.equal(completeRocket(s.ports,'red'),false);
 for(const p of s.ports.filter(p=>p.alliance==='red'&&p.structure==='rocket'&&p.z<0)){p.hatch=true;p.cargo=true;}assert.equal(completeRocket(s.ports,'red'),true);
 s.ports.find(p=>p.alliance==='red'&&p.structure==='rocket'&&p.z<0).nullHatch=true;assert.equal(completeRocket(s.ports,'red'),false);assert.equal(completeRocket(s.ports,'blue'),false);
});
test('finished matches expose piece counts, points, climb, and replay-safe RP',()=>{
 const s=createState('elevator','red',1,'match');s.exitedHab=true;s.elapsed=152.99;s.score={red:16,blue:10};s.scored={hatch:2,cargo:1};Object.assign(s.breakdown,{pieces:7,preset:3,sandstorm:6});Object.assign(s.robot,{x:-7.51,z:0,y:.56,heading:-Math.PI/2});tick(s);
 assert.equal(s.score.red,28);assert.equal(s.rankingPoints.red.total,2);const result=resultBreakdown(s);assert.equal(result.climbLevel,3);assert.equal(result.hatches,2);assert.equal(result.cargo,1);assert.equal(result.presetCargo,1);assert.equal(result.hatchPoints+result.cargoPoints+result.presetPoints+result.sandstorm+result.climbPoints+result.buddyPoints,result.total);
 const clean=validateReplay({format:'deepspacesim-replay-v2',frames:[{time:s.elapsed,state:snapshot(s)}]}).frames[0].state;assert.deepEqual(clean.rankingPoints,s.rankingPoints);assert.equal(clean.matchType,'qualification');
});
test('sandbox can finish for an endscreen without RP, and restart defaults to backtick',()=>{
 const s=createState(),start=snapshot(s);finishPractice(s);assert.equal(s.mode,'finished');assert.equal(s.matchType,'practice');assert.equal(resultBreakdown(s).rp,null);assert.deepEqual(replayPhaseMarkers({frames:[{time:0,state:start},{time:1,state:s}]}),[]);
 const prefs=normalizeSettings();assert.equal(canonicalKey(prefs,'Backquote'),'Backquote');assert.equal(keyName('Backquote'),'`');assert.equal(canonicalKey(prefs,'Tab'),'Tab');
});
