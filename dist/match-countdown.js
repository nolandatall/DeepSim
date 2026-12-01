// Pre-match delay is separate from match elapsed time and replay timestamps.
export function createOnlineCountdown(){
 let deadline=0,waiting=false;
 return {
  receive(seconds,now,newRound=false){
   const candidate=now+seconds*1000;
   deadline=seconds<=0?0:newRound||!waiting?candidate:Math.min(deadline,candidate);
   waiting=seconds>0;
  },
  get active(){return waiting;},
  remaining(now){return waiting?Math.max(0,(deadline-now)/1000):0;}
 };
}
export function createMatchCountdown(){
 let remaining=0;
 return {start(mode){remaining=mode==='match'?3:0;},get active(){return remaining>0;},get remaining(){return remaining;},get seconds(){return Math.ceil(remaining);},step(dt){
  if(!remaining)return false;remaining=Math.max(0,remaining-(Number.isFinite(dt)?Math.max(0,dt):0));if(remaining<1e-8)remaining=0;return remaining===0;
 }};
}
