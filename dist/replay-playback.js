export function replayIndexAt(data,time){let lo=0,hi=data.frames.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(data.frames[mid].time<=time)lo=mid;else hi=mid-1;}return lo;}
function blend(out,a,b,keys,t,angles=[]){for(const key of keys)if(Number.isFinite(a?.[key])&&Number.isFinite(b?.[key])){let d=b[key]-a[key];if(angles.includes(key))d=Math.atan2(Math.sin(d),Math.cos(d));out[key]=a[key]+d*t;}}
// Allocate a render view once per recorded interval, never mutate saved frames.
export function createReplaySampler(data){
 let cached=-1,view;
 return (index,time)=>{
  const a=data.frames[index].state,b=data.frames[index+1]?.state||a;
  if(index!==cached){cached=index;view={...a,robot:{...a.robot},pieces:a.pieces.map(p=>({...p})),partners:(a.partners||[]).map(p=>({...p})),flights:(a.flights||[]).map(p=>({...p}))};
   if(a.robot.climb)view.robot.climb={...a.robot.climb,feet:a.robot.climb.feet?.map(f=>({...f}))};
   if(a.assist)view.assist={...a.assist};if(a.action)view.action={...a.action};
  }
  const duration=(data.frames[index+1]?.time??time)-data.frames[index].time,t=duration>0?Math.max(0,Math.min(1,(time-data.frames[index].time)/duration)):0;
  blend(view.robot,a.robot,b.robot,['x','y','z','heading','pitch','roll','lift','placementProgress'],t,['heading']);
  blend(view,a,b,['buddyDeployment','buddyRampFold'],t);
  for(const [key,fields] of [['pieces',['x','y','z','rx','ry','rz','spin']],['partners',['x','y','z','heading','pitch','roll']],['flights',['x','y','z','time']]])for(let i=0;i<view[key].length;i++){
   const x=a[key]?.[i],y=b[key]?.[i];if(!y||x.kind!==y.kind||x.active!==y.active||x.portId!==y.portId||x.id!==y.id)continue;
   blend(view[key][i],x,y,fields,t,key==='partners'?['heading']:[]);
   if(key==='pieces'&&x.kind==='cargo')for(const axis of ['squashX','squashY','squashZ']){
    if(x[axis]||y[axis])view[key][i][axis]=(x[axis]||0)*(1-t)+(y[axis]||0)*t;
   }
  }
  for(const key of ['assist','action'])if(a[key]&&b[key]&&a[key].type===b[key].type&&a[key].stage===b[key].stage&&a[key].portId===b[key].portId)blend(view[key],a[key],b[key],['time','stageTime'],t);
  if(a.robot.climb&&b.robot.climb&&a.robot.climb.stage===b.robot.climb.stage){blend(view.robot.climb,a.robot.climb,b.robot.climb,['time','stageTime'],t);view.robot.climb.feet?.forEach((f,i)=>blend(f,a.robot.climb.feet[i],b.robot.climb.feet?.[i],['y'],t));}
  return view;
 };
}
