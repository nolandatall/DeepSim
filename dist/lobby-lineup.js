import {alliances,elevatedLanes,roomLanes,seatRoles} from './room-lineup.js';
import {fieldDepotMarkup} from './start-picker.js';

const labelFor={red:'Red',blue:'Blue'};

export function createLobbyLineup(root,{list,map,profileName,supportsL2,move}){
  const nodes=[];
  const scale=199/8.23;
  map.querySelector('svg').insertAdjacentHTML('beforeend',fieldDepotMarkup(({x,z})=>[200+x*scale,100+z*scale],scale));
  const dragPreview=document.createElement('div');
  dragPreview.className='room-drag-preview';
  dragPreview.hidden=true;
  dragPreview.setAttribute('aria-hidden','true');
  root.append(dragPreview);
  let latest,selected,drag,ignoreClick=false,hover;
  function addSlot(team,slot,level){
    const button=document.createElement('button');
    button.type='button';
    Object.assign(button.dataset,{roomSlot:'',seatTeam:team,seatIndex:String(slot)});
    const item={team,slot,level,button};
    if(level){
      button.className='room-marker';
      button.dataset.level=String(level);
      const horizontal=level===2?4.25:10.75;
      button.style.left=(team==='red'?horizontal:100-horizontal)+'%';
      button.style.top=[36.6,50,63.4][slot]+'%';
      map.append(button);
    }else{
      const row=document.createElement('li'),driverLabel=document.createElement('span'),role=document.createElement('small'),name=document.createElement('span'),tags=document.createElement('span');
      role.className='driver-role';role.textContent=seatRoles[slot];
      button.className='driver-slot';tags.className='driver-tags';
      driverLabel.append(role,name);button.append(driverLabel,tags);row.append(button);list(team).append(row);
      Object.assign(item,{row,name,tags});
    }
    nodes.push(item);
  }
  for(const team of alliances){
    for(const slot of roomLanes){addSlot(team,slot);addSlot(team,slot,1);}
    for(const slot of elevatedLanes)addSlot(team,slot,2);
  }
  function update(room,busy){
    latest=room;
    if(!room)return;
    if(!room.roster.some(p=>p.id===selected&&(room.host||p.id===room.seatId)))selected=room.seatId;
    const driver=room.roster.find(p=>p.id===selected);
    const elevatedAvailable=!!driver&&supportsL2(driver.profileId);
    for(const {team,slot,level,button,row,name,tags} of nodes){
      const p=room.roster.find(p=>p.alliance===team&&(level?p.habLane===slot&&p.startingLevel===level:p.slot===slot));
      const text=p?profileName(p.profileId):level?'Open start':'Open seat';
      const detail=p?[p.id===room.seatId&&'You',p.id===room.hostId&&'Host',p.connected?(p.ready?'Ready':''):'Disconnected'].filter(Boolean).join(' · '):'';
      if(level){
        const direction=p?((team==='red')!==(p.facing==='wall')?'→':'←'):'';
        if(button.textContent!==direction)button.textContent=direction;
        button.classList.toggle('occupied',!!p);
        button.classList.toggle('unavailable',!p&&level===2&&!elevatedAvailable);
      }else{
        if(name.textContent!==text)name.textContent=text;
        if(tags.textContent!==detail)tags.textContent=detail;
        row.classList.toggle('open-seat',!p);
      }
      const canSelect=p&&(room.host||p.id===room.seatId);
      const canPlace=driver&&(room.host||level&&team===driver.alliance)&&(level!==2||elevatedAvailable);
      const disabled=busy||!(p?canSelect:canPlace);
      if(button.disabled!==disabled)button.disabled=disabled;
      button.dataset.player=p?.id??'';
      button.dataset.roomDrag=String(!!canSelect&&!busy);
      button.dataset.seatSelected=String(!!p&&selected===p.id);
      const location=level?'HAB L'+level+' lane '+(slot+1):seatRoles[slot];
      button.setAttribute('aria-label',labelFor[team]+' '+location+', '+text+(detail?', '+detail:''));
      button.setAttribute('aria-pressed',button.dataset.seatSelected);
    }
  }
  function destination(node){
    return {alliance:node.dataset.seatTeam,slot:Number(node.dataset.seatIndex),
      startingLevel:node.dataset.level?Number(node.dataset.level):undefined};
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
      selected=drag.playerId;update(latest,false);
      const player=latest.roster.find(p=>p.id===drag.playerId);
      dragPreview.textContent=profileName(player?.profileId);
      dragPreview.hidden=false;
    }
    dragPreview.style.left=event.clientX+'px';dragPreview.style.top=event.clientY+'px';
    const node=closest(document.elementFromPoint(event.clientX,event.clientY));
    hover?.classList.remove('room-seat-target');
    hover=node&&!node.disabled&&(!node.dataset.level||!node.dataset.player)?node:null;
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
