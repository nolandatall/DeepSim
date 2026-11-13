// Inside dimensions from the 2019 manual, section 4.6 (rails excluded).
export const DEPOTS=[-1,1].flatMap(side=>[-1,1].map(lane=>({
  id:`${side<0?'red':'blue'}-depot-${lane}`,alliance:side<0?'red':'blue',side,lane,
  x:side*7.675,z:lane*(1.625+.08+.55245/2),length:1.108075,width:.55245
})));
export function depotCargo(){
  // Two columns of three, at carpet height. The ball's equator may overhang
  // the very low rails; its lower spherical surface still clears the rail.
  const spacing=.332;
  return DEPOTS.flatMap(d=>[-1,0,1].flatMap(row=>[-1,1].map(col=>({
    kind:'cargo',x:d.x+row*spacing,z:d.z+col*spacing/2,y:.1651,
    vx:0,vy:0,vz:0,spin:0,active:true,depotId:d.id,staged:true
  }))));
}

export const depotRails=DEPOTS.flatMap(d=>[
  {lo:Math.min(d.side*7.08,d.side*7.16),hi:Math.max(d.side*7.08,d.side*7.16),z0:d.z-d.width/2-.08,z1:d.z+d.width/2+.08,top:.028575},
  ...[-1,1].map(edge=>({lo:d.side<0?-8.23:7.12,hi:d.side<0?-7.12:8.23,z0:d.z+edge*(d.width/2+.04)-.04,z1:d.z+edge*(d.width/2+.04)+.04,top:.028575}))
]);
