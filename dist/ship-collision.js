import {containedShipPort} from './ship-occupancy.js';
import {SHIP_AFT as A,SHIP_FRONT as F,SHIP_HALF_WIDTH as W,SHIP_END_BULKHEAD as E,SHIP_ROOF_FRONT as RF,SHIP_SIDE_PITCH as P,SHIP_SIDE_CENTERS as C,SHIP_SHOULDER_HEIGHT as H,SHIP_ROOF_HEIGHT as T,SHIP_ROOF_HALF_WIDTH as RW,shipBayBounds,shipCargoRest} from './ship-layout.js';
const R=.1651,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const SHIP_CARGO_BOXES=[{lo:-F,hi:F,z0:-W,z1:W,bottom:0,top:.215}],SHIP_CARGO_TRIANGLES=[],SHIP_CARGO_BEAMS=[];
const quad=(a,b,c,d)=>SHIP_CARGO_TRIANGLES.push([a,b,c],[a,c,d]);
const beam=(a,b)=>SHIP_CARGO_BEAMS.push([a,b]);
for(const side of [-1,1]){
 const range=(a,b)=>side<0?[-b,-a]:[a,b];let [lo,hi]=range(A,RF);SHIP_CARGO_BOXES.push({lo,hi,z0:-RW,z1:RW,bottom:T-.0175,top:T+.0175});
 [lo,hi]=range(A,F);for(const lane of [-1,1])SHIP_CARGO_BOXES.push({lo,hi,z0:lane*W-.013,z1:lane*W+.013,bottom:.215,top:H});
 [lo,hi]=range(F-.62,F);for(const lane of [-1,1])SHIP_CARGO_BOXES.push({lo,hi,z0:lane*.37-.345,z1:lane*.37+.345,bottom:.283,top:.307});
 for(const x of [side*A,side*F])SHIP_CARGO_BOXES.push({lo:x-.013,hi:x+.013,z0:-W,z1:W,bottom:.215,top:H});
 for(const lane of [-1,1]){
  quad([side*E,H,lane*W],[side*F,H,lane*W],[side*RF,T,lane*RW],[side*E,T,lane*RW]);
  for(const cx of C){
   const x=side*cx;SHIP_CARGO_BOXES.push({lo:x-P/2,hi:x+P/2,z0:lane<0?-W:W-.50,z1:lane<0?-(W-.50):W,bottom:.283,top:.307});
   for(const edge of [x-P/2,x+P/2]){
    quad([edge,.30,lane*W],[edge,.30,lane*.16],[edge,T,lane*.16],[edge,T,lane*RW]);
    beam([edge,H,lane*W],[edge,T,lane*RW]);
   }
  }
  [lo,hi]=range(A,E);SHIP_CARGO_BOXES.push({lo,hi,z0:lane*.16-.007,z1:lane*.16+.007,bottom:.30,top:T});
 }
 quad([side*E,.30,-W],[side*E,.30,W],[side*E,H,W],[side*E,H,-W]);
 quad([side*E,H,-W],[side*E,H,W],[side*E,T,RW],[side*E,T,-RW]);
 quad([side*E,.30,0],[side*F,.30,0],[side*RF,T,0],[side*E,T,0]);
 for(const z of [-W,0,W])beam([side*F,H,z],[side*RF,T,z===0?0:Math.sign(z)*RW]);
}
// The clear center bridge has the same sloped profile as its rendered panels.
const profile=[[-W,.215],[-W,H],[-RW,T],[RW,T],[W,H],[W,.215]];
for(let i=0;i<profile.length-1;i++){const [z0,y0]=profile[i],[z1,y1]=profile[i+1];quad([-A,y0,z0],[A,y0,z0],[A,y1,z1],[-A,y1,z1]);}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],sub=(a,b)=>a.map((v,i)=>v-b[i]),mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
// Closest point on a finite triangle, including its edges and vertices.
function closest(p,a,b,c){
 const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a),d1=dot(ab,ap),d2=dot(ac,ap);if(d1<=0&&d2<=0)return a;
 const bp=sub(p,b),d3=dot(ab,bp),d4=dot(ac,bp);if(d3>=0&&d4<=d3)return b;
 const vc=d1*d4-d3*d2;if(vc<=0&&d1>=0&&d3<=0)return mix(a,b,d1/(d1-d3));
 const cp=sub(p,c),d5=dot(ab,cp),d6=dot(ac,cp);if(d6>=0&&d5<=d6)return c;
 const vb=d5*d2-d1*d6;if(vb<=0&&d2>=0&&d6<=0)return mix(a,c,d2/(d2-d6));
 const va=d3*d6-d5*d4;if(va<=0&&d4-d3>=0&&d5-d6>=0)return mix(b,c,(d4-d3)/(d4-d3+d5-d6));
 const inv=1/(va+vb+vc),v=vb*inv,w=vc*inv;return a.map((x,i)=>x+ab[i]*v+ac[i]*w);
}
const triangleBounds=new WeakMap();
export function shipTriangleContact(g,tri,radius=R){
 let bounds=triangleBounds.get(tri);if(!bounds){bounds=[0,1,2].flatMap(axis=>[Math.min(...tri.map(q=>q[axis])),Math.max(...tri.map(q=>q[axis]))]);triangleBounds.set(tri,bounds);}
 if(g.x<bounds[0]-radius||g.x>bounds[1]+radius||g.y<bounds[2]-radius||g.y>bounds[3]+radius||g.z<bounds[4]-radius||g.z>bounds[5]+radius)return null;
 const p=[g.x,g.y,g.z];
 const q=closest(p,...tri),delta=sub(p,q),d=Math.hypot(...delta);if(d>=radius)return null;
 if(d<1e-8){const ab=sub(tri[1],tri[0]),ac=sub(tri[2],tri[0]),n=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]],len=Math.hypot(...n)||1,sign=dot(n,[g.vx,g.vy,g.vz])>0?-1:1;return {nx:n[0]/len*sign,ny:n[1]/len*sign,nz:n[2]/len*sign,depth:radius};}
 return {nx:delta[0]/d,ny:delta[1]/d,nz:delta[2]/d,depth:radius-d};
}
export function shipCargoContacts(s,g,dt,boxContact,contact){
 if(Math.abs(g.x)>F+R+.04||Math.abs(g.z)>W+R+.04||g.y>T+R+.04)return;
 for(const box of SHIP_CARGO_BOXES)boxContact(g,box,dt,.35);
 for(const tri of SHIP_CARGO_TRIANGLES){const hit=shipTriangleContact(g,tri);if(hit)contact(g,hit.nx,hit.ny,hit.nz,hit.depth,.35,dt);}
 for(const [a,b] of SHIP_CARGO_BEAMS){if(g.x<Math.min(a[0],b[0])-R-.014||g.x>Math.max(a[0],b[0])+R+.014||g.y<Math.min(a[1],b[1])-R-.014||g.y>Math.max(a[1],b[1])+R+.014||g.z<Math.min(a[2],b[2])-R-.014||g.z>Math.max(a[2],b[2])+R+.014)continue;const ab=sub(b,a),p=[g.x,g.y,g.z],t=clamp(dot(sub(p,a),ab)/dot(ab,ab),0,1),q=mix(a,b,t),d=sub(p,q),length=Math.hypot(...d),radius=R+.014;if(length<radius&&length>1e-8)contact(g,d[0]/length,d[1]/length,d[2]/length,radius-length,.35,dt);}
 for(const port of s.ports){if(port.structure!=='ship'||!port.cargo||Math.abs(g.x-port.x)>.8||Math.abs(g.z-port.z)>.8)continue;const rest=shipCargoRest(port),dx=g.x-rest.x,dy=g.y-rest.y,dz=g.z-rest.z,d=Math.hypot(dx,dy,dz);if(d<2*R&&d>1e-8)contact(g,dx/d,dy/d,dz/d,2*R-d,.45,dt);}
}
// Loose cargo dropped from a raised elevator may fall through the real upper
// opening. Hand it to the same bay flight/scoring path as a normal shot.
export function looseShipEntry(s,g,allAlliances=false){
 const contained=containedShipPort(s,g);if(contained)return contained;
 if(g.y<.80||g.y>T-R||g.vy>0||Math.abs(g.x)>F||Math.abs(g.z)>W)return null;
 return s.ports.find(p=>{
  if(p.structure!=='ship'||(!allAlliances&&p.alliance!==s.alliance)||p.cargo||s.flights.some(f=>f.enteredPortId===p.id))return false;
  const b=shipBayBounds(p),margin=R+.016;
  if(g.x<b.x0+margin||g.x>b.x1-margin||g.z<b.z0+margin||g.z>b.z1-margin)return false;
  return p.nx?Math.abs(g.x)>RF+R:Math.abs(g.z)>RW+R;
 })||null;
}
