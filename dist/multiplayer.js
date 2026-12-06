import {alignReferenceTime} from './handling-presets.js';
import {PROFILES} from './engine.js';
import {createDirectRoom} from './direct-room.js';
import {unpackRoomPorts} from './room-ports.js';
import {unpackRoomPieces} from './room-pieces.js';
import {elevatedLanes,roomLanes,roomOptions,seatRoles} from './room-lineup.js';
import {canStartL2} from './starts.js';
import {createLobbyLineup} from './lobby-lineup.js';
import {createShipSetup} from './ship-setup.js';
import {loadMultiplayerRobot,saveMultiplayerRobot} from './setup-preferences.js';
import {syncDropdown} from './dropdown.js';

const SERVER_POLL_MS=25;
const pollingLanes=['regular','extra','third','fourth','fifth','sixth'];

async function roomJSON(url,options={}){
  // Also support Firefox releases without AbortSignal.timeout.
  const deadline=new AbortController();
  const timer=setTimeout(()=>deadline.abort(),3500);
  try{
    const response=await fetch(url,{...options,signal:deadline.signal,cache:'no-store'});
    return {response,result:await response.json().catch(()=>null)};
  }finally{clearTimeout(timer);}
}

export function createMultiplayerClient({input,onMatch,onLobby,onExit,onEnd,onConnection,onChooseRobot,onEditAuto,bindAutoPresets,robotPhoto}){
  const get=id=>document.getElementById(id);
  const screen=get('multiplayer-screen'), entry=get('multiplayer-entry'), lobby=get('multiplayer-lobby');
  const footer=get('multiplayer-footer'),profilePhoto=get('multiplayer-robot-preview');
  const codeField=get('multiplayer-code'), status=get('multiplayer-status'), network=get('multiplayer-network');
  const directStatus=get('multiplayer-direct-status');
  const title=get('multiplayer-title'),roomCode=get('multiplayer-room-code'),copyCode=get('multiplayer-copy-code');
  const profile=get('multiplayer-profile'), alliance=get('multiplayer-alliance'), start=get('multiplayer-start');
  let seat=null,room=null,actions=[],sequence=0,actionId=0,busy=false,timer,failedSince=0,generation=0;
  const inFlight=Object.fromEntries([...pollingLanes,'urgent'].map(lane=>[lane,null]));
  let lastInput={},lastSentAt=0,lastSuccessAt=0,lastCommandSent=0,lastMailboxAt=0,serverTimer;
  let serverStream,receivingPush=false,nextStreamAt=0,serverRtt=0;
  const ready=get('multiplayer-ready'),facing=get('multiplayer-facing'),shuffle=get('multiplayer-shuffle');
  const randomize=get('multiplayer-randomize'),practice=get('multiplayer-practice'),auto=get('multiplayer-auto');
  const randomizeGroup=get('multiplayer-randomize-teams'),randomizeToggle=get('multiplayer-randomize-toggle');
  const randomizeOptions=get('multiplayer-randomize-options'),randomizeHandling=get('multiplayer-randomize-handling');
  const autoPresetPicker=get('multiplayer-auto-preset');
  const startLevel=get('multiplayer-start-level'),preload=get('multiplayer-preload');
  const cargoPreload=preload.querySelector('[value="cargo"]');
  const optionsButton=get('multiplayer-options'),optionsDialog=get('room-options-dialog'),optionsForm=get('room-options-form');
  const startDialog=get('room-start-dialog'),directory=get('multiplayer-directory');
  const query=new URLSearchParams(location.search);
  let directoryTimer,directoryRequest=0,invite=query.get('room'),publicInvite=query.get('publicRoom');
  let direct,waitingForLinks=false;
  function openDirect(){
    const link=createDirectRoom({signal:(peerId,sdp,forOffer)=>request({...seat,round:room?.round,type:'signal',peerId,sdp,forOffer}),
      controls:()=>({input:input(),commands:actions.slice(0,8)}),
      onFrame(next){
        if(link!==direct||room?.transport!=='direct'||next.round!==room.round)return;
        actions=actions.filter(action=>action.id>next.actionAck);
        accept(next,0,true);
      },onLost(finished){checkDirectRoom(link,finished);}});
    direct=link;
  }
  openDirect();
  const profiles=PROFILES.filter(p=>!p.buddyCapacity);
  const supportsL2=id=>canStartL2(profiles.find(p=>p.id===id)||{});
  let profileId='high-swerve';
  const profileName=id=>profiles.find(p=>p.id===id)?.name||'Robot';
  const profileLabel=get('multiplayer-robot-name');
  const lineup=createLobbyLineup(lobby,{
    list:team=>get('multiplayer-'+team),map:get('multiplayer-field-map'),
    profileName,
    supportsL2,
    move:destination=>command({type:'seat',...destination})
  });
  const shipPresetsPanel=get('room-ship-presets');
  const shipSetup=createShipSetup(shipPresetsPanel,(_presets,changes)=>{
    command({type:'ship-presets',changes});
  },{allianceOnly:true});

  async function request(body){
    const {response,result}=await roomJSON('/api/multiplayer',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    });
    if(!response.ok||!result)throw Object.assign(new Error(result?.error||'The room server could not be reached.'),{status:response.status});
    if(result.state)result.state=unpackRoomPieces(unpackRoomPorts(result.state));
    return result;
  }
  function setBusy(value){
    busy=value;
    shipSetup.setBusy(value);
    autoPresetPicker.inert=value;
    for(const control of [get('multiplayer-create'),get('multiplayer-join'),profile,alliance,start,ready,facing,startLevel,preload,shuffle,randomize,randomizeToggle,randomizeHandling,practice,auto,optionsButton])control.disabled=value;
    if(value)setRandomizeOptions(false);
    for(const control of [alliance,facing,startLevel,preload])syncDropdown(control);
    if(seat&&room)lineup.update(room,value);
    if(!value&&room)start.disabled=!canStart();
  }
  const canStart=()=>room?.stage==='lobby'&&room.host;
  const canAbort=()=>room?.stage==='match'&&room.host;
  function openStart(driver,level){
    const lanes=level===2?elevatedLanes:roomLanes;
    const available=lanes.filter(lane=>!room.roster.some(p=>p.id!==driver.id&&p.alliance===driver.alliance&&p.startingLevel===level&&p.habLane===lane));
    return available.includes(driver.habLane)?driver.habLane:available[0];
  }
  function clearRequests(){for(const lane of Object.keys(inFlight))inFlight[lane]=null;}
  function closeStream(){
    serverStream?.abort();serverStream=null;
    receivingPush=false;
  }
  function resetRound(){
    clearTimeout(timer);
    clearInterval(serverTimer);serverTimer=null;
    closeStream();nextStreamAt=serverRtt=0;
    clearRequests();
    actions=[];sequence=actionId=lastCommandSent=lastMailboxAt=lastSuccessAt=failedSince=0;
    lastInput={};waitingForLinks=false;
    direct.close();openDirect();
  }
  function refreshDirectStatus(options){
    const show=room?.stage==='lobby'&&options.connection!=='server';
    directStatus.hidden=!show;
    if(!show)return;
    const peers=room.roster.filter(player=>player.connected&&player.id!==room.seatId);
    const lines=!direct.supported?['Direct unavailable in this browser']:room.host?
      peers.map(player=>{
        const label=(player.alliance==='red'?'Red':'Blue')+' '+(seatRoles[player.slot]||'driver');
        const state=room.directSeats?.includes(player.id)?direct.linkStatus(player.id):'Direct unavailable';
        return label+' · '+state;
      }):['Host · '+direct.linkStatus('host')];
    const message=lines.length?lines.join(' / '):'Direct · waiting for another driver';
    if(directStatus.textContent!==message)directStatus.textContent=message;
  }
  function refreshLobby(){
    entry.hidden=!!seat;lobby.hidden=footer.hidden=!seat;
    get('multiplayer-room-code-card').hidden=!seat;
    const options=roomOptions(room?.options);
    title.textContent=seat?(options.name==='Deep Space room'?'Match room':options.name):'Multiplayer';
    refreshDirectStatus(options);
    if(!seat||!room)return;
    const privateRoom=options.visibility==='private';
    get('multiplayer-code-value').hidden=copyCode.hidden=!privateRoom;
    const shownCode=privateRoom?room.code:'';
    if(roomCode.textContent!==shownCode)roomCode.textContent=shownCode;
    get('multiplayer-room-details').textContent=options.visibility==='private'?'Private room · code required':'Public room · open join';
    for(const team of ['red','blue']){
      get('multiplayer-'+team+'-count').textContent=room.roster.filter(p=>p.alliance===team&&p.connected).length+'/3 drivers';
    }
    lineup.update(room,busy);
    const own=room.roster.find(player=>player.id===room.seatId);
    if(!own)return;
    shipSetup.render('match',own.alliance,room.shipPresets);
    profileId=own.profileId;
    const name=profileName(profileId);
    if(profileLabel.textContent!==name)profileLabel.textContent=name;
    const photo=robotPhoto(profileId);
    profilePhoto.hidden=!photo;
    if(photo&&profilePhoto.getAttribute('src')!==photo)profilePhoto.src=photo;
    if(alliance.value!==own.alliance)alliance.value=own.alliance;
    get('multiplayer-alliance-choice').hidden=!room.host;
    get('multiplayer-level-choice').hidden=!supportsL2(own.profileId);
    const level=String(own.startingLevel||1),level2Full=openStart(own,2)===undefined;
    if(startLevel.value!==level)startLevel.value=level;
    if(startLevel.options[1].disabled!==level2Full)startLevel.options[1].disabled=level2Full;
    const hatchOnly=profiles.some(p=>p.id===own.profileId&&p.hatchOnly);
    if(cargoPreload.disabled!==hatchOnly)cargoPreload.disabled=hatchOnly;
    if(preload.value!==own.preload)preload.value=own.preload;
    get('room-seat-hint').textContent=room.host
      ?'Drag drivers to seats or HAB starts, or select a driver and a start.'
      :'Drag your robot or select an open start on your side.';
    facing.value=own.facing||'field';
    ready.textContent=own.ready?'Ready ✓':'Ready';
    ready.setAttribute('aria-pressed',String(own.ready));
    for(const option of alliance.options)option.disabled=option.value!==own.alliance
      &&room.roster.filter(p=>p.alliance===option.value).length>=3;
    for(const control of [alliance,facing,startLevel,preload])syncDropdown(control);
    const readyCount=room.roster.filter(p=>p.connected&&p.ready).length;
    const connected=room.roster.filter(p=>p.connected).length;
    get('multiplayer-start-note').textContent=readyCount+'/'+connected+' ready · '+(room.host?'You can start with any lineup.':'Waiting for the host.');
    refreshAutoPresets();
    const handling=get('multiplayer-handling'),tuning=own.handling;
    handling.hidden=!tuning;
    if(tuning)handling.textContent=`${tuning.massKg} kg · Drive ${Math.round(tuning.speedScale*100)}% · Turn ${Math.round(tuning.turnScale*100)}% · Auto-align ${(tuning.alignTimeScale*alignReferenceTime(profiles.find(p=>p.id===own.profileId))).toFixed(2)} s / 1 m · ${tuning.acceleration.toFixed(1)} m/s²`;
    start.hidden=shuffle.hidden=randomizeGroup.hidden=practice.hidden=optionsButton.hidden=!room.host;
    start.disabled=busy||!canStart();
  }
  async function streamServer(){
    const stream=serverStream=new AbortController();
    let watchdog;
    const expectFrame=delay=>{
      clearTimeout(watchdog);
      watchdog=setTimeout(()=>stream.abort(),delay);
    };
    const receive=next=>{
      if(stream!==serverStream)return;
      if(next.state)next.state=unpackRoomPieces(unpackRoomPorts(next.state));
      actions=actions.filter(action=>action.id>(next.actionAck||0));
      lastSuccessAt=performance.now();
      failedSince=0;
      accept(next,serverRtt);
    };
    try{
      expectFrame(2500);
      const response=await fetch('/api/multiplayer',{
        method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
        body:JSON.stringify({...seat,round:room.round,type:'stream',compactPieces:true}),signal:stream.signal
      });
      if(!response.ok)return;
      if(response.headers.get('Content-Type')!=='application/x-ndjson'){
        receive(await response.json());
        return;
      }
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending='';
      while(stream===serverStream&&!stream.signal.aborted){
        const {done,value}=await reader.read();
        if(done)break;
        pending+=value;
        const frames=pending.split('\n');
        pending=frames.pop();
        for(const line of frames){
          if(!line)continue;
          expectFrame(1500);
          receivingPush=true;
          receive(JSON.parse(line));
          if(stream!==serverStream)break;
        }
      }
    }catch{
      // Polling resumes if a proxy buffers the stream or the connection drops.
    }finally{
      clearTimeout(watchdog);
      stream.abort();
      if(stream===serverStream){
        closeStream();
        nextStreamAt=performance.now()+3000;
      }
    }
  }
  function accept(next,rtt=0,fromDirect=false){
    const previous=room,roundChanged=previous&&next.round!==previous.round;
    if(previous&&next.round<previous.round)return;
    if(!fromDirect&&previous?.transport==='direct'&&!roundChanged&&next.stage!=='abandoned')return;
    if(!fromDirect&&previous?.transport!=='direct'&&previous?.revision>next.revision)return;
    if(next.stage==='abandoned'){leave(false);status.textContent='The other player closed the room.';onEnd('The other player closed the room.');return;}
    if(next.unchanged)next.state=previous?.state;
    const sameFrame=!roundChanged&&previous?.state&&previous.revision===next.revision&&previous.countdown===next.countdown;
    if(roundChanged)resetRound();
    if(next.state&&!fromDirect&&previous?.stage==='lobby')direct.close();
    room=next;
    if(next.transport==='server'&&next.stage==='match'&&!serverTimer){
      clearTimeout(timer);
      serverTimer=setInterval(()=>{
        if(room?.push&&!serverStream&&performance.now()>=nextStreamAt)streamServer();
        const lane=pollingLanes.find(key=>!inFlight[key]);
        if(lane)sync(lane);
      },SERVER_POLL_MS);
    }
    if(next.stage==='finished'&&serverTimer){clearInterval(serverTimer);serverTimer=null;closeStream();}
    if(next.transport==='direct'&&!fromDirect){
      clearTimeout(timer);
      direct.start(next);
      return;
    }
    if(next.state){
      const disconnected=next.roster.some(player=>player.id!==next.seatId&&!player.connected);
      onConnection(disconnected&&next.stage==='match'?'A player disconnected · match clock running':fromDirect?'Direct connection':receivingPush?'Live server connection':'Server connection');
      if(!sameFrame)onMatch(next,rtt);
    }else{
      direct.pollLobby(next);refreshLobby();
      if(roundChanged){
        status.textContent=previous?.practice?'Alliance practice ended.':previous?.stage==='finished'?'Back in the match room.':'The host aborted the match.';
        onConnection('');
        onLobby();
        schedule();
      }else if(previous?.stage!=='lobby')title.focus();
    }
  }
  async function checkDirectRoom(link,finished){
    try{
      const next=await request({...seat,type:'sync'});
      if(link!==direct)return;
      if(next.round!==room.round||next.stage==='abandoned'){accept(next);return;}
    }catch{/* The direct link can drop while the room server is unreachable. */}
    if(link===direct&&!finished){leave();onEnd('The direct link to the match closed.');}
  }
  async function loadDirectory(){
    clearTimeout(directoryTimer);
    if(seat||screen.hidden)return;
    const current=generation,requestId=++directoryRequest;
    try{
      const {response,result}=await roomJSON('/api/multiplayer?rooms=1');
      if(!response.ok||!Array.isArray(result?.rooms))throw Error();
      const {rooms}=result;
      if(current!==generation||requestId!==directoryRequest||seat)return;
      network.textContent=rooms.length?'':'No rooms are open right now.';
      if(directory.dataset.rooms!==JSON.stringify(rooms)){
        directory.dataset.rooms=JSON.stringify(rooms);
        directory.replaceChildren(...rooms.map(item=>{
          const row=document.createElement('li'),name=document.createElement('strong'),detail=document.createElement('span'),button=document.createElement('button');
          name.className='room-list-name';name.textContent=item.name;
          detail.className='room-list-detail';
          detail.textContent=(item.visibility==='private'?'Private':'Public')+' · '+(item.counts.red+item.counts.blue)+'/6';
          if(item.visibility==='private'){
            const lock=document.createElement('span');lock.className='room-lock';lock.setAttribute('aria-hidden','true');
            detail.prepend(lock);
          }
          button.type='button';button.className='secondary-button';
          button.textContent=item.visibility==='private'?'Enter code':item.counts.red+item.counts.blue>=6?'Full':'Join';
          button.disabled=button.textContent==='Full';
          button.onclick=()=>item.visibility==='private'?codeField.focus():command({type:'join-public',id:item.id,profileId});
          row.append(name,detail,button);
          return row;
        }));
      }
    }catch{
      if(current===generation&&requestId===directoryRequest&&!seat)network.textContent='The room server is temporarily unavailable. Try again shortly.';
    }finally{
      if(current===generation&&requestId===directoryRequest&&!seat&&!screen.hidden)directoryTimer=setTimeout(loadDirectory,1500);
    }
  }
  function open(defaultProfile){
    if(seat){refreshLobby();return;}
    profileId=loadMultiplayerRobot(profiles,defaultProfile??profileId);
    refreshLobby();
    if(/^[a-fA-F0-9]{10}$/.test(invite||'')){codeField.value=invite.toUpperCase();codeField.focus();}
    else title.focus();
    invite=null;
    status.textContent='';
    if(/^[a-fA-F0-9]{16}$/.test(publicInvite||'')){
      const id=publicInvite;publicInvite=null;
      command({type:'join-public',id,profileId}).then(joined=>{if(!joined)loadDirectory();});
      return;
    }
    loadDirectory();
  }
  async function command(body,onError){
    if(busy)return false;
    clearRequests();
    setBusy(true);
    clearTimeout(timer);
    const current=generation;
    status.textContent='';
    try{
      const next=await request({...seat,round:room?.round,direct:direct.supported,server:true,...body});
      if(current!==generation){
        if(next.token)request({type:'leave',code:next.code,token:next.token}).catch(()=>{});
        return false;
      }
      if(next.token){
        seat={code:next.code,token:next.token};sequence=actionId=lastCommandSent=lastMailboxAt=0;
        shipPresetsPanel.open=true;
        clearTimeout(directoryTimer);
      }
      accept(next);
      return true;
    }catch(error){
      if(current===generation){if(onError)onError(error.message);else status.textContent=error.message;}
      return false;
    }finally{if(current===generation){setBusy(false);refreshLobby();schedule();}}
  }
  function schedule(delay=room?.stage==='match'?Math.max(0,90+Math.random()*25-(performance.now()-lastSentAt)):room?.directSeats?290:550){
    clearTimeout(timer);
    if(seat&&!room?.transport)timer=setTimeout(sync,delay);
  }
  async function sync(lane='regular',driveEdge=false){
    if(!seat||busy||inFlight[lane])return;
    const sentAt=performance.now();
    const currentInput=input(),server=room?.transport==='server';
    const commands=actions.slice(0,8);
    let body={...seat,round:room?.round,type:'server-sync',compactPorts:true,compactPieces:true,knownRevision:room?.state?room.revision:undefined};
    if(receivingPush)body.mailboxOnly=true;
    if(!server||driveEdge||commands.length||sentAt-lastMailboxAt>=210||steeringChanged(currentInput,lastInput,.07)){
      lastInput=currentInput;
      lastMailboxAt=sentAt;
      lastCommandSent=Math.max(lastCommandSent,commands.at(-1)?.id||0);
      const packet={seq:++sequence,input:lastInput,commands};
      body=server?{...body,packet}:{...seat,round:room?.round,type:'sync',...packet,driveEdge};
    }else if(receivingPush)return;
    const current=inFlight[lane]=Symbol();
    lastSentAt=sentAt;
    let retry;
    try{
      const next=await request(body);
      if(current!==inFlight[lane])return;
      lastSuccessAt=performance.now();
      if(server)serverRtt=lastSuccessAt-sentAt;
      if(next.queued)return;
      actions=actions.filter(action=>action.id>(next.actionAck||0));
      if(failedSince)status.textContent='';
      failedSince=0;
      accept(next,lastSuccessAt-sentAt);
    }catch(error){
      if(current!==inFlight[lane]||lane==='urgent'||sentAt<lastSuccessAt)return;
      failedSince||=Date.now();
      if(error.status===404||error.status===401||Date.now()-failedSince>15000){
        leave(false);
        onEnd('Connection to the room was lost.');
        status.textContent='Connection to the room was lost.';
      }else{
        onConnection('Reconnecting to room…');
        if(!screen.hidden)status.textContent='Reconnecting to room…';
        retry=error.status===409?100:350;
      }
    }finally{
      if(current===inFlight[lane]){
        inFlight[lane]=null;
        if(lane==='regular')schedule(retry);
        if(actions.at(-1)?.id>lastCommandSent)dispatch();
      }
    }
  }
  function dispatch(driveEdge=false){
    if(!live()||busy)return;
    if(room.transport==='direct'){lastInput=input();direct.sendInput();return;}
    if(!inFlight.regular){clearTimeout(timer);sync('regular',driveEdge);}
    else if(!inFlight.urgent)sync('urgent',driveEdge);
  }
  function leave(notify=true){
    ++generation;
    clearTimeout(directoryTimer);
    optionsDialog.close();startDialog.close();
    const oldSeat=seat;
    seat=null;room=null;
    resetRound();
    setBusy(false);refreshLobby();
    onConnection('');
    if(oldSeat&&notify){
      const current=generation;
      const departure={...oldSeat,type:'leave'};
      request(departure).catch(error=>{
        if(error.status!==401&&error.status!==404)return request(departure);
      }).catch(()=>{}).finally(()=>{
        if(current===generation&&!seat&&!screen.hidden)void loadDirectory();
      });
    }
  }
  get('multiplayer-create').onclick=()=>command({type:'create',profileId,options:{
    name:get('multiplayer-name').value,visibility:get('multiplayer-create-access').value
  }});
  get('multiplayer-refresh').onclick=loadDirectory;
  get('multiplayer-copy-link').onclick=async()=>{
    if(!seat)return;
    const current=generation,url=new URL(location.pathname,location.origin);
    if(room.publicId)url.searchParams.set('publicRoom',room.publicId);
    else url.searchParams.set('room',seat.code);
    try{
      await navigator.clipboard.writeText(url.href);
      if(current===generation)status.textContent='Invite link copied.';
    }catch{
      if(current===generation)status.textContent=room?.publicId?'Players can join this room from the room browser.':'Use Copy code to share this room.';
    }
  };
  if(copyCode)copyCode.onclick=async()=>{
    const code=room?.code,current=generation;
    if(!code||room.options?.visibility==='public')return;
    let copied=false;
    try{
      await navigator.clipboard.writeText(code);
      copied=true;
    }catch{
      if(current!==generation)return;
      // Clipboard API access can be unavailable on an HTTP LAN address.
      window.getSelection()?.selectAllChildren(roomCode);
      try{copied=document.execCommand?.('copy');}catch{/* Leave the code selected for manual copying. */}
    }
    if(current===generation)status.textContent=copied?'Room code copied.':'Room code selected. Use your browser’s Copy command.';
  };
  get('multiplayer-form').onsubmit=event=>{
    event.preventDefault();
    command({type:'join',code:codeField.value,profileId});
  };
  alliance.onchange=()=>command({type:'configure',alliance:alliance.value,profileId});
  profile.onclick=()=>{if(room?.stage==='lobby')onChooseRobot(profileId,room.alliance);};
  facing.onchange=()=>{
    const own=room?.roster.find(p=>p.id===room.seatId);
    if(own)command({type:'seat',playerId:own.id,alliance:own.alliance,slot:own.habLane,startingLevel:own.startingLevel,facing:facing.value});
  };
  startLevel.onchange=()=>{
    const own=room?.roster.find(p=>p.id===room.seatId),level=Number(startLevel.value);
    if(!own)return;
    const slot=openStart(own,level);
    if(slot!==undefined)command({type:'seat',playerId:own.id,alliance:own.alliance,slot,startingLevel:level});
  };
  preload.onchange=()=>command({type:'preload',preload:preload.value});
  ready.onclick=()=>command({type:'ready',ready:ready.getAttribute('aria-pressed')!=='true'});
  shuffle.onclick=()=>command({type:'shuffle'});
  randomize.onclick=()=>command({type:'randomize'});
  function setRandomizeOptions(open){
    randomizeOptions.hidden=!open;
    randomizeToggle.setAttribute('aria-expanded',String(open));
  }
  randomizeToggle.onclick=()=>setRandomizeOptions(randomizeOptions.hidden);
  randomizeHandling.onclick=async()=>{
    if(await command({type:'randomize',advancedHandling:true})&&!randomizeToggle.disabled)randomizeToggle.focus({preventScroll:true});
  };
  randomizeGroup.addEventListener('focusout',event=>{
    if(!randomizeGroup.contains(event.relatedTarget))setRandomizeOptions(false);
  });
  randomizeGroup.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||randomizeOptions.hidden)return;
    event.preventDefault();setRandomizeOptions(false);randomizeToggle.focus();
  });
  document.addEventListener('pointerdown',event=>{
    if(!randomizeOptions.hidden&&!randomizeGroup.contains(event.target))setRandomizeOptions(false);
  });
  practice.onclick=()=>command({type:'practice'});
  const ownPlayer=()=>room?.roster.find(p=>p.id===room.seatId);
  const applyAuto=steps=>command({type:'auto-plan',steps});
  const refreshAutoPresets=bindAutoPresets(autoPresetPicker,()=>ownPlayer()?.autoPlan||[],applyAuto,openAuto);
  function openAuto(mode,targetName,onBack){
    const player=ownPlayer();
    if(!player)return;
    const steps=mode==='add'?[]:player.autoPlan||[],presetName=autoPresetPicker.dataset.selectedPreset;
    onEditAuto(player,{...room.options,shipPresets:room.shipPresets},steps,applyAuto,presetName,mode,targetName,onBack);
  }
  auto.onclick=()=>openAuto('add');
  optionsButton.onclick=()=>{
    for(const [name,value] of Object.entries(roomOptions(room?.options))){
      const control=optionsForm.elements.namedItem(name);
      if(control){control.value=value;syncDropdown(control);}
    }
    get('room-options-error').hidden=true;
    optionsDialog.showModal();
  };
  optionsForm.onsubmit=async event=>{
    event.preventDefault();
    const error=get('room-options-error'),submit=optionsForm.querySelector('[type="submit"]');
    error.hidden=true;submit.disabled=true;
    try{
      if(await command({type:'room-options',options:Object.fromEntries(new FormData(optionsForm))},message=>{
        error.textContent=message;error.hidden=false;
      }))optionsDialog.close();
    }finally{submit.disabled=false;}
  };
  get('cancel-room-options').onclick=()=>optionsDialog.close();
  get('wait-for-room').onclick=()=>startDialog.close();
  start.onclick=()=>beginMatch(false);
  get('force-room-start').onclick=()=>{startDialog.close();beginMatch(true);};
  async function beginMatch(force){
    if(waitingForLinks||!canStart())return;
    const current=generation;
    waitingForLinks=true;
    try{
      // A guest can finish joining before the host's next lobby poll.
      try{
        const latest=await request({...seat,type:'sync'});
        if(current===generation)accept(latest);
      }catch{ /* The server still checks readiness before starting. */ }
      if(current!==generation||!canStart())return;
      const unready=room.roster.filter(p=>p.id!==room.seatId&&p.connected&&!p.ready).length;
      if(unready&&!force){
        get('room-start-note').textContent=unready===1?'One driver is still getting ready.':unready+' drivers are still getting ready.';
        startDialog.showModal();
        return;
      }
      const useServer=room.options?.connection==='server';
      const directOnly=room.options?.connection==='direct';
      if(directOnly)direct.retryFailed(room);
      const deadline=performance.now()+(directOnly?14000:6000);
      let peers=direct.readyPeers();
      while(current===generation&&canStart()&&!useServer&&direct.supported&&room.directSeats&&
        room.roster.some(player=>player.id!==room.seatId&&player.connected&&room.directSeats.includes(player.id)&&!peers.includes(player.id))&&performance.now()<deadline){
        status.textContent='Opening direct connections…';
        await new Promise(resolve=>setTimeout(resolve,120));
        peers=direct.readyPeers();
      }
      if(current===generation&&canStart())await command({type:'start',useServer,requireReady:!force,directPeers:direct.supported?peers:undefined});
    }finally{if(current===generation)waitingForLinks=false;}
  }
  get('close-multiplayer').onclick=onExit;
  function leaveRoom(){leave();open(profileId);}
  get('multiplayer-leave').onclick=leaveRoom;
  const live=()=>room?.stage==='match'&&room.countdown===0&&!failedSince;
  const steeringChanged=(a,b,threshold)=>['forward','strafe','turn','referenceHeading'].some(key=>{
    if(key==='referenceHeading'&&!a.forward&&!a.strafe)return false;
    return Math.abs((a[key]||0)-(b[key]||0))>threshold;
  });
  return {open,leave,leaveRoom,inRoom:()=>!!seat,canAbort,returnRoom:onError=>command({type:'return-room'},onError),
  async chooseRobot(id,onError){
    if(room?.stage!=='lobby'||!profiles.some(p=>p.id===id))return false;
    if(id!==profileId&&!await command({type:'configure',profileId:id},onError))return false;
    saveMultiplayerRobot(id);
    return true;
  },async abortMatch(){
    if(!canAbort()||busy)return;
    const current=generation;
    setBusy(true);
    try{
      const next=await request({...seat,type:'abort',round:room.round,directPeers:direct.readyPeers()});
      if(current===generation)accept(next);
    }finally{if(current===generation){setBusy(false);refreshLobby();}}
  },wake(){
    if(!live()||busy)return;
    const command=input();
    if(steeringChanged(command,lastInput,.08))dispatch(true);
  },queue(action){
    if(!live()||actions.length>=8)return;
    const id=++actionId;
    actions.push({id,action});
    dispatch();
    return id;
  }};
}
