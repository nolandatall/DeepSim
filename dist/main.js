import {createAutoEditor} from './auto-editor.js';
import {createAutoTest} from './auto-test.js';
import {closeDropdown,enhanceDropdowns,syncDropdown} from './dropdown.js';
import {autoControls} from './auto-plan.js';
import {createLiveView} from './live-view.js';
import {createFramePacer} from './frame-pacing.js';
import {createVisualChangeTracker} from './visual-change.js';
import {createMatchCountdown,createOnlineCountdown} from './match-countdown.js';
import {createHandlingPresets,handlingDefaults,alignReferenceTime} from './handling-presets.js';
import {loadSetupPreferences,saveSetupPreferences} from './setup-preferences.js';
import {resultBreakdown} from './match-results.js';
import {descriptions as foulDescriptions} from './match-rules.js';
import {PIN_RESET_SECONDS} from './pin-timing.js';
import {createSettings} from './settings-ui.js';
import {canonicalKey,gamepadInput,keyName,DEFAULT_KEYS} from './settings-core.js';
import {playCue} from './sound.js';
import {createReplaySampler,replayIndexAt} from './replay-playback.js';
import {DRIVER_CAMERAS,DRIVER_CAMERA_LABELS,effectiveCamera} from './camera-policy.js';
import {intakeTarget,mechanismProgress} from './intake-target.js';
import {createTargetIndicator} from './target-bearing.js';
import {replayPhaseMarkers} from './replay-timeline.js';
import {PROFILES,createState,createRoomMatch,tick,tickRoomMatch,collect,place,drop,changeLevel,cycleClimbMode,finishPractice,startClimb,deployBuddies,targetStatus,profileFor,snapshot,validateReplay,habLevel,frozen,portLabel} from './engine.js';
import {normalizeShipPresets} from './ship-presets.js';
import {createShipSetup} from './ship-setup.js';
import {createHatchIcon} from './hatch-model.js';
import {saveReplay} from './replay-store.js';
import {createReplayLibrary} from './replay-library.js';
import {createStartPicker} from './start-picker.js';
import {DriverInput} from './input.js';
import {createScene} from './scene.js';
import {createMultiplayerClient} from './multiplayer.js';
import {createMultiplayerView} from './multiplayer-view.js';
let rememberedSetup=loadSetupPreferences();
const $=id=>document.getElementById(id),input=new DriverInput(),handlingPresets=createHandlingPresets(PROFILES,rememberedSetup.handling),countdown=createMatchCountdown();
const autoEditor=createAutoEditor($('auto-dialog'));
const settings=createSettings({onSave:applySettings,onOpen:()=>input.clear(),onClose:()=>{input.clear();(pauseActive?$('pause-resume'):$('viewport')).focus();}});
let padPrevious=new Set(),lastHintKeys=null;
const liveView=createLiveView(),pacer=createFramePacer(),visualChanged=createVisualChangeTracker();
const networkView=createMultiplayerView();
let online=false,onlineInput={},directHost=false;
const onlineCountdown=createOnlineCountdown();
const countdownRemaining=now=>online?onlineCountdown.remaining(now):countdown.remaining;
const starting=()=>online?onlineCountdown.active:countdown.active;
const clockProgress=$('clock-progress'),timerText=$('timer');
function paintCountdown(now){
 const remaining=countdownRemaining(now),seconds=String(Math.ceil(remaining));
 if(timerText.textContent!==seconds)timerText.textContent=seconds;
 clockProgress.style.transform='scaleX('+Math.min(1,remaining/3)+')';
}
const targetIndicator=createTargetIndicator($('target-bearing'),$('target-distance'));
let screen='menu',selectedProfile=rememberedSetup.profileId,selectedAlliance=rememberedSetup.alliance,selectedMode=rememberedSetup.mode,cameraMode='follow',sessionMode='sandbox';
let state=createState(),preview=createState(),hasSession=false,pauseActive=false,scene,lastNoticeId=0;
let autoTest=null;
const autoRecordingModes=['full','record','segment'];
let replaySampler=null,replayVisual=null,replaySpeed=1;
let frames=[],lastCaptured=-1,replay=null,replayIndex=0,replayClock=0,replayPlaying=false,wasPlayingOnExit=false;
let hangarReturn='setup',hangarSelection=selectedProfile,hangarPreview,toastTimeout;
let robotPhotos={},startPose=rememberedSetup.startPose,startPicker;
let shipPresetsByMode=rememberedSetup.shipPresets,shipPresets=shipPresetsByMode[selectedMode],shipSetup,replayLibrary,sessionId='',sessionCreatedAt=0,exitWithoutSave=false;
const cameras=DRIVER_CAMERAS;
const newRecordingId=()=>crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
const formatTime=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
function toast(text,tone='neutral'){$('toast').dataset.tone=tone;$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$('toast').hidden=true,4200);}
function setScreen(value){
  closeDropdown();
  screen=value;document.body.dataset.screen=value;
  $('viewport').inert=value==='multiplayer';
  $('viewport').setAttribute('aria-hidden',String(value==='multiplayer'));
  input.clear();updateUI();
}
function capture(force=false){if(!hasSession||replay||online)return;if(force||state.elapsed-lastCaptured>=.2){const {autoPlan,...view}=state;frames.push({time:state.elapsed,state:snapshot(view)});if(frames.length>4500)frames.shift();lastCaptured=state.elapsed;}}
const visibleState=()=>replay?(replayVisual||replay.frames[replayIndex].state):
  screen==='robots'&&hangarPreview?hangarPreview:['menu','setup','robots','replays','multiplayer'].includes(screen)?preview:state;
