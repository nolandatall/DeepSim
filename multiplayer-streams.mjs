import {stage} from './dist/room-simulation.js';

export function createRoomStreams({clock,tick,frame,snapshotHz=30}){
  const rooms=new Map(),encoder=new TextEncoder();

  function start(code){
    if(rooms.has(code))return rooms.get(code);
    const live={listeners:new Set(),running:false};
    rooms.set(code,live);
    function stop(){
      clearInterval(live.timer);
      rooms.delete(code);
      for(const {controller} of live.listeners)controller.close();
      live.listeners.clear();
    }
    live.timer=setInterval(async()=>{
      if(live.running)return;
      live.running=true;
      try{
        const now=clock(),saved=await tick(code,now);
        if(saved===undefined)return; // A concurrent room command won this revision.
        if(!saved){stop();return;}
        const {room,revision}=saved,current=stage(room);
        const preparedFields=new Map();
        for(const listener of live.listeners){
          const {id,round,controller,compactPieces}=listener;
          const player=room.players.find(p=>p.id===id&&!p.left);
          if(!player){controller.close();live.listeners.delete(listener);continue;}
          const ended=round!==(room.round||0)||current!=='match';
          if(controller.desiredSize>0||ended){
            controller.enqueue(encode(frame(room,player,now,revision,compactPieces,preparedFields)));
          }
          if(ended){controller.close();live.listeners.delete(listener);}
        }
        if(current!=='match'||room.transport!=='server')stop();
      }catch{
        stop(); // Clients can fall back to the ordinary room API if a stream closes.
      }finally{live.running=false;}
    },1000/snapshotHz);
    return live;
  }

  const encode=value=>encoder.encode(JSON.stringify(value)+'\n');
  function subscribe({room,revision},id,now,compactPieces){
    const live=start(room.code);
    const previous=[...live.listeners].find(listener=>listener.id===id);
    if(previous){previous.controller.close();live.listeners.delete(previous);}
    let listener;
    const body=new ReadableStream({
      start(controller){
        listener={id,round:room.round||0,controller,compactPieces};
        const player=room.players.find(p=>p.id===id);
        controller.enqueue(encode(frame(room,player,now,revision,compactPieces)));
        live.listeners.add(listener);
      },
      cancel(){live.listeners.delete(listener);}
    });
    return new Response(body,{headers:{
      'Content-Type':'application/x-ndjson',
      'Cache-Control':'no-store, no-transform',
      'X-Accel-Buffering':'no',
      'X-DeepSim-Snapshot-Hz':String(snapshotHz)
    }});
  }
  return {start,subscribe,active:code=>rooms.has(code)};
}
