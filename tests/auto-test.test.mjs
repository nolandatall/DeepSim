import assert from 'node:assert/strict';
import test from 'node:test';
import {autoControls,autoDriveAt,autoPathTicks,encodeAutoDrive,isFullAutoRecording,normalizeAutoPlan} from '../dist/auto-plan.js';
import {createAutoTest} from '../dist/auto-test.js';
import {createRoomMatch,createState,tick,tickRoomMatch} from '../dist/engine.js';
import {view} from '../dist/room-simulation.js';

const prefix=[{drive:'wait',action:'level-2',duration:.2}];
const player={id:'driver',profileId:'high-swerve',alliance:'red',slot:0,habLane:0,preload:'hatch',seen:0};
const settings={matchType:'playoff'};

test('a drive recording plays from the same pose in singleplayer and room practice',()=>{
  for(const multiplayer of [false,true]){
    const create=autoPlan=>multiplayer?createRoomMatch([{...player,autoPlan}],settings).drivers[0]:
      createState(player.profileId,player.alliance,undefined,'match',{...settings,autoPlan});
    const simulate=multiplayer?(driver,input,dt)=>tickRoomMatch([driver],{[player.id]:input},dt):tick;
    const recorder=createAutoTest({mode:'record',plan:prefix,create,simulate});
    const recorded=recorder.reset();
    for(let i=0;i<12;i++)recorder.step({});
    assert.equal(recorded.robot.level,2);
    recorder.step({});
    assert.equal(recorder.time,.2);
    assert.equal(recorder.path,'');
    for(let i=0;i<93;i++)recorder.step({forward:.8,strafe:i>30?.35:0,turn:i<28?.6:0,referenceHeading:1.55+i*.003});
    assert.equal(autoPathTicks(recorder.path),93);
    const command=normalizeAutoPlan([recorder.recordedCommand]);
    assert.equal(isFullAutoRecording(command),false);
    const plan=normalizeAutoPlan([...prefix,...command]);
    const runner=createAutoTest({mode:'test',plan,create,simulate});
    for(let run=0;run<2;run++){
      const playback=runner.reset();
      for(let i=0;i<105;i++)runner.step({});
      for(const key of ['x','z','heading','lift']){
        assert.ok(Math.abs(recorded.robot[key]-playback.robot[key])<1e-8,key);
      }
    }
    recorder.reset();
    assert.equal(recorder.time,0);
    assert.equal(recorder.path,'');
  }
});

test('recorded commands respect the Sandstorm budget and validate their payload',()=>{
  const sample=encodeAutoDrive({forward:1,strafe:-1,referenceHeading:Math.PI/4},0);
  const command=autoDriveAt(sample,0,Math.PI/4);
  assert.deepEqual(command,{forward:1,strafe:-1,turn:0,referenceHeading:Math.PI/2});
  assert.deepEqual(normalizeAutoPlan([{drive:'path',path:'<>'},{drive:'path',path:'---AA'}]),[]);
  const plan=normalizeAutoPlan([{drive:'wait',duration:14.5},{drive:'path',path:sample.repeat(60),duration:1}]);
  assert.equal(plan[1].duration,.5);
  assert.equal(autoPathTicks(plan[1].path),30);
  assert.ok(JSON.stringify(normalizeAutoPlan([{drive:'path',path:sample.repeat(900)}])).length<5000);
});

test('room snapshots expose the active auto without sending the drive recording every frame',()=>{
  const path=encodeAutoDrive({forward:1},0).repeat(60);
  const member={...player,autoPlan:normalizeAutoPlan([{drive:'path',path}])};
  const room={code:'ROOM',players:[member],hostId:member.id,match:createRoomMatch([member],settings)};
  const {state}=view(room,member,0);
  assert.ok(autoControls(state));
  assert.equal(state.autoPlan,undefined);
});

