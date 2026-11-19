import {PROFILES} from './engine.js';
import {createDirectRoom} from './direct-room.js';

const SERVER_POLL_MS=33;
const pollingLanes=['regular','extra','third'];

export function createMultiplayerClient({input,onMatch,onEnd,onConnection}){
  const get=id=>document.getElementById(id);
  const dialog=get('multiplayer-dialog'), entry=get('multiplayer-entry'), lobby=get('multiplayer-lobby');
  const codeField=get('multiplayer-code'), status=get('multiplayer-status'), network=get('multiplayer-network');
  const roomCode=get('multiplayer-room-code'), copyCode=get('multiplayer-copy-code');
  const profile=get('multiplayer-profile'), alliance=get('multiplayer-alliance'), start=get('multiplayer-start');
  // Older cached entry pages can still request this module during a rollout.
  if(!profile||!alliance){
    get('close-multiplayer').onclick=()=>dialog.close();
    return {
      open(){
        const note=dialog.querySelector('p');
        if(note)note.textContent='Reload DeepSim to open the new multiplayer lobby.';
        dialog.showModal();
      },
      leave(){dialog.close();},
      queue(){},
      wake(){}
    };
  }
  let seat=null,room=null,actions=[],sequence=0,actionId=0,busy=false,timer,failedSince=0,generation=0;
  const inFlight={regular:null,extra:null,third:null,urgent:null};
  let lastInput={},lastSentAt=0,lastSuccessAt=0,lastCommandSent=0,lastMailboxAt=0,serverTimer;
  const transport=get('multiplayer-transport');
  let direct,waitingForLinks=false;
  function openDirect(){
    direct=createDirectRoom({signal:(peerId,sdp)=>request({...seat,type:'signal',peerId,sdp}),
      controls:()=>({input:input(),commands:actions.slice(0,8)}),
      onFrame(next){
        if(room?.transport!=='direct')return;
        actions=actions.filter(action=>action.id>next.actionAck);
        accept(next,0,true);
      },onLost(){leave();onEnd('The direct link to the match closed.');}});
  }
  openDirect();
  const profiles=PROFILES.filter(p=>!p.buddyCapacity);
  for(const p of profiles)profile.append(new Option(p.name,p.id));
  profile.value='high-swerve';

  async function request(body){
    const response=await fetch('/api/multiplayer',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
      signal:AbortSignal.timeout(3500),cache:'no-store'
    });
    const result=await response.json().catch(()=>null);
    if(!response.ok||!result)throw Object.assign(new Error(result?.error||'The room server could not be reached.'),{status:response.status});
    return result;
  }
  function setBusy(value){
    busy=value;
    for(const button of [get('multiplayer-create'),get('multiplayer-join'),profile,alliance,start])button.disabled=value;
    if(!value&&room)start.disabled=!canStart();
  }
  const canStart=()=>room?.stage==='lobby'&&room.host;
  function refreshLobby(){
    entry.hidden=!!seat;lobby.hidden=!seat;
    if(!seat||!room)return;
    if(roomCode.textContent!==room.code)roomCode.textContent=room.code;
    get('multiplayer-seat').textContent=(room.alliance==='red'?'Red':'Blue')+(room.host?' · Host':'');
    for(const color of ['red','blue']){
      const list=get('multiplayer-'+color);
      const team=room.roster.filter(player=>player.alliance===color);
      const labels=Array.from({length:3},(_,index)=>{
        const player=team[index];
        if(!player)return 'Open seat';
        const name=profiles.find(p=>p.id===player.profileId)?.name||'Robot';
        return name+(player.id===room.seatId?' · You':'')+(player.connected?'':' · Disconnected');
      });
      if(list.dataset.labels!==JSON.stringify(labels)){
        list.dataset.labels=JSON.stringify(labels);
        list.replaceChildren(...labels.map(label=>{
          const li=document.createElement('li');
          li.textContent=label;
          if(label==='Open seat')li.className='open-seat';
          return li;
        }));
      }
    }
    const own=room.roster.find(player=>player.id===room.seatId);
    profile.value=own.profileId;
    alliance.value=own.alliance;
    for(const option of alliance.options)option.disabled=option.value!==own.alliance
      &&room.roster.filter(p=>p.alliance===option.value).length>=3;
    get('multiplayer-start-note').textContent=room.host?'Start with whoever is here. Teams can be uneven.':'The host can start whenever your group is ready.';
    start.hidden=!room.host;
    if(transport)get('multiplayer-transport-choice').hidden=!room.host;
    start.disabled=busy||!canStart();
  }
  function accept(next,rtt=0,fromDirect=false){
    if(!fromDirect&&room?.transport==='direct'&&next.stage!=='abandoned')return;
    if(!fromDirect&&room?.revision>next.revision)return;
    if(next.stage==='abandoned'){leave(false);status.textContent='The other player closed the room.';onEnd('The other player closed the room.');return;}
    if(next.unchanged)next.state=room?.state;
    const sameFrame=room?.state&&room.revision===next.revision&&room.countdown===next.countdown;
    if(next.state&&!fromDirect&&room?.stage==='lobby')direct.close();
    room=next;
    if(next.transport==='server'&&next.stage==='match'&&!serverTimer){
      clearTimeout(timer);
      serverTimer=setInterval(()=>{
        const lane=pollingLanes.find(key=>!inFlight[key]);
        if(lane)sync(lane);
      },SERVER_POLL_MS);
    }
    if(next.stage==='finished'&&serverTimer){clearInterval(serverTimer);serverTimer=null;}
    if(next.transport==='direct'&&!fromDirect){
      clearTimeout(timer);
      direct.start(next);
      return;
    }
    if(next.state){
      if(dialog.open)dialog.close();
      const disconnected=next.roster.some(player=>player.id!==next.seatId&&!player.connected);
      onConnection(disconnected&&next.stage==='match'?'A player disconnected · match clock running':fromDirect?'Direct connection':'Server connection');
      if(!sameFrame)onMatch(next,rtt);
    }else{direct.pollLobby(next);refreshLobby();}
  }
  async function open(defaultProfile){
    if(profiles.some(p=>p.id===defaultProfile))profile.value=defaultProfile;
    if(!dialog.open)dialog.showModal();
    if(seat){refreshLobby();return;}
    status.textContent='';
    const current=generation;
    try{
      const response=await fetch('/api/multiplayer',{cache:'no-store',signal:AbortSignal.timeout(3500)});
      if(!response.ok||!(await response.json()).available)throw Error();
      if(current!==generation)return;
      network.textContent='Create a private room and share its code. Up to three players can join each alliance.';
    }catch{
      if(current!==generation)return;
      network.textContent='The room server is temporarily unavailable. Try again shortly.';
    }
  }
  async function command(body){
    if(busy)return;
    inFlight.regular=inFlight.extra=inFlight.third=inFlight.urgent=null;
    setBusy(true);
    clearTimeout(timer);
    const current=generation;
    status.textContent='';
    try{
      const next=await request({...seat,direct:direct.supported,server:true,...body});
      if(current!==generation){
        if(next.token)request({type:'leave',code:next.code,token:next.token}).catch(()=>{});
        return;
      }
      if(next.token){seat={code:next.code,token:next.token};sequence=actionId=lastCommandSent=lastMailboxAt=0;if(transport)transport.value='auto';}
      accept(next);
    }catch(error){if(current===generation)status.textContent=error.message;}
    finally{if(current===generation){setBusy(false);refreshLobby();schedule();}}
  }
  function schedule(delay=room?.stage==='match'?Math.max(0,90+Math.random()*25-(performance.now()-lastSentAt)):room?.directSeats?290:550){
    clearTimeout(timer);
    if(seat&&!room?.transport)timer=setTimeout(sync,delay);
  }
  async function sync(lane='regular',driveEdge=false){
    if(!seat||busy||inFlight[lane])return;
    const current=inFlight[lane]=Symbol();
    const sentAt=lastSentAt=performance.now();
    const currentInput=input(),server=room?.transport==='server';
    const commands=actions.slice(0,8);
    let body={...seat,type:'server-sync',knownRevision:room?.state?room.revision:undefined};
    if(!server||driveEdge||commands.length||sentAt-lastMailboxAt>=210||steeringChanged(currentInput,lastInput,.07)){
      lastInput=currentInput;
      lastMailboxAt=sentAt;
      lastCommandSent=Math.max(lastCommandSent,commands.at(-1)?.id||0);
      const packet={seq:++sequence,input:lastInput,commands};
      body=server?{...body,packet}:{...seat,type:'sync',...packet,driveEdge};
    }
    let retry;
    try{
      const next=await request(body);
      if(current!==inFlight[lane])return;
      lastSuccessAt=performance.now();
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
        if(dialog.open)status.textContent='Reconnecting to room…';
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
    inFlight.regular=inFlight.extra=inFlight.third=inFlight.urgent=null;
    clearTimeout(timer);
    clearInterval(serverTimer);serverTimer=null;
    const oldSeat=seat;
    actions=[];seat=null;room=null;failedSince=0;
    waitingForLinks=false;
    direct.close();openDirect();
    setBusy(false);refreshLobby();
    if(dialog.open)dialog.close();
    onConnection('');
    if(oldSeat&&notify)request({...oldSeat,type:'leave'}).catch(()=>{});
  }
  get('multiplayer-create').onclick=()=>command({type:'create',profileId:profile.value});
  if(copyCode)copyCode.onclick=async()=>{
    const code=room?.code,current=generation;
    if(!code)return;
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
    command({type:'join',code:codeField.value,profileId:profile.value});
  };
  const configure=()=>command({type:'configure',alliance:alliance.value,profileId:profile.value});
  alliance.onchange=configure;
  profile.onchange=configure;
  start.onclick=async()=>{
    if(waitingForLinks||!canStart())return;
    const current=generation;
    waitingForLinks=true;
    try{
      const useServer=transport?.value==='server';
      // A guest can finish joining before the host's next lobby poll.
      // Use the current roster before choosing the match transport.
      if(direct.supported&&!useServer){
        try{
          const latest=await request({...seat,type:'sync'});
          if(current===generation)accept(latest);
        }catch{ /* A recent lobby poll can still start the match. */ }
      }
      const deadline=performance.now()+6000;
      let peers=direct.readyPeers();
      while(current===generation&&canStart()&&!useServer&&direct.supported&&room.directSeats&&
        room.roster.some(player=>player.id!==room.seatId&&player.connected&&room.directSeats.includes(player.id)&&!peers.includes(player.id))&&performance.now()<deadline){
        status.textContent='Opening direct connections…';
        await new Promise(resolve=>setTimeout(resolve,120));
        peers=direct.readyPeers();
      }
      if(current===generation&&canStart())await command({type:'start',useServer,directPeers:direct.supported?peers:undefined});
    }finally{if(current===generation)waitingForLinks=false;}
  };
  get('close-multiplayer').onclick=()=>leave();
  get('multiplayer-leave').onclick=()=>leave();
  dialog.addEventListener('cancel',event=>{event.preventDefault();leave();});
  const live=()=>room?.stage==='match'&&room.countdown===0&&!failedSince;
  const steeringChanged=(a,b,threshold)=>['forward','strafe','turn','referenceHeading'].some(key=>{
    if(key==='referenceHeading'&&!a.forward&&!a.strafe)return false;
    return Math.abs((a[key]||0)-(b[key]||0))>threshold;
  });
  return {open,leave,wake(){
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
