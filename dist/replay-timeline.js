const labels={sandstorm:'Sandstorm',teleop:'Teleop',endgame:'Endgame'};
export function replayPhaseMarkers(data){
  const frames=data?.frames||[];if(frames.length<2||!frames.some(f=>['match','finished'].includes(f.state?.mode)))return [];
  const seen=new Set();return frames.flatMap((f,index)=>{const phase=f.state?.phase;if(!labels[phase]||seen.has(phase))return [];seen.add(phase);return [{phase,label:labels[phase],index,time:f.time,position:index/(frames.length-1)*100}];});
}
