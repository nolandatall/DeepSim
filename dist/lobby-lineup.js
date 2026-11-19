import {alliances,roomLanes} from './room-lineup.js';

const labelFor={red:'Red',blue:'Blue'};

export function createLobbyLineup(root,{list,map,profileName,move}){
  const nodes=[];
  const dragPreview=document.createElement('div');
  dragPreview.className='room-drag-preview';
  dragPreview.hidden=true;
  dragPreview.setAttribute('aria-hidden','true');
  root.append(dragPreview);
  let latest,selected,drag,ignoreClick=false,hover;
  for(const team of alliances)for(const slot of roomLanes){
    const row=document.createElement('li'),card=document.createElement('button'),marker=document.createElement('button');
    card.className='driver-slot';marker.className='room-marker';
    const name=document.createElement('span'),tags=document.createElement('span');
    tags.className='driver-tags';
    card.append(name,tags);row.append(card);list(team).append(row);map.append(marker);
    marker.style.left=team==='red'?'10.75%':'89.25%';
    marker.style.top=[36.6,50,63.4][slot]+'%';
    for(const node of [card,marker]){
      node.type='button';
      Object.assign(node.dataset,{roomSlot:'',seatTeam:team,seatIndex:String(slot)});
    }
    nodes.push({team,slot,card,marker,row,name,tags});
  }
  function update(room,busy){
    latest=room;
    if(!room)return;
    if(!room.roster.some(p=>p.id===selected&&(room.host||p.id===room.seatId)))selected=room.seatId;
    for(const {team,slot,card,marker,row,name,tags} of nodes){
      const p=room.roster.find(p=>p.alliance===team&&p.slot===slot);
      const text=p?profileName(p.profileId):'Open seat';
      const detail=p?[p.id===room.seatId&&'You',p.id===room.hostId&&'Host',p.connected?(p.ready?'Ready':''):'Disconnected'].filter(Boolean).join(' · '):'';
      if(name.textContent!==text)name.textContent=text;
      if(tags.textContent!==detail)tags.textContent=detail;
      row.classList.toggle('open-seat',!p);marker.classList.toggle('occupied',!!p);
      const direction=p?((team==='red')!==(p.facing==='wall')?'→':'←'):'';
      if(marker.textContent!==direction)marker.textContent=direction;
      for(const node of [card,marker]){
        node.disabled=busy||!!p&&!room.host&&p.id!==room.seatId;
        node.dataset.player=p?.id??'';
        node.dataset.roomDrag=String(!!p&&!node.disabled);
        node.dataset.seatSelected=String(!!p&&selected===p.id);
        node.setAttribute('aria-label',labelFor[team]+' HAB lane '+(slot+1)+', '+text+(detail?', '+detail:''));
        node.setAttribute('aria-pressed',node.dataset.seatSelected);
      }
    }
  }
  function destination(node){
    return {alliance:node.dataset.seatTeam,slot:Number(node.dataset.seatIndex)};
  }
  const closest=target=>target?.closest('[data-room-slot]');
  root.addEventListener('click',event=>{
    if(ignoreClick)return;
    const node=closest(event.target);
    if(!node||node.disabled||!latest)return;
    if(node.dataset.player){selected=node.dataset.player;update(latest,false);}
    else move({playerId:selected,...destination(node)});
  });
  root.addEventListener('pointerdown',event=>{
    const node=closest(event.target);
    if(!node||node.dataset.roomDrag!=='true'||event.button!==0||drag)return;
    drag={pointerId:event.pointerId,playerId:node.dataset.player,x:event.clientX,y:event.clientY,active:false};
  });
  root.addEventListener('pointermove',event=>{
    if(drag?.pointerId!==event.pointerId)return;
    if(!drag.active&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<7)return;
    if(!drag.active){
      drag.active=true;root.setPointerCapture(event.pointerId);
      const player=latest.roster.find(p=>p.id===drag.playerId);
      dragPreview.textContent=profileName(player?.profileId);
      dragPreview.hidden=false;
    }
    dragPreview.style.left=event.clientX+'px';dragPreview.style.top=event.clientY+'px';
    const node=closest(document.elementFromPoint(event.clientX,event.clientY));
    hover?.classList.remove('room-seat-target');
    hover=node&&!node.disabled?node:null;
    hover?.classList.add('room-seat-target');
  });
  function finish(event,commit){
    if(!drag||drag.pointerId!==event.pointerId)return;
    if(drag.active){
      ignoreClick=true;
      setTimeout(()=>ignoreClick=false,0);
      if(commit&&hover)move({playerId:drag.playerId,...destination(hover)});
    }
    hover?.classList.remove('room-seat-target');
    dragPreview.hidden=true;
    drag=hover=null;
  }
  root.addEventListener('pointerup',event=>finish(event,true));
  root.addEventListener('pointercancel',event=>finish(event,false));
  root.addEventListener('pointerleave',event=>{if(drag&&!drag.active)finish(event,false);});
  return {update};
}
