// Keep the cap on a clock grid: resetting it to each late callback cuts a
// 90-FPS cap to 60 on 120-Hz displays and loses frames under small timing jitter.
export function createFramePacer(){
 let next=0,last=null,cap=-1,intervals=[],lastInterval=0,refresh=1000/60,measured=false,samples=0;
 return {observe(now){if(last!==null){const dt=now-last;if(dt>2&&dt<50){intervals.push(lastInterval?(dt+lastInterval)/2:dt);lastInterval=dt;if(intervals.length>60)intervals.shift();if(intervals.length>=20&&++samples%10===0){const sorted=[...intervals].sort((a,b)=>a-b),typical=sorted[Math.floor(sorted.length*.5)];refresh=measured?Math.min(refresh,typical):typical;measured=true;}}}last=now;},due(now,fps){if(fps!==cap){cap=fps;next=now;}if(!fps)return true;const step=1000/fps;if(now+.5<next)return false;next+=step*Math.max(1,Math.floor((now-next)/step)+1);return true;},refreshHz:()=>Math.min(240,1000/refresh),reset(){next=0;last=null;lastInterval=0;cap=-1;samples=0;intervals=[];}};
}
