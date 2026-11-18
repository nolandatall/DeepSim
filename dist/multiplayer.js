import {PROFILES} from './engine.js';

export function createMultiplayerClient({input,onMatch,onEnd,onConnection}){
  const get=id=>document.getElementById(id);
  const dialog=get('multiplayer-dialog'), entry=get('multiplayer-entry'), lobby=get('multiplayer-lobby');
  const codeField=get('multiplayer-code'), status=get('multiplayer-status'), network=get('multiplayer-network');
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
      queue(){}
    };
  }
  let seat=null,room=null,actions=[],sequence=0,busy=false,timer,failedSince=0,generation=0,commandVersion=0;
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
    get('multiplayer-room-code').textContent=room.code;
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
    start.disabled=busy||!canStart();
  }
  function accept(next){
    if(next.stage==='abandoned'){leave(false);status.textContent='The other player closed the room.';onEnd('The other player closed the room.');return;}
    room=next;
    if(next.state){
      if(dialog.open)dialog.close();
      const disconnected=next.roster.some(player=>player.id!==next.seatId&&!player.connected);
      onConnection(disconnected&&next.stage==='match'?'A player disconnected · match clock running':'');
      onMatch(next);
    }else refreshLobby();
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
    ++commandVersion;
    setBusy(true);
    clearTimeout(timer);
    const current=generation;
    status.textContent='';
    try{
      const next=await request({...seat,...body});
      if(current!==generation){
        if(next.token)request({type:'leave',code:next.code,token:next.token}).catch(()=>{});
        return;
      }
      if(next.token){seat={code:next.code,token:next.token};sequence=0;}
      accept(next);
    }catch(error){if(current===generation)status.textContent=error.message;}
    finally{if(current===generation){setBusy(false);refreshLobby();schedule();}}
  }
  function schedule(delay=room?.stage==='match'?110:550){
    clearTimeout(timer);
    if(seat)timer=setTimeout(sync,delay);
  }
  async function sync(){
    if(!seat||busy)return;
    const current=generation;
    const version=commandVersion;
    const pending=actions.splice(0,8);
    try{
      const next=await request({...seat,type:'sync',seq:++sequence,input:input(),actions:pending});
      if(current!==generation||version!==commandVersion)return;
      if(failedSince)status.textContent='';
      failedSince=0;
      accept(next);
      schedule();
    }catch(error){
      if(current!==generation||version!==commandVersion)return;
      failedSince||=Date.now();
      if(error.status===404||error.status===401||Date.now()-failedSince>15000){
        leave(false);
        onEnd('Connection to the room was lost.');
        status.textContent='Connection to the room was lost.';
      }else{
        onConnection('Reconnecting to room…');
        if(dialog.open)status.textContent='Reconnecting to room…';
        schedule(350);
      }
    }
  }
  function leave(notify=true){
    ++generation;
    clearTimeout(timer);
    const oldSeat=seat;
    actions=[];seat=null;room=null;failedSince=0;
    setBusy(false);refreshLobby();
    if(dialog.open)dialog.close();
    onConnection('');
    if(oldSeat&&notify)request({...oldSeat,type:'leave'}).catch(()=>{});
  }
  get('multiplayer-create').onclick=()=>command({type:'create',profileId:profile.value});
  get('multiplayer-form').onsubmit=event=>{
    event.preventDefault();
    command({type:'join',code:codeField.value,profileId:profile.value});
  };
  const configure=()=>command({type:'configure',alliance:alliance.value,profileId:profile.value});
  alliance.onchange=configure;
  profile.onchange=configure;
  start.onclick=()=>command({type:'start'});
  get('close-multiplayer').onclick=()=>leave();
  get('multiplayer-leave').onclick=()=>leave();
  dialog.addEventListener('cancel',event=>{event.preventDefault();leave();});
  return {open,leave,queue(action){
    if(room?.stage==='match'&&room.countdown===0&&!failedSince&&actions.length<8)actions.push(action);
  }};
}
