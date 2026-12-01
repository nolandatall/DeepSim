import {packRoomPorts,unpackRoomPorts} from './room-ports.js';
import {packRoomPieces,unpackRoomPieces} from './room-pieces.js';

const controlLabel='deepsim-control',snapshotLabel='deepsim-snapshot';
const directOptions=()=>({iceServers:['localhost','127.0.0.1'].includes(location.hostname)?[]:[{urls:'stun:stun.cloudflare.com:3478'}]});
const offerKey=sdp=>sdp?.match(/^a=ice-ufrag:([^\r\n]+)/m)?.[1];
const canUnzip=typeof DecompressionStream==='function';

function candidateSummary(sdp){
  if(!sdp)return 'not exchanged';
  const types=[...new Set(Array.from(sdp.matchAll(/^a=candidate:.*? typ (host|srflx|prflx|relay)\b/gm),match=>match[1]))];
  const labels={host:'local',srflx:'public via STUN',prflx:'peer discovered',relay:'relay'};
  return types.length?types.map(type=>labels[type]).join(', '):'no addresses';
}

async function updatePeerChecks(link){
  const {pc}=link;
  if(typeof pc.getStats!=='function'||link.checksPending||performance.now()<(link.nextCheckAt||0))return;
  link.nextCheckAt=performance.now()+1000;
  link.checksPending=true;
  try{
    const stats=await pc.getStats();
    const pairs=[...stats.values()].filter(report=>report.type==='candidate-pair');
    const requests=pairs.reduce((total,pair)=>total+(pair.requestsSent||0),0);
    const responses=pairs.reduce((total,pair)=>total+(pair.responsesReceived||0),0);
    if(pairs.some(pair=>pair.state==='succeeded')||responses>0)link.peerReplied=true;
    link.checks=link.peerReplied?'Peer replied to connectivity checks':
      requests>0&&pairs.some(pair=>typeof pair.responsesReceived==='number')?'Peer checks sent, no replies reported':
      pairs.length?'Peer check replies unavailable':'No candidate pairs reported';
  }catch{/* Some browsers do not expose these stats. */}
  finally{link.checksPending=false;}
}

function iceGathered(pc,timeout){
  if(pc.iceGatheringState==='complete')return Promise.resolve();
  return new Promise(resolve=>{
    const timer=setTimeout(done,timeout);
    function done(){clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve();}
    function check(){if(pc.iceGatheringState==='complete')done();}
    pc.addEventListener('icegatheringstatechange',check);
  });
}

