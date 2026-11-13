import {SHIP_AFT} from './ship-layout.js';
export function fieldMarkings(ports){
 const marks=ports.filter(p=>p.structure==='ship'||p.structure==='rocket'&&p.level===1).map(p=>({x:p.x,z:p.z,nx:p.nx,nz:p.nz,length:.4572,width:.0508,color:'#f4f1df',type:'alignment'}));
 for(const side of [-1,1]){
  const color=side<0?'#ed1c24':'#0057dc';
  for(const x of [side*SHIP_AFT,side*5.8])marks.push({x,z:0,nx:0,nz:1,length:8.23,width:.0508,color,type:'alliance'});
  for(const z of [-3.55,3.55])marks.push({x:side*2.44,z:z-Math.sign(z)*.52,nx:0,nz:-Math.sign(z),length:.4572,width:.0508,color:'#f4f1df',type:'alignment'});
  for(const z of [-2.85,2.85])marks.push({x:side*8.12,z,nx:-side,nz:0,length:.4572,width:.0508,color:'#f4f1df',type:'alignment'});
 }
 return marks;
}
