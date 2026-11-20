// 2019 Game Manual, Table 5-1. RP apply to Qualification matches only.
export function completeRocket(ports,alliance){
 for(const lane of [-1,1]){
  const bays=ports.filter(p=>p.structure==='rocket'&&p.alliance===alliance&&Math.sign(p.z)===lane);
  if([1,2,3].every(level=>[-1,1].every(face=>bays.some(p=>p.level===level&&Math.sign(p.nx)===face&&p.hatch&&!p.nullHatch&&p.cargo))))return true;
 }
 return false;
}
export function rankingPoints(s){
 if(s.matchType==='playoff'||s.matchType==='practice'||s.mode==='sandbox')return null;
 return Object.fromEntries(['red','blue'].map(alliance=>{
  const other=alliance==='red'?'blue':'red',result=s.score[alliance]>s.score[other]?2:s.score[alliance]===s.score[other]?1:0;
  const docking=(s.habPoints?.[alliance]||0)>=15?1:0,rocket=(completeRocket(s.ports,alliance)||s.rules?.rocketRP[alliance])?1:0;
  return [alliance,{result,docking,rocket,total:result+docking+rocket}];
 }));
}
export function resultBreakdown(s){
 const b=s.breakdown||{},hatches=s.scored?.hatch||0,cargo=s.scored?.cargo||0;
 const dq=s.rules?.cards?.[s.matchType==='playoff'?s.alliance:s.playerId??'local']==='red';
 const total=dq?0:s.score[s.alliance],rp=dq&&s.matchType==='qualification'?{result:0,docking:0,rocket:0,total:0}:s.rankingPoints?.[s.alliance]??rankingPoints(s)?.[s.alliance]??null;
 return {hatches,cargo,hatchPoints:hatches*2,cargoPoints:cargo*3,presetCargo:Math.round((b.preset||0)/3),presetPoints:b.preset||0,sandstorm:b.sandstorm||0,climbPoints:b.hab||0,climbLevel:({0:0,3:1,6:2,12:3})[b.hab||0]||0,buddyPoints:b.buddy||0,buddyCount:Math.round((b.buddy||0)/12),total,rp,dq};
}
