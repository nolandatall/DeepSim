const labels={sandstorm:'Sandstorm',teleop:'Teleop',endgame:'Endgame'};
export function replayPhaseMarkers(data){
  const frames=data?.frames||[];if(frames.length<2||!frames.some(f=>f.state?.mode==='match'||f.state?.mode==='finished'&&f.state?.matchType!=='practice'))return [];
  const first=frames[0].time,last=frames.at(-1).time,duration=last-first;if(duration<=0)return [];
  return Object.entries(labels).flatMap(([phase,label],i)=>{
    const explicit=frames.findIndex(f=>f.state?.phase===phase),scheduled=[0,18,123][i];
    const time=explicit>=0?frames[explicit].time:scheduled;
    if(time<first||time>last)return [];
    const index=explicit>=0?explicit:Math.max(0,frames.findIndex(f=>f.time>=time));
    return [{phase,label,index,time,position:(time-first)/duration*100}];
  }).sort((a,b)=>a.time-b.time);
}
