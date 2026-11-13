// Requested training distribution; this is not a measured historical statistic.
export function oppositeRocketPort(ports,intended){
  return ports.find(p=>p.structure==='rocket'&&p.alliance===intended.alliance&&p.level===intended.level&&Math.sign(p.z)===Math.sign(intended.z)&&Math.sign(p.nx)!==Math.sign(intended.nx));
}
export function routeRocketCargo(ports,intended,sample,reserved=[]){
  const other=oppositeRocketPort(ports,intended);
  if(!other)return intended;
  if(other.cargo||reserved.includes(other.id))return intended;
  if(intended.cargo||reserved.includes(intended.id))return other;
  return sample<.60?intended:other;
}
export function nextShotRandom(state){
  let n=(state.shotSeed>>>0)||1;n^=n<<13;n^=n>>>17;n^=n<<5;state.shotSeed=n>>>0;return state.shotSeed/4294967296;
}
export const rocketRest=p=>({x:p.x-p.nx*.25,y:.66+(p.level-1)*.71,z:p.z-p.nz*.25});
export const rocketExit=p=>({x:p.x+p.nx*.23,y:.48+(p.level-1)*.71,z:p.z+p.nz*.23});
