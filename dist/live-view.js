const robotKeys=['x','y','z','heading','pitch','roll','lift','placementProgress'],pieceKeys=['x','y','z','rx','ry','rz','spin'],flightKeys=['x','y','z','time'],partnerKeys=['x','y','z','heading','pitch','roll'];
const poseLists=[['pieces',pieceKeys],['flights',flightKeys],['partners',partnerKeys],['remoteRobots',robotKeys]],listNames=['pieces','flights','partners','remoteRobots'];
// Reusing an object must also remove fields absent from its new shape. A station
// assist has `type`/`stationZ`; a scoring assist intentionally has neither.
function assignExact(out,source){for(const key in out)if(!Object.hasOwn(source,key))delete out[key];return Object.assign(out,source);}
const clamp=t=>Math.max(0,Math.min(1,t));
function blend(out,before,after,keys,t){for(const key of keys){if(!Number.isFinite(before?.[key])||!Number.isFinite(after?.[key]))continue;let d=after[key]-before[key];if(key==='heading')d=Math.atan2(Math.sin(d),Math.cos(d));out[key]=before[key]+d*t;}}
const squashKeys=['squashX','squashY','squashZ'];
function blendSquash(out,a,b,t){for(const key of squashKeys)if(a[key]||b[key])out[key]=(a[key]||0)*(1-t)+(b[key]||0)*t;}
function copyList(out,list){out.length=list.length;for(let i=0;i<list.length;i++)assignExact(out[i]??={},list[i]);}
// Reuse small pose buffers. Authoritative collision/scoring state stays at 60 Hz;
// rendering can move smoothly at 90/120/144 Hz without copying the whole match.
export function createLiveView(){
 let owner=null;const previous={robot:{},pieces:[],flights:[],partners:[],remoteRobots:[]},view={robot:{},pieces:[],flights:[],partners:[],remoteRobots:[]},feet=[],beforeFeet=[],climb={},beforeClimb={},assist={},action={},beforeAssist={},beforeAction={};
 function capture(s){owner=s;assignExact(previous.robot,s.robot);previous.robot.climb=null;
  if(s.robot.climb){assignExact(beforeClimb,s.robot.climb);copyList(beforeFeet,s.robot.climb.feet||[]);beforeClimb.feet=beforeFeet;previous.robot.climb=beforeClimb;}
  for(const key of listNames)copyList(previous[key],s[key]||[]);
  previous.buddyDeployment=s.buddyDeployment;previous.buddyRampFold=s.buddyRampFold;previous.assist=s.assist?assignExact(beforeAssist,s.assist):null;previous.action=s.action?assignExact(beforeAction,s.action):null;
 }
 return {capture,reset(s){owner=null;if(s)capture(s);},sample(s,alpha,{acrossSnapshots=false}={}){if(!owner||!acrossSnapshots&&owner!==s)capture(s);const t=clamp(alpha),robot=view.robot,pieces=view.pieces,flights=view.flights,partners=view.partners,remoteRobots=view.remoteRobots;
  assignExact(view,s);view.robot=robot;view.pieces=pieces;view.flights=flights;view.partners=partners;view.remoteRobots=remoteRobots;assignExact(robot,s.robot);
  if(Math.hypot(s.robot.x-previous.robot.x,s.robot.z-previous.robot.z)<.5)blend(robot,previous.robot,s.robot,robotKeys,t);
  blend(view,previous,s,['buddyDeployment','buddyRampFold'],t);
  for(const [key,keys] of poseLists){
   const now=s[key]||[],out=view[key];out.length=now.length;
   for(let i=0;i<now.length;i++){const a=previous[key][i],b=now[i];assignExact(out[i]??={},b);if(a&&a.kind===b.kind&&a.active===b.active&&a.portId===b.portId&&a.id===b.id&&Math.hypot(a.x-b.x,a.z-b.z)<(acrossSnapshots?1.5:.5)){blend(out[i],a,b,keys,t);if(key==='pieces'&&b.kind==='cargo')blendSquash(out[i],a,b,t);}}
  }
  if(s.robot.climb){assignExact(climb,s.robot.climb);copyList(feet,s.robot.climb.feet||[]);climb.feet=feet;robot.climb=climb;if(previous.robot.climb?.stage===climb.stage){blend(climb,beforeClimb,s.robot.climb,['time','stageTime'],t);for(let i=0;i<feet.length;i++)blend(feet[i],beforeFeet[i],s.robot.climb.feet[i],['y'],t);}}
  for(const [key,out] of [['assist',assist],['action',action]])if(s[key]){assignExact(out,s[key]);view[key]=out;const a=previous[key],b=s[key];if(a&&a.type===b.type&&a.stage===b.stage&&a.portId===b.portId&&a.pieceIndex===b.pieceIndex)blend(out,a,b,['time','stageTime'],t);}
  return view;
 }};
}