function refreshPreview(id=selectedProfile){preview=createState(id,selectedAlliance,Number($('speed').value)/100,'sandbox',options());if(id===selectedProfile&&screen!=='robots'){startPose={x:preview.robot.x,z:preview.robot.z,heading:preview.robot.heading};$('starting-level').value=String(preview.startingLevel);rememberSetup();}updateUI();}
function rememberSetup(handlingOnly=false){
 const handling=handlingPresets.snapshot();
 if(handlingOnly){rememberedSetup=saveSetupPreferences({...rememberedSetup,handling});return;}
 shipPresetsByMode={...shipPresetsByMode,[selectedMode]:normalizeShipPresets(shipPresets,selectedMode)};
 rememberedSetup=saveSetupPreferences({profileId:selectedProfile,alliance:selectedAlliance,mode:selectedMode,startingLevel:Number($('starting-level').value),startPose,preload:$('preload').value,matchType:'playoff',autoPlan:rememberedSetup.autoPlan,sandstormView:$('sandstorm-view').value,shipPresets:shipPresetsByMode,handling});
}
function openSetup(){replay=null;refreshSetupPresets();refreshPreview();setScreen('setup');}
function openMenu(){
  const fromMultiplayer=online||screen==='multiplayer'||screen==='robots'&&hangarReturn==='multiplayer';
  const trigger=fromMultiplayer?'multiplayer-button':screen==='replays'?'menu-replays':'singleplayer-button';
  if(fromMultiplayer){multiplayer.leave();online=false;hasSession=false;}
  replay=null;countdown.start('sandbox');setScreen('menu');$(trigger).focus();
}
function options(){shipPresets=normalizeShipPresets(shipPresets,selectedMode);return {massKg:Number($('robot-weight').value),matchType:'playoff',autoPlan:rememberedSetup.autoPlan,alignTimeScale:Number($('align-time').value)/alignReference,shipPresets,startPose,preload:$('preload').value,startingLevel:Number($('starting-level').value),sandstormView:$('sandstorm-view').value,turnScale:Number($('turn-speed').value)/100,acceleration:Number($('acceleration').value)/100*12};}
function restartAutoTest(){
  clearTimeout(toastTimeout);$('toast').hidden=true;
  state=autoTest.run.reset();
  accumulator=0;lastNoticeId=state.noticeId;
  input.clear();liveView.reset();scene?.resetOverview();
  updateUI();$('viewport').focus();
}
function launchAutoTest(returnScreen,mode,plan,finish,create,simulate=tick,fromPreset=false){
  autoTest={returnScreen,mode,finish,fromPreset,previewingSequence:mode==='path-preview'&&plan.at(-1)?.recordingKind==='segment',run:createAutoTest({mode,plan,create,simulate})};
  countdown.start('sandbox');cameraMode='follow';hasSession=false;
  restartAutoTest();setScreen('game');$('viewport').focus();
}
function autoPlayback(returnScreen,create,simulate=tick){
  return {create,simulate,play:(mode,plan,finish,fromPreset)=>launchAutoTest(returnScreen,mode,plan,finish,create,simulate,fromPreset)};
}
function exitAutoTest(action,command=autoTest?.run.recordedCommand){
  if(!autoTest)return;
  const {returnScreen,finish}=autoTest;
  autoTest=null;
  clearTimeout(toastTimeout);$('toast').hidden=true;
  setScreen(returnScreen);
  finish(action?command:null,action);
}
const autoExitDialog=$('auto-exit-dialog');
const abortDialog=$('abort-dialog');
const fullAutoSaveDialog=$('save-full-auto-dialog');
const sequenceNameDialog=$('name-auto-sequence-dialog');
function requestAutoExit(){
  if(!autoTest||autoExitDialog.open)return;
  if(autoTest.fromPreset||autoTest.mode==='path-preview'){exitAutoTest();return;}
  const recording=autoRecordingModes.includes(autoTest.mode);
  input.clear();accumulator=0;
  $('auto-exit-title').textContent=recording?'Discard this recording?':'End this auto preview?';
  $('auto-exit-note').textContent=recording?'This take will be lost. Your command sequence will stay in the editor.':
    'Your command sequence will stay in the editor.';
  $('auto-exit-confirm').textContent=recording?'Discard recording':'End preview';
  autoExitDialog.showModal();
}
$('auto-exit-keep').onclick=()=>autoExitDialog.close();
$('auto-exit-confirm').onclick=()=>{autoExitDialog.close();exitAutoTest();};
autoExitDialog.addEventListener('close',()=>{if(autoTest&&!autoExitDialog.open){input.clear();$('viewport').focus();}});
function toggleRecordingPause(){
  if(!autoTest?.run.toggleRecordingPause())return;
  input.clear();
  accumulator=0;liveView.reset();
  updateUI();$('viewport').focus();
}
$('auto-test-restart').onclick=restartAutoTest;
$('auto-test-pause').onclick=toggleRecordingPause;
$('auto-test-finish').onclick=()=>{
  if(autoTest.mode==='full'){saveRecordedAuto(true);return;}
  if(autoTest.mode!=='segment'){exitAutoTest('insert');return;}
  const command=autoTest.run.recordedCommand;
  if(!command)return;
  input.clear();accumulator=0;
  autoEditor.nameSequence(command,named=>exitAutoTest('insert',named));
};
$('auto-test-save').onclick=()=>{
  if(autoTest?.mode!=='full'){exitAutoTest('preset');return;}
  saveRecordedAuto(false);
};
function saveRecordedAuto(use){
  const recording=autoTest,command=recording.run.recordedCommand;
  if(!command)return;
  input.clear();accumulator=0;
  autoEditor.saveFullRecording(command,use,persisted=>{
    if(autoTest!==recording)return;
    const picker=recording.returnScreen==='setup'?'setup-auto-preset':'multiplayer-auto-preset';
    exitAutoTest('saved');
    $(picker).querySelector('summary').focus();
    toast(use?(persisted?'Preset saved and selected.':'Preset selected for this visit.'):(persisted?'Preset saved.':'Preset saved for this visit.'));
  });
}
for(const dialog of [fullAutoSaveDialog,sequenceNameDialog]){
  dialog.addEventListener('close',()=>{if(autoTest&&!dialog.open){input.clear();$('viewport').focus();}});
}
function clearAutoTest(){
  autoTest=null;
  for(const dialog of [fullAutoSaveDialog,sequenceNameDialog,$('save-auto-path-dialog'),$('auto-dialog')])dialog.close();
}
$('auto-test-back').onclick=()=>autoTest?.fromPreset||autoTest?.mode==='path-preview'?exitAutoTest():requestAutoExit();
function startSession(){
  rememberSetup();
  countdown.start(selectedMode);if(!countdown.active)playCue('phase',settings.get().volume);
  state=createState(selectedProfile,selectedAlliance,Number($('speed').value)/100,selectedMode,options());sessionMode=selectedMode;
  sessionId=newRecordingId();sessionCreatedAt=Date.now();
  hasSession=true;replay=null;frames=[];lastCaptured=-1;lastNoticeId=0;cameraMode=settings.get().defaultCamera;scene?.resetOverview();setScreen('game');capture(true);$('viewport').focus();

}
// Robot selection is its own screen, separate from match configuration.
const robotLevels=p=>`Score L${p.maxLevel} · HAB L${p.climbLevel}`;
const robotDescription=p=>`${p.description} ${robotLevels(p)}${p.floorHatch?' · Floor hatches':''}`;
const robotList=$('profile-list'),originalRobotPanel=document.querySelector('.setup-robots');
const hangar=document.createElement('section');hangar.id='robot-hangar';hangar.className='robot-hangar';hangar.hidden=true;hangar.setAttribute('aria-label','Robot selection');
hangar.innerHTML='<div class="hangar-heading"><button id="hangar-back" class="secondary-button">Back</button><h2>Robot hangar</h2></div><div class="hangar-grid"><div id="hangar-list"></div><aside class="hangar-details"><h3 id="hangar-name"></h3><div class="hangar-illustration"><img id="hangar-photo" alt="Selected robot model"></div><p id="hangar-description" class="muted"></p><div id="hangar-capabilities" class="hangar-capabilities"></div><button id="use-robot" class="primary-button">Use this robot</button></aside></div>';
$('world').append(hangar);$('hangar-list').append(robotList);
originalRobotPanel.innerHTML='<span class="eyebrow">YOUR ROBOT</span><div class="chosen-robot"><img id="chosen-photo" class="chosen-photo" alt="Selected robot model"><strong id="chosen-name"></strong><small id="chosen-drive"></small><p id="chosen-description" class="muted"></p><button id="change-robot" class="primary-button">Change robot <span>→</span></button></div>';
for(const p of PROFILES){
  const b=document.createElement('button');b.className='profile-button';b.dataset.profile=p.id;
  b.innerHTML=`<div class="profile-top"><img class="robot-photo" data-photo="${p.id}" alt=""><span><strong>${p.name}</strong><small>${robotLevels(p)}</small></span><span class="profile-check" aria-hidden="true">✓</span></div>`;
  b.addEventListener('click',()=>{
    hangarSelection=p.id;
    if(hangarReturn==='multiplayer')hangarPreview=createState(p.id,hangarPreview.alliance);
    else{loadHandling(p.id);refreshPreview(p.id);}
    updateHangar();
  });robotList.append(b);
}
function openHangar(profileId=selectedProfile,alliance=selectedAlliance){
  hangarReturn=screen;hangarSelection=profileId;
  hangarPreview=screen==='multiplayer'?createState(profileId,alliance):null;
  setScreen('robots');updateHangar();
  robotList.querySelector('[aria-pressed="true"]')?.focus();
}
function updateHangar(){
  const p=PROFILES.find(p=>p.id===hangarSelection),d=handlingDefaults(p);
  for(const b of robotList.querySelectorAll('[data-profile]')){
    const active=b.dataset.profile===p.id;
    b.hidden=hangarReturn==='multiplayer'&&!!PROFILES.find(profile=>profile.id===b.dataset.profile)?.buddyCapacity;
    b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
    b.querySelector('.profile-check').style.visibility=active?'visible':'hidden';
  }
  $('hangar-name').textContent=p.name;$('hangar-description').textContent=p.description;$('hangar-photo').src=robotPhotos[p.id]||'';
  $('hangar-capabilities').innerHTML=`<span>Drive type <b>${p.drive==='tank'?'Tank':'Swerve'}</b></span><span>Floor hatches <b>${p.floorHatch?'Yes':'No'}</b></span><span>Floor cargo <b>${p.floorCargo?'Yes':'No'}</b></span><span>L2 start <b>${p.hab2Drop?'Yes':'No'}</b></span><span>Accuracy <b>${Math.round(p.accuracy*100)}%</b></span><span>Drive speed <b>${(p.speed*d.speedScale).toFixed(2)} m/s</b></span><span>Turn speed <b>${Math.round(p.turn*d.turnScale*180/Math.PI)}°/s</b></span><span>Align time (1 m) <b>${(d.alignTimeScale*alignReferenceTime(p)).toFixed(2)} s</b></span>`;
}
startPicker=createStartPicker($('start-picker'),pose=>{startPose={x:pose.x,z:pose.z,heading:pose.heading};$('starting-level').value=String(pose.level);refreshPreview();});
$('starting-level').addEventListener('change',()=>{startPose=null;refreshPreview();});
for(const id of ['preload','sandstorm-view'])$(id).addEventListener('change',()=>refreshPreview());
$('change-robot').addEventListener('click',()=>openHangar());
function closeHangar(){
  if(hangarReturn==='multiplayer'){
    setScreen('multiplayer');$('multiplayer-profile').focus();
  }else{
    loadHandling(selectedProfile);refreshPreview();setScreen(hangarReturn);$('change-robot').focus();
  }
}
$('hangar-back').addEventListener('click',closeHangar);
$('use-robot').addEventListener('click',async()=>{
  if(hangarReturn==='multiplayer'){
    const button=$('use-robot');
    button.disabled=true;
    try{
      if(await multiplayer.chooseRobot(hangarSelection,message=>toast(message))&&screen==='robots'&&hangarReturn==='multiplayer')closeHangar();
    }finally{button.disabled=false;}
    return;
  }
  selectedProfile=hangarSelection;loadHandling(selectedProfile);
  if(PROFILES.find(p=>p.id===selectedProfile).hatchOnly&&$('preload').value==='cargo')$('preload').value='hatch';
  setScreen(hangarReturn);refreshPreview();
});
$('brand').addEventListener('click',e=>{e.preventDefault();if(autoTest)requestAutoExit();else if(replay)exitReplay();else if(screen==='game'&&hasSession)openPause();else openMenu();});
$('singleplayer-button').addEventListener('click',openSetup);$('setup-back').addEventListener('click',openMenu);
function applySetupAuto(steps){
  rememberedSetup=saveSetupPreferences({...rememberedSetup,autoPlan:steps});
  refreshSetupPresets();
  return true;
}
const setupAutoPicker=$('setup-auto-preset');
const refreshSetupPresets=autoEditor.bindPresets(setupAutoPicker,()=>rememberedSetup.autoPlan,applySetupAuto,openSetupAuto);
function openSetupAuto(mode,targetName,onBack){
  const steps=mode==='add'?[]:rememberedSetup.autoPlan,presetName=setupAutoPicker.dataset.selectedPreset;
  const settings={...options(),shipPresets:shipPresetsByMode.match,shotSeed:1};
  const speed=Number($('speed').value)/100,profile=selectedProfile,alliance=selectedAlliance;
  const playback=autoPlayback('setup',autoPlan=>createState(profile,alliance,speed,'match',{...settings,autoPlan}));
  autoEditor.open(steps,applySetupAuto,playback,presetName,mode,targetName,onBack);
}
$('setup-auto').onclick=()=>openSetupAuto('add');
$('start-session').addEventListener('click',startSession);
document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>{shipPresetsByMode={...shipPresetsByMode,[selectedMode]:normalizeShipPresets(shipPresets,selectedMode)};selectedMode=b.dataset.mode;shipPresets=shipPresetsByMode[selectedMode];refreshPreview();}));
document.querySelectorAll('[data-alliance]').forEach(b=>b.addEventListener('click',()=>{selectedAlliance=b.dataset.alliance;refreshPreview();}));
let alignReference=1;
function loadHandling(id){
 alignReference=alignReferenceTime(profileFor({profileId:id}));
 const d=handlingPresets.get(id);$('speed').value=String(Math.round(d.speedScale*100));
 $('turn-speed').value=$('live-turn-speed').value=String(Math.round(d.turnScale*100));
 for(const id of ['align-time','live-align-time']){
  const slider=$(id);
  slider.min=String(.5*alignReference);
  slider.max=String(2*alignReference);
  slider.step=String(.05*alignReference);
  slider.value=String(d.alignTimeScale*alignReference);
 }
 $('robot-weight').value=String(d.massKg);$('acceleration').value=$('live-acceleration').value=String(Math.round(d.acceleration/12*100));syncHandlingLabels();
}
function syncHandlingLabels(){
 $('robot-weight-value').value=`${$('robot-weight').value} kg · ${Math.round(Number($('robot-weight').value)*2.20462)} lb`;
 $('speed-value').value=$('speed').value+'%';$('turn-speed-value').value=$('live-turn-value').value=$('turn-speed').value+'%';
 $('align-time-value').value=$('live-align-time-value').value=Number($('align-time').value).toFixed(2)+' s';
 $('acceleration-value').value=$('live-acceleration-value').value=(Number($('acceleration').value)/100*12).toFixed(1)+' m/s²';
}
function saveHandling(){
 const id=screen==='robots'?hangarSelection:selectedProfile,d=handlingPresets.set(id,{massKg:Number($('robot-weight').value),speedScale:Number($('speed').value)/100,turnScale:Number($('turn-speed').value)/100,alignTimeScale:Number($('align-time').value)/alignReference,acceleration:Number($('acceleration').value)/100*12});
 if(screen==='game'&&!replay)Object.assign(state,d);if(preview.profileId===id)Object.assign(preview,d);syncHandlingLabels();rememberSetup(true);
}
$('speed').addEventListener('input',saveHandling);
$('robot-weight').addEventListener('input',saveHandling);
for(const [setup,live] of [['turn-speed','live-turn-speed'],['acceleration','live-acceleration'],['align-time','live-align-time']])for(const id of [setup,live])$(id).addEventListener('input',()=>{$(setup).value=$(live).value=$(id).value;saveHandling();});
$('reset-handling').addEventListener('click',()=>{handlingPresets.reset(selectedProfile);loadHandling(selectedProfile);refreshPreview();});
function openControls(){input.clear();syncHandlingLabels();$('controls-dialog').showModal();}
$('settings-button').addEventListener('click',()=>settings.open());$('menu-settings').addEventListener('click',()=>settings.open());
$('controls-button').addEventListener('click',openControls);$('close-controls').addEventListener('click',()=>$('controls-dialog').close());
let onlineRound,queuedServerFrame;
function closeMatchDialogs(){
  for(const id of ['abort-dialog','exit-dialog','pause-dialog','auto-exit-dialog','delete-auto-preset-dialog'])$(id).close();
  pauseActive=false;
}
const multiplayer=createMultiplayerClient({
  input:()=>onlineControlsActive()?onlineInput:{},
  robotPhoto:id=>robotPhotos[id],
  onMatch(room,rtt){
    const first=!online||onlineRound!==room.round;
    const oldPhase=state.phase;
    if(first){
      clearAutoTest();
      online=true;hasSession=true;sessionMode=room.practice?'sandbox':'match';pauseActive=false;replay=null;
      onlineRound=room.round;
      closeMatchDialogs();
      frames=[];sessionId='';lastNoticeId=0;onlineInput={};cameraMode=settings.get().defaultCamera;
      scene?.resetOverview();
      networkView.reset();
    }
    state=room.state;onlineCountdown.receive(room.countdown,performance.now(),first);directHost=room.transport==='direct'&&room.host;
    const received=[state,performance.now(),{rtt:Math.max(0,rtt-(room.processingMs||0)),age:room.snapshotAgeMs,
      actionAck:room.actionAck,fast:room.transport==='direct',server:room.transport==='server',host:directHost}];
    // Overlapping polls can respond in the same display frame. Reconcile
    // once, against the newest committed snapshot already accepted by the room.
    if(!first&&room.transport==='server'&&room.stage==='match'&&oldPhase===state.phase)queuedServerFrame=received;
    else {queuedServerFrame=null;networkView.receive(...received);}
    if(first){setScreen('game');$('viewport').focus();}
    if(!first&&oldPhase!==state.phase){playCue('phase',settings.get().volume);if(oldPhase==='sandstorm')cameraMode='follow';}
    if(state.noticeId!==lastNoticeId){
      lastNoticeId=state.noticeId;
      if(/^(Out of reach|Move closer to align|No eligible port|Approach the open face|Auto-align timed out)/.test(state.notice))toast(state.notice.replace('; releasing here will drop the piece.','.'));
      else feedback(state.notice);
    }
    if(room.stage==='finished'&&screen!=='results'){
      closeMatchDialogs();setScreen('results');
    }
  },
  onLobby(){
    clearAutoTest();
    queuedServerFrame=null;
    closeMatchDialogs();online=false;hasSession=false;onlineCountdown.receive(0,performance.now());directHost=false;
    countdown.start('sandbox');setScreen('multiplayer');$('multiplayer-title').focus();
  },
  onExit:openMenu,
  onChooseRobot:openHangar,
  bindAutoPresets:autoEditor.bindPresets,
  onEditAuto(player,roomSettings,steps,apply,presetName,editorMode,targetName,onBack){
    const playback=autoPlayback('multiplayer',autoPlan=>{
      const driver=createRoomMatch([{...player,autoPlan}],roomSettings).drivers[0];
      driver.shotSeed=1;
      return driver;
    },(driver,command,dt)=>tickRoomMatch([driver],{[driver.playerId]:command},dt));
    autoEditor.open(steps,apply,playback,presetName,editorMode,targetName,onBack);
  },
  onEnd(message){
    clearAutoTest();
    closeMatchDialogs();openMenu();toast(message);
  },
  onConnection(message){
    const status=$('multiplayer-connection');
    status.hidden=!message;
    if(status.textContent!==message)status.textContent=message;
  }
});
$('multiplayer-button').addEventListener('click',()=>{setScreen('multiplayer');multiplayer.open(selectedProfile);});
if(['room','publicRoom'].some(key=>new URLSearchParams(location.search).has(key)))queueMicrotask(()=>$('multiplayer-button').click());
function feedback(message){if(!message)return;if(/Hatch attached|Cargo retained|HAB level.*reached|Sandstorm bonus/.test(message))playCue('success',settings.get().volume);else if(/Placement missed|Not scored|Cargo fell out/.test(message))playCue('miss',settings.get().volume);if(/Sandstorm bonus/.test(message))toast(message,'success');else if(/Hatch attached/.test(message))toast('Hatch scored','success');else if(/Cargo retained/.test(message))toast('Cargo scored','success');else if(/HAB level.*reached/.test(message))toast('Climb successful','success');else if(/Placement missed|Cargo fell out|Not scored/i.test(message))toast('Not scored','miss');else if(/Bay already full/.test(message))toast('Bay already full','miss');else if(/climb.*unavailable|climb.*timed out/i.test(message))toast(message);}
function act(action,onlineAction){if(screen!=='game'||replay||pauseActive||starting())return;if(autoTest){autoTest.run.queue(onlineAction);return;}if(autoControls(state))return;if(online){const id=onlineAction&&multiplayer.queue(onlineAction);if(id&&onlineAction==='score'){networkView.beginScore(id,performance.now());updateUI();}return;}const message=action();if(typeof message==='string')feedback(message);capture(true);updateUI();}
$('collect-button').addEventListener('click',()=>act(()=>collect(state),'intake'));$('place-button').addEventListener('click',()=>act(()=>place(state),'score'));$('climb-button').addEventListener('click',()=>act(()=>startClimb(state),'climb'));
$('buddy-button').addEventListener('click',()=>act(()=>deployBuddies(state)));
$('climb-mode').addEventListener('click',()=>{act(()=>cycleClimbMode(state),'climb-mode');$('viewport').focus();});
document.querySelectorAll('[data-level]').forEach(b=>b.addEventListener('click',()=>act(()=>changeLevel(state,Number(b.dataset.level)),'level-'+b.dataset.level)));
function selectPiece(kind){if(profileFor(state).hatchOnly&&kind==='cargo')return 'This robot only handles hatch panels.';state.selectedPiece=kind;}
document.querySelectorAll('[data-piece]').forEach(b=>b.addEventListener('click',()=>act(()=>selectPiece(b.dataset.piece),'piece-'+b.dataset.piece)));
function setCamera(value){cameraMode=value;updateUI();}
$('camera-button').addEventListener('click',()=>performAction('Tab'));
$('end-practice').addEventListener('click',()=>{if(state.mode!=='sandbox'||replay)return;if(online){confirmEndForRoom();return;}finishPractice(state);capture(true);setScreen('results');saveCurrentReplay().catch(()=>toast('Replay could not be saved.'));});
async function restart(){if(autoTest){restartAutoTest();return;}if(online)return;try{await saveCurrentReplay();}catch(error){toast('Replay could not be saved.');}selectedProfile=state.profileId;selectedAlliance=state.alliance;selectedMode=sessionMode;startSession();}
$('reset-session').addEventListener('click',restart);$('result-again').addEventListener('click',restart);$('result-menu').addEventListener('click',openMenu);
$('result-room').addEventListener('click',async()=>{
  const button=$('result-room');button.disabled=true;
  try{await multiplayer.returnRoom(message=>toast(message));}
  finally{button.disabled=false;}
});
function goBack(){
  if(autoTest)requestAutoExit();
  else if(pauseActive)resumeSession();
  else if(replay)exitReplay();
  else if(screen==='game')openPause();
  else if(screen==='robots')closeHangar();
  else if(screen==='results'){
    if(online)$('result-room').click();
    else{openSetup();$('setup-back').focus();}
  }else if(screen==='multiplayer'&&multiplayer.inRoom())multiplayer.leaveRoom();
  else if(screen!=='menu')openMenu();
}
window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey)return;
  // Every modal handles Escape through its own cancel behavior.
  if(document.querySelector('dialog[open]'))return;
  if(e.code==='Escape'){
    if(screen!=='menu'){e.preventDefault();if(!e.repeat)goBack();}
    return;
  }
  if(pauseActive)return;
  if(screen!=='game'||e.target?.matches?.('select,input,textarea,[contenteditable="true"]'))return;
  if(e.key==='Enter'&&autoRecordingModes.includes(autoTest?.mode)){
    if(e.target?.closest?.('button,a[href],summary'))return;
    e.preventDefault();
    if(!e.repeat)toggleRecordingPause();
    return;
  }
  const code=canonicalKey(settings.get(),e.code);if(!code)return;
  if(code==='ShiftLeft'){e.preventDefault();if(!replay)input.setPrecision(e.code,true);return;}
  const movement=['KeyW','KeyA','KeyS','KeyD','KeyJ','KeyL'],actions=['KeyE','KeyK','KeyQ','KeyH','KeyC','KeyB','Backquote','Space','Tab','Digit1','Digit2','Digit3'];
  if(!movement.includes(code)&&!actions.includes(code))return;e.preventDefault();const first=input.down(code);if(replay){if(first&&code==='Tab')setCamera(cameras[(cameras.indexOf(cameraMode)+1)%cameras.length]);return;}
  if(!first||e.repeat||!actions.includes(code))return;
  if(code==='Tab'){if(state.phase!=='sandstorm')setCamera(cameras[(cameras.indexOf(cameraMode)+1)%cameras.length]);return;}
  if((starting()||frozen(state))&&code!=='Backquote')return;
  performAction(code);
});
function performAction(code){if(screen!=='game'||replay||pauseActive||settings.isOpen())return;if(code==='Tab'){if(state.phase!=='sandstorm')setCamera(cameras[(cameras.indexOf(cameraMode)+1)%cameras.length]);return;}if(code==='Backquote'){restart();return;}if(starting()||frozen(state)||(!autoTest&&autoControls(state)))return;
  if(code==='KeyE')act(()=>collect(state),'intake');if(code==='Space')act(()=>place(state),'score');if(code==='KeyQ')act(()=>drop(state),'drop');if(code==='KeyH')act(()=>startClimb(state),'climb');
  if(code==='KeyB')act(()=>deployBuddies(state));
  if(code==='KeyC'&&profileFor(state).climbLevel>=3)act(()=>cycleClimbMode(state),'climb-mode');
  if(code==='KeyK')act(()=>selectPiece(state.selectedPiece==='hatch'?'cargo':'hatch'),'piece-toggle');
  if(code.startsWith('Digit'))act(()=>changeLevel(state,Number(code.at(-1))),'level-'+code.at(-1));
}
window.addEventListener('keyup',e=>{input.setPrecision(e.code,false);const code=canonicalKey(settings.get(),e.code);if(code)input.up(code);});window.addEventListener('blur',()=>input.clear());document.addEventListener('visibilitychange',()=>input.clear());
function beginReplay(data){
  input.clear();replay=data;replayIndex=0;replayClock=data.frames[0].time;replaySpeed=settings.get().replaySpeed;replaySampler=createReplaySampler(data);replayVisual=replaySampler(0,replayClock);replayPlaying=false;cameraMode='follow';setScreen('game');$('replay-slider').min=String(Math.round(data.frames[0].time*1000));$('replay-slider').max=String(Math.round(data.frames.at(-1).time*1000));
  $('replay-markers').replaceChildren(...replayPhaseMarkers(data).map(m=>{const b=document.createElement('button');b.type='button';b.className='replay-marker '+m.phase;b.style.left=m.position+'%';b.dataset.time=m.time;b.title=m.label+' · '+formatTime(m.time);b.setAttribute('aria-label','Seek to '+m.label+' at '+formatTime(m.time));const label=document.createElement('span');label.textContent=m.label;b.append(label);return b;}));updateUI();
}
const replayExitDialog=$('replay-exit-dialog');
function exitReplay(){
  wasPlayingOnExit=replayPlaying;
  replayPlaying=false;
  replayExitDialog.showModal();
}
function closeReplay(destination){
  replay=null;replayPlaying=false;input.clear();replayExitDialog.close();
  if(destination==='replays')openReplayLibrary();else openMenu();
}
replayExitDialog.addEventListener('close',()=>{
  if(replay){replayPlaying=wasPlayingOnExit;$('exit-replay').focus();}
});
$('exit-to-replays').addEventListener('click',()=>closeReplay('replays'));
$('exit-replay-to-menu').addEventListener('click',()=>closeReplay('menu'));
$('keep-watching').addEventListener('click',()=>replayExitDialog.close());
function watchReplay(){capture(true);if(frames.length<2){toast('Play for a moment to record a replay.');return;}const data={format:'deepspacesim-replay-v2',frames:frames.slice()};beginReplay(data);saveCurrentReplay(data).catch(()=>toast('Replay could not be saved in this browser.'));}
$('result-replay').addEventListener('click',watchReplay);$('exit-replay').addEventListener('click',exitReplay);
$('replay-slider').addEventListener('input',()=>{replayClock=Number($('replay-slider').value)/1000;replayIndex=replayIndexAt(replay,replayClock);replayVisual=replaySampler(replayIndex,replayClock);updateUI();});
$('replay-markers').addEventListener('click',e=>{const b=e.target.closest('[data-time]');if(!b||!replay)return;replayClock=Number(b.dataset.time);replayIndex=replayIndexAt(replay,replayClock);replayVisual=replaySampler(replayIndex,replayClock);updateUI();});
$('replay-speed').addEventListener('change',()=>{replaySpeed=Number($('replay-speed').value);updateUI();});
$('replay-play').addEventListener('click',()=>{if(replayIndex===replay.frames.length-1){replayIndex=0;replayClock=replay.frames[0].time;}replayPlaying=!replayPlaying;updateUI();});
function downloadReplay(data){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`DeepSim-${new Date().toISOString().replaceAll(':','-')}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function saveCurrentReplay(provided=null,force=false){
  if(!force&&!settings.get().autoSave)return null;
  if(!sessionId||online)return null;capture(true);const data=provided||{format:'deepspacesim-replay-v2',frames:frames.slice()};
  if(data.frames.length<2||data.frames.at(-1).time-data.frames[0].time<.5)return null;
  return saveReplay(data,sessionId,{createdAt:sessionCreatedAt,mode:sessionMode,robotName:profileFor(state).name});
}
async function saveReplayButton(){try{if(await saveCurrentReplay(null,true))toast('Replay saved in this browser.');else toast('Play for a moment before saving a replay.');}catch(error){toast('Could not save this replay in the browser.');}}
function openPause(){
  if(autoTest){requestAutoExit();return;}
  if(screen!=='game'||!hasSession||replay||pauseActive)return;
  input.clear();capture(true);pauseActive=true;
  $('pause-title').textContent=online&&state.mode!=='sandbox'?'Match clock running':'Paused';
  $('pause-abort').hidden=!online||!multiplayer.canAbort();
  $('pause-abort').textContent=state.mode==='sandbox'?'End alliance practice':'Abort match';
  $('pause-leave').textContent=online?'Leave room':state.mode==='sandbox'?'Leave sandbox':'Abort match';
  $('pause-dialog').showModal();
}
function resumeSession(){
  $('pause-dialog').close();pauseActive=false;input.clear();$('viewport').focus();
}
$('pause-button').addEventListener('click',openPause);
$('pause-resume').addEventListener('click',resumeSession);
$('pause-settings').addEventListener('click',()=>settings.open());
$('pause-leave').addEventListener('click',requestExit);
function confirmEndForRoom(){
  if(!multiplayer.canAbort()||abortDialog.open)return;
  const practice=state.mode==='sandbox';
  input.clear();
  $('abort-title').textContent=practice?'Are you sure you want to end alliance practice?':'Abort this match?';
  $('abort-note').textContent=practice?'Everyone practicing will return to the room.':'The match will end for everyone. All players will return to this room.';
  $('keep-match').textContent=practice?'Keep practicing':'Keep playing';
  $('confirm-abort').textContent=practice?'End practice':'Abort match';
  $('abort-error').hidden=true;
  abortDialog.showModal();
}
$('pause-abort').addEventListener('click',confirmEndForRoom);
$('keep-match').addEventListener('click',()=>abortDialog.close());
abortDialog.addEventListener('cancel',event=>{if($('confirm-abort').disabled)event.preventDefault();});
$('confirm-abort').addEventListener('click',async()=>{
  const button=$('confirm-abort'),keep=$('keep-match'),error=$('abort-error');
  button.disabled=keep.disabled=true;error.hidden=true;
  try{await multiplayer.abortMatch();}
  catch(failure){error.textContent=failure.message;error.hidden=false;}
  finally{button.disabled=keep.disabled=false;}
});
$('pause-dialog').addEventListener('cancel',e=>{e.preventDefault();resumeSession();});
function requestExit(){
  if(!pauseActive||!$('pause-dialog').open)return;
  input.clear();capture(true);exitWithoutSave=false;$('exit-note').textContent=online?(directHost?'You are hosting this direct match. Leaving ends it for everyone.':'Your robot will stop. The match will continue for the other players.'):settings.get().autoSave?'Your replay will be saved in this browser.':'Automatic replay saving is off.';$('confirm-exit').textContent='Exit to menu';$('exit-dialog').showModal();
}
function keepPlaying(){$('exit-dialog').close();input.clear();$('pause-resume').focus();}
$('keep-playing').addEventListener('click',keepPlaying);$('exit-dialog').addEventListener('cancel',e=>{e.preventDefault();keepPlaying();});
$('confirm-exit').addEventListener('click',async()=>{
  const button=$('confirm-exit');button.disabled=true;
  try{if(!exitWithoutSave)await saveCurrentReplay();hasSession=false;$('exit-dialog').close();$('pause-dialog').close();pauseActive=false;openMenu();}
  catch(error){exitWithoutSave=true;$('exit-note').textContent='The replay could not be saved. Go back to try again, or exit without saving.';button.textContent='Exit without saving';}
  finally{button.disabled=false;}
});
$('result-save').addEventListener('click',saveReplayButton);
replayLibrary=createReplayLibrary($('replay-library'),{onBack:openMenu,onImport:()=>$('replay-file').click(),onPlay:data=>beginReplay(validateReplay(data)),onDownload:downloadReplay,robotName:id=>PROFILES.find(p=>p.id===id)?.name||'Robot'});
function openReplayLibrary(){setScreen('replays');replayLibrary.refresh();}
$('menu-replays').addEventListener('click',openReplayLibrary);
$('replay-file').addEventListener('change',async()=>{
  const file=$('replay-file').files[0];if(!file)return;
  try{if(file.size>64*1024*1024)throw Error('Replay exceeds 64 MB.');const data=validateReplay(JSON.parse(await file.text())),first=data.frames[0].state;await saveReplay(data,newRecordingId(),{mode:first.mode==='match'?'match':'sandbox',robotName:profileFor(first).name});await replayLibrary.refresh();beginReplay(data);}
  catch(error){toast(error instanceof SyntaxError?'Not a valid replay file.':error.message);}$('replay-file').value='';
});
shipSetup=createShipSetup($('ship-setup'),presets=>{shipPresets=presets;refreshPreview();});
$('setup').querySelector('.setup-top').append($('start-session'));
function updateUI(){
  const counting=screen==='game'&&!replay&&starting();
  const s=visibleState(),stopped=counting||frozen(s),p=profileFor(s),r=s.robot,status=targetStatus(s),pickup=intakeTarget(s,p),storm=screen==='game'&&s.mode==='match'&&s.phase==='sandstorm';
  $('main-menu').hidden=screen!=='menu';$('setup').hidden=screen!=='setup';$('robot-hangar').hidden=screen!=='robots';$('game-hud').hidden=screen!=='game';$('results').hidden=screen!=='results';$('replay-library').hidden=screen!=='replays';$('multiplayer-screen').hidden=screen!=='multiplayer';
  const autoDock=$('auto-test-dock');
  autoDock.hidden=!autoTest;
  const touchParent=autoTest?autoDock:$('world');
  if(touchControls.parentElement!==touchParent)touchParent.prepend(touchControls);
  document.body.classList.toggle('auto-testing',!!autoTest);
  document.body.classList.toggle('auto-recording-path',autoTest?.mode==='record');
  document.body.classList.toggle('auto-recording-actions',!!autoTest&&['full','segment'].includes(autoTest.mode)&&!autoTest.run.done);
  document.body.classList.toggle('blind',!autoTest&&storm&&s.sandstormView==='blind');document.body.classList.toggle('replaying',!!replay);
  if(screen==='setup'||screen==='robots'){
  document.querySelectorAll('[data-mode]').forEach(b=>{const active=b.dataset.mode===selectedMode;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
  document.querySelectorAll('[data-alliance]').forEach(b=>{const active=b.dataset.alliance===selectedAlliance;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
  const chosen=PROFILES.find(p=>p.id===selectedProfile);$('chosen-name').textContent=chosen.name;$('chosen-drive').textContent=chosen.drive.toUpperCase()+' DRIVE';$('chosen-description').textContent=robotDescription(chosen);$('chosen-photo').src=robotPhotos[chosen.id]||'';
  const sandbox=selectedMode==='sandbox';
  $('setup-note').hidden=!chosen.buddyCapacity;
  $('setup-note').textContent=chosen.buddyCapacity?'Face your alliance wall in the center HAB lane. Press B to board partners, then H to lift.':'';
  $('start-session').firstChild.textContent=sandbox?'Enter sandbox ':'Enter match ';for(const id of ['preload','sandstorm-view'])$(id).disabled=sandbox;$('preload').querySelector('option[value=cargo]').disabled=chosen.hatchOnly;$('starting-level').querySelector('option[value="2"]').disabled=!chosen.hab2Drop;startPicker?.render(chosen,selectedAlliance,{x:preview.robot.x,z:preview.robot.z,heading:preview.robot.heading,level:preview.startingLevel});
  for(const id of ['preload','sandstorm-view','starting-level'])syncDropdown($(id));
  shipSetup?.render(selectedMode,selectedAlliance,shipPresets);
  }
  $('fps-hud').hidden=!settings.get().showFps;$('fps-hud').textContent=(scene?.performance().fps||0)+' FPS';touchControls.hidden=!settings.get().touch||screen!=='game'||!!replay;
  const performanceInfo=scene?.performance();if(performanceInfo){$('performance-status').value=performanceInfo.fps+' FPS · Auto '+performanceInfo.scale+'%';$('performance-status').title=performanceInfo.calls+' draw calls';}
  $('red-score').textContent=s.score.red;$('blue-score').textContent=s.score.blue;
  const call=s.rules?.latest,penalty=$('penalty-status');
  const banner=$('foul-banner');
  const foulType=call?.points===10?'TECH FOUL':call?.points===3?'FOUL':'';
  const headline=call&&s.elapsed-call.time<3.5?foulType:'';
  if(banner.textContent!==headline)banner.textContent=headline;
  if(headline&&banner.dataset.team!==call.team)banner.dataset.team=call.team;
  banner.hidden=!headline;
  const penaltyText=call&&s.elapsed-call.time<6?[call.team.toUpperCase()+' '+call.rule,foulDescriptions[call.rule],
    call.points?'+'+call.points+' '+call.beneficiary.toUpperCase():null].filter(Boolean).join(' · '):'';
  if(penalty.textContent!==penaltyText)penalty.textContent=penaltyText;
  penalty.hidden=!penaltyText;
  const pinStatus=$('pin-status'),pins=s.rules?.pins;
  const pin=pins?.find(p=>p.pinner===s.playerId&&p.releasedAt==null)||pins?.find(p=>p.pinner===s.playerId);
  const pinned=pins?.find(p=>p.target===s.playerId&&p.releasedAt==null&&p.pausedAt==null)||
    pins?.find(p=>p.target===s.playerId&&p.releasedAt==null);
  const pinText=stopped?'':pin?.releasedAt!=null?'Wait '+Math.max(1,Math.ceil(PIN_RESET_SECONDS-(s.elapsed-pin.releasedAt)))+' s before pinning again':
    pin?.pausedAt!=null?'Pin count paused · make 6 ft of space':pin?'Pin count · make 6 ft of space':
    pinned?.pausedAt!=null?'Opponent pin count paused':pinned?'Opponent pin count active':'';
  if(pinStatus.textContent!==pinText)pinStatus.textContent=pinText;
  pinStatus.hidden=!pinText;
  const phaseNames={'sandstorm':'SANDSTORM','field-reset':'FIELD RESET','teleop':'TELEOP','endgame':'ENDGAME','sandbox':'SANDBOX','settling':'ASSESSING SCORE','finished':'FINAL'};
  $('phase-label').textContent=autoTest?'AUTO TEST':replay?'REPLAY':counting?'STARTING IN':autoControls(s)?'SANDSTORM AUTO':phaseNames[s.phase]||'SANDBOX';
  if(autoTest){
    const {mode,run}=autoTest;
    const watching=mode==='test'||mode==='path-preview',actionRecording=mode==='full'||mode==='segment';
    const pauseButton=$('auto-test-pause');
    pauseButton.hidden=watching||run.done;
    pauseButton.querySelector('span').textContent=actionRecording?(run.paused?'Resume recording':'Pause recording'):(run.paused?'Resume path':'Pause path');
    timerText.textContent=run.time.toFixed(1)+' s';
    clockProgress.style.transform='scaleX('+Math.max(0,1-run.time/15)+')';
    $('auto-test-finish').hidden=!run.path;
    $('auto-test-save').hidden=watching||mode==='segment'||!run.path;
    $('auto-test-save').textContent=mode==='full'?'Save as preset…':'Save drive path…';
    const back=$('auto-test-back');
    back.textContent=mode==='full'?'Cancel auto recording':mode==='record'?'Cancel path recording':
      mode==='segment'?'Cancel recording':autoTest.fromPreset?'Back to presets':'Back to editor';
    back.className=watching?'text-button':'danger-button';
    $('auto-test-finish').textContent=mode==='full'?'Save and use':mode==='segment'?'Name and add sequence':'Use recorded path';
    const note=run.paused?(mode==='full'?'Full auto recording paused':mode==='segment'?'Command recording paused':'Path recording paused'):
      run.done?(watching?'Playback complete':run.path?'Recording complete':'No time left for a recording'):
      mode==='path-preview'?(autoTest.previewingSequence?'Playing recorded sequence':'Playing drive path'):
      mode==='test'?(autoTest.fromPreset?'Playing saved auto':'Playing command sequence'):mode==='full'?(run.path?'Recording full auto':'Drive or use a mechanism to start recording'):
      mode==='segment'&&run.recording?(run.path?'Recording command sequence':'Ready to record · Drive or use a mechanism'):
      run.path?'Recording drive path':run.recording?'Start driving to record':'Playing earlier commands. Get ready to drive.';
    if($('auto-test-status').textContent!==note)$('auto-test-status').textContent=note;
  }else if(counting)paintCountdown(performance.now());
  else{
    timerText.textContent=replay?formatTime(replay.frames[replayIndex].time):s.mode==='sandbox'?'∞':formatTime(Math.max(0,Math.ceil(150-s.matchTime)));
    clockProgress.style.transform='scaleX('+(s.mode==='sandbox'?1:Math.max(0,1-s.matchTime/150))+')';
  }
  $('session-mode').textContent=autoTest?s.alliance.toUpperCase():replay?'REPLAY':online?(s.mode==='sandbox'?'ALLIANCE PRACTICE / ':'MULTIPLAYER / ')+s.alliance.toUpperCase():sessionMode==='sandbox'?'SINGLEPLAYER / SANDBOX':'SINGLEPLAYER / MATCH';$('active-robot').textContent=p.name;$('drive-description').textContent=p.drive==='swerve'?'Camera-relative swerve':'Tank / differential drive';$('move-hint').textContent=p.drive==='swerve'?'CAMERA DRIVE':'W/S DRIVE';

  $('camera-button').disabled=storm;
  $('camera-button').title=DRIVER_CAMERA_LABELS[autoTest?'follow':effectiveCamera(s,'game',cameraMode)];
  $('score-key-hint').textContent=status.defenseShot?'SHOOT CARGO':status.manualShip?'RELEASE CARGO':r.held==='cargo'&&status.port?.structure==='ship'?'SHOOT CARGO':'ALIGN & SCORE';
  $('blind-veil').hidden=!(storm&&s.sandstormView==='blind');
  const heldIcon=$('held-icon'),heldKind=r.held||'empty';
  if(heldIcon.dataset.kind!==heldKind){
    heldIcon.dataset.kind=heldKind;
    heldIcon.replaceChildren(heldKind==='hatch'?createHatchIcon():heldKind==='cargo'?'●':'○');
  }
  $('held-label').textContent=r.held==='hatch'?'Hatch panel held':r.held==='cargo'?'Cargo held':s.action?.type==='shoot'?'Preparing shot…':s.action||s.assist?.type==='station'?'Intaking…':'Empty intake';$('piece-label').textContent=(s.selectedPiece==='hatch'?'Hatch panel':'Cargo')+' selected · K to switch';
  document.querySelectorAll('[data-piece]').forEach(b=>{const active=b.dataset.piece===s.selectedPiece;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));b.disabled=!!replay||stopped||p.hatchOnly&&b.dataset.piece==='cargo';});
  document.querySelectorAll('[data-level]').forEach(b=>{const active=Number(b.dataset.level)===r.level;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));b.disabled=!!replay||stopped||Number(b.dataset.level)>p.maxLevel;});
  $('target-hint').textContent=r.climb?'Climbing…':s.action?.type==='shoot'?'Raising intake to shoot…':['climb','buddy'].includes(s.assist?.type)?'Aligning to HAB…':s.assist?'Aligning…':!r.held?pickup?'E · intake '+(pickup.type==='floor'?'floor ':'station ')+pickup.kind:'E · intake a game piece':status.ready?(r.held==='cargo'&&status.port?.structure==='ship'?'Space · shoot cargo':'Space · align & score'):status.defenseShot?status.message:status.reason==='occupied'?'Bay full · choose another':status.manualShip?'Space · release into cargo bay':r.level>1?`Move closer to rocket L${r.level}`:'Move closer to a scoring bay';$('target-hint').title=status.message;
  if(online&&networkView.scorePending())$('target-hint').textContent='Scoring request…';
  $('target-name').textContent=(status.highlight||status.reason==='occupied')&&status.port?portLabel(status.port,r.held||s.selectedPiece):s.assist?.type==='station'?'Loading station · fixed intake height':status.manualShip?`Cargo ship · manual release from L${r.level}`:r.level>1?`Elevator L${r.level}`:'';
  const mechanism=mechanismProgress(s,p),progressPanel=$('lift-status').closest('.lift-progress');
  progressPanel.hidden=!mechanism.visible;progressPanel.classList.toggle('moving',mechanism.visible);progressPanel.classList.toggle('intaking',mechanism.intaking);progressPanel.classList.toggle('aligning',!!mechanism.aligning);$('lift-status').textContent=mechanism.label;$('lift-height').value=mechanism.value;$('lift-fill').style.width=mechanism.progress*100+'%';
  $('collect-button').disabled=!!replay||!!r.held||!!s.action||!!s.assist||!!r.climb||stopped;$('place-button').disabled=status.reason==='occupied'||!!replay||!r.held||!!s.action||!!r.climb||stopped;
  $('place-button').firstChild.textContent=s.assist&&s.assist.type!=='climb'?'Cancel ':status.defenseShot?'Shoot ':status.manualShip?'Release ':r.held==='cargo'&&status.port?.structure==='ship'?'Shoot ':'Score ';$('hatch-count').textContent=s.scored.hatch;$('cargo-count').textContent=s.scored.cargo;
  const canSwitchClimb=p.climbLevel>=3;
  $('climb-selector').hidden=!canSwitchClimb;
  touchControls.querySelector('[data-touch="KeyC"]').hidden=!canSwitchClimb;
  $('climb-mode-label').textContent=`L${s.climbTarget}`;
  $('climb-mode').setAttribute('aria-label',`Switch climb type, currently L${s.climbTarget}`);
  $('climb-mode').disabled=!!replay||!!r.climb||s.assist?.type==='climb'||stopped||s.buddyArmed||s.buddyRaised;$('climb-button').disabled=!!replay||stopped||s.phase==='sandstorm'||!!r.climb||s.buddyUnloading||!s.buddyArmed&&s.buddyDeployment>.001;
  const currentHabLevel=habLevel(s);
  const climbHint=r.climb?'Climb in progress':currentHabLevel===3&&s.mode==='match'?'L3 parked · drive-off is sandbox only':currentHabLevel>0?`On L${currentHabLevel}`:'';
  $('climb-hint').textContent=climbHint;
  $('climb-panel').hidden=!canSwitchClimb&&!p.buddyCapacity;
  $('climb-panel').querySelector('.climb-options').hidden=!climbHint&&!p.buddyCapacity;$('sandbox-note').hidden=true;
  $('buddy-panel').hidden=!p.buddyCapacity;$('buddy-button').disabled=!!replay||stopped||s.phase==='sandstorm'||!!r.climb||s.buddyRaised||s.buddyUnloading;$('buddy-button').firstChild.textContent=s.buddyArmed?'Unload partners ':'Deploy platforms ';$('buddy-status').textContent=s.buddyRaised?`${s.partners.filter(p=>p.loaded).length} partners supported above L3`:s.buddyUnloading?'Partners driving down ramps…':s.buddyArmed?s.buddyObstructed?'Clear the ramp deployment area':s.buddyDeployment<.999?'Deploying support forks…':`${s.partners.filter(p=>p.loaded).length}/2 aboard · crawl drive · H climbs`:'B: center at front of HAB, face your wall';
  $('reset-session').hidden=online;
  for(const id of ['result-replay','result-save','result-again'])$(id).hidden=online;
  $('result-room').hidden=!online;
  for(const id of ['live-turn-speed','live-acceleration','live-align-time'])$(id).disabled=online;
  if(screen==='results'){
  const result=resultBreakdown(state);$('result-title').textContent=state.matchType==='practice'?'Session complete.':'Match complete.';
  $('result-penalties').textContent='Red +'+(state.rules?.points.red||0)+' · Blue +'+(state.rules?.points.blue||0);
  $('result-score').textContent=result.total;$('result-hatches').textContent=`${result.hatches} · ${result.hatchPoints} pts`;$('result-cargo').textContent=`${result.cargo} · ${result.cargoPoints} pts`;$('result-presets').textContent=`${result.presetCargo} · ${result.presetPoints} pts`;$('result-sandstorm').textContent=result.sandstorm+' pts';$('result-hab').textContent=result.climbLevel?`L${result.climbLevel} · ${result.climbPoints} pts`:'No climb · 0 pts';$('result-buddy').textContent=`${result.buddyCount} · ${result.buddyPoints} pts`;
  $('result-rp-label').textContent=state.matchType==='playoff'?'Playoff · no RP':state.matchType==='practice'?'Sandbox · no RP':'Practice qualification RP';$('result-rp').textContent=result.rp?`${result.rp.total} / 4`:'—';$('result-rp-details').textContent=result.rp?`Result ${result.rp.result} · HAB docking ${result.rp.docking} · Complete rocket ${result.rp.rocket}`:'';$('result-context').textContent=online?`Red ${state.score.red} · Blue ${state.score.blue}`:result.rp?'Singleplayer practice: RP use the displayed alliance scores.':'';
  }
  const endPractice=$('end-practice');
  endPractice.hidden=s.mode!=='sandbox'||!!replay||online&&!multiplayer.canAbort();
  endPractice.textContent=online?'End alliance practice':'End sandbox';
  endPractice.classList.toggle('danger-button',online);

  $('replay-player').hidden=!replay;
  if(replay){$('replay-speed').value=String(replaySpeed);$('replay-slider').value=String(Math.round(replayClock*1000));$('replay-time').value=formatTime(replayClock);$('replay-play').textContent=replayPlaying?'Ⅱ':'▶';$('replay-play').setAttribute('aria-label',replayPlaying?'Pause replay':'Play replay');}
  if(replay)syncDropdown($('replay-speed'));
  updateKeyHints();
}
function applySettings(prefs,persisted){input.clear();playCue('phase',prefs.volume);scene?.resetOverview();updateUI();if(!persisted)toast('Settings applied for this visit; browser storage is unavailable.');}
function updateKeyHints(){
 const names={W:'KeyW',S:'KeyS',A:'KeyA',D:'KeyD',J:'KeyJ',L:'KeyL',E:'KeyE',K:'KeyK',Q:'KeyQ',C:'KeyC',H:'KeyH',B:'KeyB',SHIFT:'ShiftLeft','`':'Backquote',SPACE:'Space',TAB:'Tab'};
 if(lastHintKeys!==settings.get().keys){lastHintKeys=settings.get().keys;
 document.querySelectorAll('kbd').forEach(k=>{if(!k.dataset.control)k.dataset.control=names[k.textContent.trim().toUpperCase()]||'';if(k.dataset.control)k.textContent=keyName(settings.get().keys[k.dataset.control]);});
 document.querySelectorAll('#controls-dialog .controls-list dt').forEach(dt=>{dt.dataset.original??=dt.textContent;dt.textContent=dt.dataset.original==='`'?keyName(settings.get().keys.Backquote):dt.dataset.original==='Shift'?keyName(settings.get().keys.ShiftLeft):dt.dataset.original.replace(/\b(W|A|S|D|J|L|TAB|E|K|Q|C|H|B|SPACE|1|2|3)\b/g,v=>keyName(settings.get().keys[names[v]||'Digit'+v]));});
 for(const [i,k] of ['Digit1','Digit2','Digit3'].entries()){const b=document.querySelector(`[data-level="${i+1}"]`);if(b){b.querySelector('.level-name').textContent='L'+(i+1);b.title='Scoring level '+(i+1)+' · '+keyName(settings.get().keys[k]);b.setAttribute('aria-label','Level '+(i+1)+', '+keyName(settings.get().keys[k]));}}
 }
 for(const id of ['target-hint','buddy-status','climb-hint'])$(id).textContent=$(id).textContent.replace(/\b(Space|Tab|E|Q|H|B)\b/g,v=>keyName(settings.get().keys[names[v.toUpperCase()]]));
 const pairs=['KeyW','KeyS'].map(k=>keyName(settings.get().keys[k])).join('/');$('move-hint').textContent=profileFor(visibleState()).drive==='tank'?pairs+' DRIVE':'CAMERA DRIVE';
}
function readController(recordingDialogOpen){
 let pad=null;try{pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected);}catch{}
 settings.controllerStatus(pad?'Connected: '+pad.id:'No controller detected. Connect it and press a button.');
 const sample=gamepadInput(pad,settings.get()),pressed=new Set(sample.actions);
 const active=screen==='game'&&!pauseActive&&!starting()&&!document.hidden&&!settings.isOpen()&&!$('controls-dialog').open&&!$('exit-dialog').open&&!recordingDialogOpen&&!abortDialog.open;
 if(active)for(const code of pressed)if(!padPrevious.has(code)){if(replay){if(code==='Tab')setCamera(cameras[(cameras.indexOf(cameraMode)+1)%cameras.length]);}else performAction(code);}
 padPrevious=pressed;return active&&!replay?sample:{forward:0,strafe:0,turn:0};
}
function combinedInput(pad){return input.sample(pad,settings.get().precisionSpeed);}
function onlineControlsActive(){return screen==='game'&&!pauseActive&&!starting()&&!document.hidden&&!settings.isOpen()&&!$('controls-dialog').open&&!$('exit-dialog').open&&!abortDialog.open;}
const touchControls=document.createElement('div');touchControls.className='touch-controls';touchControls.hidden=true;touchControls.setAttribute('aria-label','Touch driver controls');
const touchButton=(code,label)=>`<button type="button" data-touch="${code}" aria-label="${label}">${label}</button>`;
touchControls.innerHTML='<div class="touch-pad">'+[['KeyJ','↶'],['KeyW','↑'],['KeyL','↷'],['KeyA','←'],['KeyS','↓'],['KeyD','→']].map(([c,l])=>touchButton(c,l)).join('')+'</div><div class="touch-actions">'+[['KeyE','Intake'],['Space','Score'],['KeyK','Piece'],['KeyQ','Drop'],['KeyH','Climb'],['KeyC','L2/L3'],['Tab','Camera'],['Digit1','Low'],['Digit2','Mid'],['Digit3','High']].map(([c,l])=>touchButton(c,l)).join('')+'</div>';
$('world').append(touchControls);const touchPointers=new Map();
touchControls.addEventListener('pointerdown',e=>{const b=e.target.closest('[data-touch]');if(!b)return;e.preventDefault();b.setPointerCapture(e.pointerId);touchPointers.set(e.pointerId,b.dataset.touch);if(['KeyW','KeyS','KeyA','KeyD','KeyJ','KeyL'].includes(b.dataset.touch))input.down(b.dataset.touch);else performAction(b.dataset.touch);});
function releaseTouch(e){const code=touchPointers.get(e.pointerId);touchPointers.delete(e.pointerId);if(code&&!Array.from(touchPointers.values()).includes(code))input.up(code);}
for(const event of ['pointerup','pointercancel','lostpointercapture'])touchControls.addEventListener(event,releaseTouch);
loadHandling(selectedProfile);
$('preload').value=rememberedSetup.preload;$('starting-level').value=String(rememberedSetup.startingLevel);$('sandstorm-view').value=rememberedSetup.sandstormView;
enhanceDropdowns(document);
refreshPreview();
try{scene=createScene($('viewport'),state);robotPhotos=scene.thumbnails(PROFILES);document.querySelectorAll('[data-photo]').forEach(img=>img.src=robotPhotos[img.dataset.photo]);}catch(error){console.error(error);$('renderer-error').hidden=false;}
updateHangar();updateUI();let previous=performance.now(),lastRenderAt=0,accumulator=0,uiElapsed=0,settleUntil=0;
function frame(now){
  const delta=Math.min((now-previous)/1000,.1);previous=now;if(!document.hidden)pacer.observe(now);
  const recordingDialogOpen=autoExitDialog.open||fullAutoSaveDialog.open||sequenceNameDialog.open;
  const pad=readController(recordingDialogOpen);
  if(online){onlineInput={...combinedInput(pad),referenceHeading:scene?.driveHeading()};multiplayer.wake();accumulator=0;}
  else if(replay){if(replayPlaying&&!settings.isOpen()&&!$('controls-dialog').open){replayClock=Math.min(replay.frames.at(-1).time,replayClock+delta*replaySpeed);while(replayIndex<replay.frames.length-1&&replay.frames[replayIndex+1].time<=replayClock)replayIndex++;if(replayIndex===replay.frames.length-1)replayPlaying=false;}replayVisual=replaySampler(replayIndex,replayClock);accumulator=0;}
  else if(screen==='game'&&!pauseActive&&!autoTest?.run.paused&&!document.hidden&&!$('controls-dialog').open&&!$('exit-dialog').open&&!recordingDialogOpen&&!settings.isOpen()){
    if(countdown.active){accumulator=0;liveView.reset();if(countdown.step(delta)){playCue('phase',settings.get().volume);updateUI();}}
    else{
    accumulator+=delta;
    const command={...combinedInput(pad),referenceHeading:scene?.driveHeading()};
    while(accumulator>=1/60){
      accumulator-=1/60;liveView.capture(state);
      if(autoTest){
        if(!autoTest.run.done)autoTest.run.step(command);
        continue;
      }
      const oldPhase=state.phase;tick(state,command,1/60);
      if(oldPhase!==state.phase)playCue('phase',settings.get().volume);
      if(oldPhase==='sandstorm'&&state.phase!=='sandstorm')cameraMode='follow';
      capture();
      if(state.mode==='finished'){capture(true);setScreen('results');saveCurrentReplay().catch(()=>toast('Replay could not be saved in this browser.'));break;}
    }
    if(state.noticeId!==lastNoticeId){lastNoticeId=state.noticeId;if(state.notice&&autoTest?.mode!=='record')feedback(state.notice);}
    }
  }else {accumulator=0;liveView.reset();}
  if(screen==='game'&&starting())paintCountdown(now);
  const smoothing=screen==='game'&&!replay&&!pauseActive&&!autoTest?.run.paused&&!countdown.active&&!settings.isOpen()&&!$('controls-dialog').open&&!$('exit-dialog').open&&!recordingDialogOpen&&!document.hidden;
  if(online&&queuedServerFrame){networkView.receive(...queuedServerFrame);queuedServerFrame=null;}
  const visual=online?networkView.sample(now,onlineInput,onlineControlsActive()):smoothing?liveView.sample(state,accumulator*60):visibleState();
  if(visualChanged(visual,screen,cameraMode,scene?.revision(),innerWidth,innerHeight))settleUntil=now+550;
  const cap=settings.get().fpsCap;if(!document.hidden&&now<settleUntil&&pacer.due(now,cap)){
    const renderDelta=Math.min(.1,(now-lastRenderAt)/1000||delta);
    scene?.render(visual,{cameraMode,screen,dt:renderDelta,replayView:!!replay,autoPreview:!!autoTest,settings:settings.get(),refreshHz:pacer.refreshHz(),multiplayer:online&&screen==='game'});
    targetIndicator.update(visual,scene?.driveHeading(),renderDelta);lastRenderAt=now;
  }uiElapsed+=delta;if(uiElapsed>.1){updateUI();uiElapsed=0;}requestAnimationFrame(frame);
}requestAnimationFrame(frame);