export function createDirectRoom({signal,controls,onFrame,onLost}){
  const supported=typeof RTCPeerConnection==='function'&&typeof Worker==='function';
  const links=new Map();
  let match,worker,timer,seq=0,latest=0,lastFrame=0,closed=false,ending=false,finished=false;
  const failed=link=>['failed','closed','disconnected'].includes(link?.pc.iceConnectionState);
  const ready=link=>!failed(link)&&link?.control?.readyState==='open'&&link?.snapshot?.readyState==='open';

  function drop(id){
    const link=links.get(id);
    if(!link)return;
    links.delete(id);
    link.pc.close();
  }

  function listen(link,channel){
    if(channel.label!==controlLabel&&channel.label!==snapshotLabel){channel.close();return;}
    const key=channel.label===controlLabel?'control':'snapshot';
    link[key]=channel;
    channel.binaryType='arraybuffer';
    channel.onmessage=async({data})=>{
      if(!match||ending||closed)return;
      let message;
      try{
        if(typeof data==='string'&&data.length<=(match.host?4096:92_000))message=JSON.parse(data);
        else if(!match.host&&canUnzip&&data instanceof ArrayBuffer&&data.byteLength<=48_000){
          const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
          message=await new Response(stream).json();
        }
      }catch{return;}
      if(closed||ending)return;
      if(!message||typeof message!=='object')return;
      if(match.host){
        if(key==='control'&&message.type==='input'){
          link.zip=message.zip===true;
          link.compact=message.compact===true;
          worker?.postMessage({type:'input',id:link.id,seq:message.seq,input:message.input,commands:message.commands});
        }
      }else if(key==='snapshot'&&message.state&&message.code===match.code&&message.seatId===match.seatId&&message.revision>latest){
        message.state=unpackRoomPieces(unpackRoomPorts(message.state));
        latest=message.revision;
        lastFrame=performance.now();
        finished=message.stage==='finished';
        if(finished)clearInterval(timer);
        onFrame(message);
      }
    };
    channel.onclose=()=>{
      if(closed||!match||links.get(link.id)!==link)return;
      if(match.host){if(!finished)worker?.postMessage({type:'disconnect',id:link.id});}
      else if(!ending){ending=true;clearInterval(timer);onLost(finished);}
    };
  }

  function createLink(id){
    const pc=new RTCPeerConnection(directOptions()),link={id,pc};
    pc.addEventListener('icecandidateerror',event=>{link.discoveryError=event.errorCode;});
    pc.addEventListener('iceconnectionstatechange',()=>{
      if(['connected','completed'].includes(pc.iceConnectionState))link.hadPeerPath=true;
    });
    links.set(id,link);
    return link;
  }

  function sendDescription(link,peerId,forOffer){
    const {pc}=link;
    const publish=async()=>{
      const sdp=pc.localDescription?.sdp;
      if(!sdp||sdp===link.sentDescription||links.get(link.id)!==link||match||link.sending)return;
      link.sending=true;
      try{
        await signal(peerId,sdp,forOffer);
        link.sentDescription=sdp;
        link.signalError=false;
      }catch{
        // A failed initial publication needs a fresh offer. Later ICE events
        // can retry an update without disrupting an already active link.
        link.signalError=true;
        return;
      }finally{link.sending=false;}
      if(sdp!==pc.localDescription?.sdp)void publish();
    };
    pc.addEventListener('icecandidate',()=>void publish());
    pc.addEventListener('icegatheringstatechange',()=>void publish());
    return publish();
  }

  function receiveCandidates(link,sdp){
    if(sdp===link.receivedDescription)return;
    const candidates=new Set(link.receivedDescription?.match(/^a=candidate:[^\r\n]+/gm)||[]);
    link.receivedDescription=sdp;
    for(const line of sdp.match(/^a=candidate:[^\r\n]+/gm)||[]){
      if(!candidates.has(line))link.pc.addIceCandidate({candidate:line.slice(2),sdpMLineIndex:0}).catch(()=>{
        link.candidateError=true;
      });
    }
  }

  async function offerTo(id,timeout){
    const link=createLink(id),{pc}=link;
    listen(link,pc.createDataChannel(controlLabel));
    listen(link,pc.createDataChannel(snapshotLabel,{ordered:false,maxRetransmits:0}));
    try{
      await pc.setLocalDescription(await pc.createOffer());
      await iceGathered(pc,timeout);
      if(links.get(id)===link)await sendDescription(link,id);
    }catch{if(links.get(id)===link)drop(id);}
  }

  async function answerOffer(sdp,timeout){
    const link=createLink('host'),{pc}=link;
    link.offer=sdp;
    pc.ondatachannel=event=>listen(link,event.channel);
    try{
      link.receivedDescription=sdp;
      await pc.setRemoteDescription({type:'offer',sdp});
      if(link.offer!==sdp)receiveCandidates(link,link.offer);
      await pc.setLocalDescription(await pc.createAnswer());
      await iceGathered(pc,timeout);
      if(links.get('host')===link)await sendDescription(link,null,offerKey(sdp));
    }catch{if(links.get('host')===link)drop('host');}
  }

  function pollLobby(room){
    if(!supported||closed||match||!room.directSeats)return;
    const timeout=room.options?.connection==='direct'?4500:1800;
    if(room.host){
      for(const id of links.keys())if(!room.directSeats.includes(id))drop(id);
      for(const id of room.directSeats)if(!links.has(id))offerTo(id,timeout);
      for(const {id,sdp,forOffer} of room.answers||[]){
        const link=links.get(id);
        if(!link||forOffer&&forOffer!==offerKey(link.pc.localDescription?.sdp))continue;
        if(link.answered){
          if(link.pc.remoteDescription)receiveCandidates(link,sdp);
        }else if(link.pc.signalingState==='have-local-offer'){
          link.answered=true;
          link.receivedDescription=sdp;
          link.pc.setRemoteDescription({type:'answer',sdp}).catch(()=>{if(links.get(id)===link)drop(id);});
        }
      }
    }else if(room.offer){
      const link=links.get('host');
      if(link&&offerKey(link.offer)&&offerKey(link.offer)===offerKey(room.offer)){
        link.offer=room.offer;
        if(link.pc.remoteDescription)receiveCandidates(link,room.offer);
      }else if(link?.offer!==room.offer){
        drop('host');answerOffer(room.offer,timeout);
      }
    }
  }

  function retryFailed(room){
    if(!supported||closed||match||!room.host)return;
    for(const id of room.directSeats||[]){
      const link=links.get(id);
      if(failed(link)||link?.pc.connectionState==='failed'||link?.signalError){
        drop(id);
        offerTo(id,4500);
      }
    }
  }

  function linkStatus(id){
    const link=links.get(id);
    if(!supported)return 'Unavailable in this browser';
    if(ready(link))return 'Connected';
    if(link?.receivedDescription)void updatePeerChecks(link);
    const details=link?' · Sent: '+candidateSummary(link.sentDescription)+
      ' · Received: '+candidateSummary(link.receivedDescription)+
      (link.discoveryError?' · STUN error '+link.discoveryError:'')+
      (link.candidateError?' · Browser rejected a candidate':'')+
      (link.checks?' · '+link.checks:''):'';
    if(failed(link)){
      const {pc}=link;
      const stage=link.hadPeerPath?'Peer path dropped':
        pc.iceConnectionState==='disconnected'?'Peer checks interrupted':'No usable peer path';
      return 'Link failed · '+stage+details;
    }
    if(link?.pc.connectionState==='failed')return 'Link failed · Peer path found, but secure connection failed';
    if(['connected','completed'].includes(link?.pc.iceConnectionState))return 'Peer path found · Opening game channels';
    if(link?.signalError)return 'Link failed · Lobby could not deliver connection details';
    if(link?.pc.remoteDescription)return 'Checking the peer link'+details;
    return 'Exchanging connection details';
  }

  function sendInput(){
    if(!match||ending)return;
    const message={...controls(),type:'input',seq:++seq,zip:canUnzip,compact:true};
    if(match.host)worker?.postMessage({...message,id:match.seatId});
    else{
      const channel=links.get('host')?.control;
      if(channel?.readyState==='open'&&channel.bufferedAmount<24_000)channel.send(JSON.stringify(message));
      if(performance.now()-lastFrame>6000){ending=true;onLost();}
    }
  }

  async function sendSnapshot(link,view){
    const channel=link?.snapshot;
    if(channel?.readyState!=='open'||channel.bufferedAmount>=28_000||link.encoding)return;
    const state=link.compact?packRoomPieces(packRoomPorts(view.state)):view.state;
    const text=JSON.stringify({...view,state});
    try{
      if(link.zip&&typeof CompressionStream==='function'){
        link.encoding=true;
        const stream=new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'));
        const data=await new Response(stream).arrayBuffer();
        if(channel.readyState==='open'&&channel.bufferedAmount<28_000)channel.send(data);
      }else channel.send(text);
    }catch{
      // A dropped or oversized snapshot is replaced by the next full frame.
    }finally{link.encoding=false;}
  }

  function start(room){
    if(match||closed)return;
    match=room;
    lastFrame=performance.now();
    if(room.host){
      worker=new Worker(new URL('./direct-room-worker.js',import.meta.url),{type:'module'});
      worker.onerror=()=>{if(!ending){ending=true;onLost();}};
      worker.onmessage=({data})=>{
        if(closed)return;
        for(const view of data.views){
          if(view.seatId===room.seatId){onFrame(view);continue;}
          sendSnapshot(links.get(view.seatId),view);
        }
      };
      worker.postMessage({type:'start',room});
    }
    timer=setInterval(sendInput,42);
  }

  return {supported,pollLobby,start,sendInput,linkStatus,retryFailed,readyPeers:()=>[...links.values()].filter(ready).map(link=>link.id),close(){
    closed=true;
    clearInterval(timer);
    worker?.terminate();
    for(const id of links.keys())drop(id);
  }};
}