test('a full recording pauses scoring and replays through match physics',()=>{
  const create=autoPlan=>{
    const driver=createState('elevator','red',1,'match',{...settings,autoPlan,shotSeed:1});
    const bay=driver.ports.find(port=>port.id==='red-ship-front--0.37');
    Object.assign(driver.robot,{x:bay.x-.91,z:bay.z,y:0,heading:Math.PI/2,held:'hatch',lift:.48});
    return driver;
  };
  const recording=createAutoTest({mode:'full',plan:[],create,simulate:tick});
  const recorded=recording.reset();
  recording.step({});
  assert.equal(recording.time,0);
  recording.queue('score');
  for(let i=0;i<20;i++)recording.step({});
  const beforePause={time:recording.time,path:recording.path,elapsed:recorded.elapsed,lift:recorded.robot.lift};
  assert.equal(recording.toggleRecordingPause(),true);
  recording.queue('drop');
  for(let i=0;i<120;i++)recording.step({forward:-1});
  assert.deepEqual({time:recording.time,path:recording.path,elapsed:recorded.elapsed,lift:recorded.robot.lift},beforePause);
  assert.equal(recording.toggleRecordingPause(),true);
  for(let i=20;i<180;i++)recording.step({});
  assert.equal(recorded.scored.hatch,1);
  recording.queue('piece-cargo');
  recording.queue('intake');
  for(let i=0;i<75;i++)recording.step({});
  recording.queue('level-2');
  recording.step({});
  assert.deepEqual(recording.recordedCommand.events,[[0,'score'],[180,'piece-cargo'],[180,'intake'],[255,'level-2']]);
  const plan=normalizeAutoPlan([recording.recordedCommand]);
  assert.equal(isFullAutoRecording(plan),true);
  const legacy=plan.map(({recordingKind,...command})=>command);
  assert.equal(isFullAutoRecording(legacy),true);
  assert.equal(isFullAutoRecording([...plan,...prefix]),false);
  const playback=createAutoTest({mode:'test',plan,create,simulate:tick});
  const replayed=playback.reset();
  for(let i=0;i<256;i++)playback.step({forward:-1});
  assert.deepEqual(replayed.events,recorded.events);
  assert.equal(replayed.scored.hatch,1);
  assert.equal(replayed.robot.level,2);
  assert.equal(replayed.selectedPiece,'cargo');
  assert.equal(replayed.robot.x,recorded.robot.x);
});

test('pausing a drive path freezes its simulation and adds no idle samples',()=>{
  const create=autoPlan=>createState('elevator','red',1,'match',{...settings,autoPlan});
  const recorder=createAutoTest({mode:'record',plan:[],create,simulate:tick});
  const driver=recorder.reset();
  recorder.step({forward:1});
  const elapsed=driver.elapsed,path=recorder.path,position=driver.robot.x;
  assert.equal(recorder.toggleRecordingPause(),true);
  for(let i=0;i<120;i++)recorder.step({forward:-1});
  assert.equal(recorder.path,path);
  assert.equal(recorder.time,1/60);
  assert.equal(driver.elapsed,elapsed);
  assert.equal(driver.robot.x,position);
  recorder.toggleRecordingPause();
  recorder.step({forward:1});
  assert.equal(autoPathTicks(recorder.path),2);
  recorder.toggleRecordingPause();
  recorder.reset();
  assert.equal(recorder.paused,false);
  for(const mode of ['test','path-preview']){
    const run=createAutoTest({mode,plan:[],create,simulate:tick});
    run.reset();
    assert.equal(run.toggleRecordingPause(),false);
    assert.equal(run.paused,false);
  }
});

