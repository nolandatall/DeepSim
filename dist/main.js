import { PROFILES, createState, tick, collect, place, drop, changeLevel, targetStatus, profileFor, snapshot, validateReplay } from './sim.js';
import { createScene } from './scene.js';
const $=id=>document.getElementById(id);
let state=createState(), scene;
let frames=[],lastCaptured=-1,replay=null,replayIndex=0,replayPlaying=false,replayClock=0,liveState=null;
const keys=new Set();
const formatTime=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
let toastTimeout;
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$('toast').hidden=true,4300);}
function capture(force=false){
  if(frames.length>=4500)return;
  if(force||state.elapsed-lastCaptured>=.2){frames.push({time:state.elapsed,state:snapshot(state)});lastCaptured=state.elapsed;}
}
function reset(profileId=state.profileId,alliance=state.alliance,mode='practice'){
  replay=null;replayPlaying=false;keys.clear();
  state=createState(profileId,alliance,Number($('speed').value)/100);state.mode=mode;
  frames=[];lastCaptured=-1;capture(true);$('replay-player').hidden=true;updateUI();
}
for(const p of PROFILES){
  const b=document.createElement('button');b.className='profile-button';b.dataset.profile=p.id;
  b.innerHTML=`<span class="profile-icon" style="color:${p.color}"><span>${p.id==='elevator'?'↟':p.id==='hatch'?'◉':'✣'}</span></span><span><strong>${p.name}</strong><small>${p.drive.toUpperCase()} · ${p.maxLevel===3?'ALL LEVELS':'LOW LEVEL'}</small></span><span class="selected-mark">✓</span>`;
  b.addEventListener('click',()=>{reset(p.id);toast(`${p.name} selected. Field reset for a fresh run.`);});$('profile-list').append(b);
}
const guard=action=>{if(replay){toast('Return to the field to drive or change your setup.');return;}action();capture(true);updateUI();};
$('speed').addEventListener('input',()=>{if(!replay)state.speedScale=Number($('speed').value)/100;updateUI();});
document.querySelectorAll('[data-alliance]').forEach(b=>b.addEventListener('click',()=>{reset(state.profileId,b.dataset.alliance);toast(`Ready on the ${state.alliance} alliance. Your loading stations are at your end wall.`);}));
document.querySelectorAll('[data-piece]').forEach(b=>b.addEventListener('click',()=>guard(()=>{if(b.dataset.piece==='cargo'&&profileFor(state).hatchOnly){toast('Hatch Runner is a hatch-only robot.');return;}state.selectedPiece=b.dataset.piece;})));
document.querySelectorAll('[data-level]').forEach(b=>b.addEventListener('click',()=>guard(()=>changeLevel(state,Number(b.dataset.level)))));
let cameraMode='overview';
function setCamera(mode){cameraMode=mode;scene?.setCamera(mode);updateUI();}
document.querySelectorAll('[data-camera]').forEach(b=>b.addEventListener('click',()=>setCamera(b.dataset.camera)));
$('collect-button').addEventListener('click',()=>guard(()=>toast(collect(state))));
$('place-button').addEventListener('click',()=>guard(()=>toast(place(state))));
$('controls-focus').addEventListener('click',()=>$('viewport').focus());
$('reset').addEventListener('click',()=>{reset();toast('Field reset. Your new practice run is recording.');});
$('start-timed').addEventListener('click',()=>{
  if(replay){exitReplay();}
  if(state.mode==='match'){state.mode='finished';capture(true);toast('Drill ended. Review or save your run below the field.');}
  else{reset(state.profileId,state.alliance,'match');toast('Timed drill started. First 15 seconds: robot camera only.');$('viewport').focus();}
});
function openAbout(){keys.clear();$('about-dialog').showModal();}
$('about-button').addEventListener('click',openAbout);
for(const id of ['close-about','about-done'])$(id).addEventListener('click',()=>$('about-dialog').close());
$('about-dialog').addEventListener('click',e=>{if(e.target===$('about-dialog'))$('about-dialog').close();});
window.addEventListener('keydown',e=>{
  if($('about-dialog').open||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.target.matches('input[type=file]'))return;
  const movement=['KeyW','KeyS','KeyA','KeyD','KeyJ','KeyK'];
  const actions=['Space','KeyE','KeyQ','KeyX','KeyC','Digit1','Digit2','Digit3'];
  if(!movement.includes(e.code)&&!actions.includes(e.code))return;
  e.preventDefault();if(replay)return;keys.add(e.code);if(e.repeat)return;
  if(e.code==='KeyE')toast(collect(state));
  if(e.code==='Space')toast(place(state));
  if(e.code==='KeyX')drop(state);
  if(e.code==='KeyQ')state.selectedPiece=profileFor(state).hatchOnly?'hatch':state.selectedPiece==='hatch'?'cargo':'hatch';
  if(e.code.startsWith('Digit'))changeLevel(state,Number(e.code.at(-1)));
  if(e.code==='KeyC'&&!(state.mode==='match'&&state.elapsed<15))setCamera(['overview','follow','robot'][(['overview','follow','robot'].indexOf(cameraMode)+1)%3]);
  if(actions.includes(e.code))capture(true);
  updateUI();
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',()=>keys.clear());
document.addEventListener('visibilitychange',()=>keys.clear());
function beginReplay(data){
  keys.clear();if(!replay)liveState=state;
  replay=data;replayIndex=0;replayClock=0;replayPlaying=false;$('replay-player').hidden=false;
  $('replay-slider').max=String(data.frames.length-1);$('replay-slider').value='0';updateUI();
  toast('Replay opened. Scrub the timeline or press Play.');
}
function exitReplay(){replay=null;replayPlaying=false;if(liveState)state=liveState;$('replay-player').hidden=true;updateUI();}
$('watch-replay').addEventListener('click',()=>{capture(true);if(frames.length<2){toast('Drive for a moment to record a replay.');return;}beginReplay({format:'deepspacesim-replay-v1',frames:frames.slice()});});
$('exit-replay').addEventListener('click',exitReplay);
$('replay-slider').addEventListener('input',()=>{replayIndex=Number($('replay-slider').value);replayClock=replay.frames[replayIndex].time;updateUI();});
$('replay-play').addEventListener('click',()=>{
  if(replayIndex>=replay.frames.length-1){replayIndex=0;replayClock=0;}
  replayPlaying=!replayPlaying;updateUI();
});
$('export-replay').addEventListener('click',()=>{
  if(!replay)capture(true);
  const data=replay||{format:'deepspacesim-replay-v1',frames};
  if(data.frames.length<2){toast('Drive for a moment before saving your replay.');return;}
  const blob=new Blob([JSON.stringify(data)],{type:'application/json'}),url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=`DeepSpaceSim-${new Date().toISOString().replaceAll(':','-')}.json`;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Replay saved to your downloads. Open it here whenever you want to review it.');
});
$('import-button').addEventListener('click',()=>$('replay-file').click());
$('replay-file').addEventListener('change',async()=>{
  const file=$('replay-file').files[0];if(!file)return;
  try{if(file.size>64*1024*1024)throw Error('Replay file is too large (64 MB maximum).');const data=validateReplay(JSON.parse(await file.text()));beginReplay(data);}
  catch(error){toast(error instanceof SyntaxError?'This file is not a valid replay JSON file.':error.message);}
  $('replay-file').value='';
});
function visibleState(){return replay?replay.frames[replayIndex].state:state;}
function updateUI(){
  const s=visibleState(),p=profileFor(s),r=s.robot,status=targetStatus(s),storm=!replay&&s.mode==='match'&&s.elapsed<15;
  document.querySelectorAll('[data-profile]').forEach(b=>{const selected=b.dataset.profile===s.profileId;b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected));b.querySelector('.selected-mark').style.visibility=selected?'visible':'hidden';b.disabled=!!replay;});
  document.querySelectorAll('[data-alliance]').forEach(b=>{const active=b.dataset.alliance===s.alliance;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));b.disabled=!!replay;});
  $('speed').disabled=!!replay;$('speed-value').value=`${Math.round((replay?s.speedScale:Number($('speed').value)/100)*100)}%`;
  $('profile-description').textContent=p.description;
  $('drive-label').textContent=p.drive.toUpperCase()+' DRIVE';
  $('strafe-label').textContent=p.drive==='swerve'?'Strafe left / right':'Strafe: swerve only';
  $('red-score').textContent=s.score.red;$('blue-score').textContent=s.score.blue;
  $('mode-label').textContent=replay?'SESSION REPLAY':storm?'SANDSTORM':s.mode==='match'?'TIMED DRILL':s.mode==='finished'?'DRILL COMPLETE':'FREE PRACTICE';
  $('timer').textContent=replay?formatTime(replay.frames[replayIndex].time):s.mode==='practice'?'∞':formatTime(Math.max(0,Math.ceil(150-s.elapsed)));
  $('sandstorm-banner').hidden=!storm;
  document.querySelectorAll('[data-camera]').forEach(b=>{const active=b.dataset.camera===(storm?'robot':cameraMode);b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));b.disabled=storm&&b.dataset.camera!=='robot';});
  $('held-label').textContent=r.held==='hatch'?'Hatch panel secured':r.held==='cargo'?'Cargo collected':'Empty intake';
  $('held-detail').textContent=r.held?'Find and face an eligible port':'Ready to collect a game piece';
  $('held-icon').textContent=r.held==='hatch'?'◉':r.held==='cargo'?'●':'○';
  $('held-icon').style.color=r.held==='cargo'?'#f3a34b':r.held==='hatch'?'#e6d37d':'#a4b5c0';
  document.querySelectorAll('[data-piece]').forEach(b=>{const active=b.dataset.piece===s.selectedPiece;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));b.disabled=!!replay||(p.hatchOnly&&b.dataset.piece==='cargo');});
  document.querySelectorAll('[data-level]').forEach(b=>{const active=Number(b.dataset.level)===r.level;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));b.disabled=!!replay||Number(b.dataset.level)>p.maxLevel;});
  $('level-readout').textContent='LEVEL '+r.level;$('target-hint').textContent=status.message;
  $('target-distance').textContent=status.port?`${status.distance.toFixed(1)} M`:'';
  $('target-card').classList.toggle('ready',status.ready&&!replay);
  $('collect-button').disabled=!!replay||!!r.held||s.mode==='finished';
  $('place-button').disabled=!!replay||!status.ready||s.mode==='finished';
  $('hatch-count').textContent=s.scored.hatch;$('cargo-count').textContent=s.scored.cargo;$('points-count').textContent=s.score[s.alliance];
  $('start-timed').innerHTML=s.mode==='match'&&!replay?'End drill <span>■</span>':'Start timed drill <span>→</span>';
  $('session-description').textContent=s.mode==='finished'?'Drill complete. Review your decisions or reset for another approach.':'Find your loading station. Collect a hatch. Secure an empty port.';
  $('replay-status').textContent=replay?'Reviewing saved positions':frames.length>=4500?'Recording buffer full · save and reset':s.mode==='finished'?'Run ready to review':'Recording your practice';
  $('watch-replay').disabled=!!replay;
  if(replay){$('replay-slider').value=String(replayIndex);$('replay-time').value=formatTime(replay.frames[replayIndex].time);$('replay-play').textContent=replayPlaying?'Ⅱ':'▶';$('replay-play').setAttribute('aria-label',replayPlaying?'Pause replay':'Play replay');}
}
try{scene=createScene($('viewport'),state);}catch(error){console.error(error);$('renderer-error').hidden=false;}
capture(true);updateUI();
let previous=performance.now(),accumulator=0,uiElapsed=0;
function frame(now){
  const delta=Math.min((now-previous)/1000,.1);previous=now;
  if(replay){
    if(replayPlaying){replayClock+=delta;while(replayIndex<replay.frames.length-1&&replay.frames[replayIndex+1].time<=replayClock)replayIndex++;if(replayIndex===replay.frames.length-1)replayPlaying=false;}
    accumulator=0;
  }else if(!$('about-dialog').open&&!document.hidden){
    accumulator+=delta;
    while(accumulator>=1/60){tick(state,{forward:Number(keys.has('KeyW'))-Number(keys.has('KeyS')),strafe:Number(keys.has('KeyA'))-Number(keys.has('KeyD')),turn:Number(keys.has('KeyJ'))-Number(keys.has('KeyK'))},1/60);accumulator-=1/60;capture();}
  }
  const s=visibleState();scene?.render(s,!replay&&s.mode==='match'&&s.elapsed<15);
  uiElapsed+=delta;if(uiElapsed>.1){updateUI();uiElapsed=0;}
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
