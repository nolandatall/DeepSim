let context;
export function playCue(kind,volume){
 if(!volume)return;
 try{
  context??=new (window.AudioContext||window.webkitAudioContext)();if(context.state==='suspended')context.resume().catch(()=>{});
  const osc=context.createOscillator(),gain=context.createGain(),now=context.currentTime;
  osc.type='sine';osc.frequency.setValueAtTime(kind==='success'?660:kind==='miss'?180:440,now);osc.frequency.exponentialRampToValueAtTime(kind==='miss'?100:880,now+.14);
  gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(volume/100*.12,now+.015);gain.gain.exponentialRampToValueAtTime(.0001,now+.19);osc.connect(gain).connect(context.destination);osc.start();osc.stop(now+.2);
 }catch{}
}