test('mechanism commands wait for completion while instant actions advance',()=>{
  const create=autoPlan=>{
    const driver=createState('elevator','red',1,'match',{...settings,autoPlan,shotSeed:1});
    const bay=driver.ports.find(port=>port.id==='red-ship-front--0.37');
    Object.assign(driver.robot,{x:bay.x-.91,z:bay.z,y:0,heading:Math.PI/2,held:'hatch',lift:.48});
    return driver;
  };
  const plan=normalizeAutoPlan([
    {action:'score',untilDone:true},{action:'level-2',untilDone:true},{action:'piece-cargo',untilDone:true},
    {drive:'wait',duration:.2}
  ]);
  const runner=createAutoTest({mode:'record',plan,create,simulate:tick});
  const driver=runner.reset();
  for(let i=0;i<30;i++)runner.step({});
  assert.equal(driver.autoStep,0);
  assert.equal(driver.robot.level,1);
  for(let i=0;i<500&&!runner.recording;i++)runner.step({});
  assert.ok(runner.recording);
  assert.equal(driver.scored.hatch,1);
  assert.equal(driver.robot.level,2);
  assert.ok(Math.abs(driver.robot.lift-1.19)<.025);
  assert.equal(driver.selectedPiece,'cargo');
  assert.equal(runner.path,'');
  runner.step({strafe:1});
  assert.equal(autoPathTicks(runner.path),1);
});

test('watching a path starts at that command and stops at the end of the segment',()=>{
  const segment=encodeAutoDrive({forward:1},Math.PI/2).repeat(30);
  const plan=normalizeAutoPlan([...prefix,{drive:'path',path:segment,recordingKind:'drive'}]);
  const playback=createAutoTest({mode:'path-preview',plan,
    create:autoPlan=>createState('elevator','red',1,'match',{...settings,autoPlan}),simulate:tick});
  const driver=playback.reset();
  assert.equal(playback.time,.2);
  assert.equal(driver.robot.level,2);
  for(let i=0;i<60;i++)playback.step({});
  assert.ok(playback.done);
  assert.equal(playback.time,.7);
  assert.equal(playback.path,'');
});

test('a partly recorded auto preserves its prefix and can be paused before adding more commands',()=>{
  const create=autoPlan=>createState('elevator','red',1,'match',{...settings,autoPlan});
  const firstSegment={drive:'path',recordingKind:'segment',name:'  Leave the HAB  ',path:encodeAutoDrive({forward:1,turn:.5},Math.PI/2).repeat(45),events:[[0,'piece-cargo']]};
  const commands=normalizeAutoPlan([...prefix,firstSegment]);
  const recorder=createAutoTest({mode:'segment',plan:commands,create,simulate:tick});
  const driver=recorder.reset();
  const prefixPlayback=createAutoTest({mode:'test',plan:commands,create,simulate:tick});
  const expected=prefixPlayback.reset();
  for(let i=0;i<57;i++)prefixPlayback.step({});
  assert.equal(recorder.time,57/60);
  assert.equal(recorder.recording,true);
  assert.equal(recorder.path,'');
  assert.deepEqual(driver.robot,expected.robot);
  assert.equal(driver.robot.level,2);
  assert.equal(driver.selectedPiece,'cargo');
  recorder.queue('drop');
  recorder.step({forward:1});
  const pausedAt=recorder.time,path=recorder.path;
  assert.equal(recorder.toggleRecordingPause(),true);
  recorder.queue('level-3');
  recorder.step({forward:-1});
  assert.equal(recorder.time,pausedAt);
  assert.equal(recorder.path,path);
  assert.equal(recorder.toggleRecordingPause(),true);
  recorder.step({forward:1});
  const segment=normalizeAutoPlan([{...recorder.recordedCommand,name:'Drop the hatch'}]);
  assert.equal(isFullAutoRecording(segment),false);
  assert.deepEqual(segment[0].events,[[0,'drop']]);
  const plan=normalizeAutoPlan([...commands,...segment,{drive:'wait',action:'piece-hatch',untilDone:true}]);
  assert.deepEqual(plan.filter(step=>step.drive==='path').map(step=>step.name),['Leave the HAB','Drop the hatch']);
  const playback=createAutoTest({mode:'test',plan,create,simulate:tick});
  const replayed=playback.reset();
  for(let i=0;i<60;i++)playback.step({});
  assert.equal(replayed.robot.level,2);
  assert.equal(replayed.robot.held,null);
  assert.equal(replayed.selectedPiece,'hatch');
});
