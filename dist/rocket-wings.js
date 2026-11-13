// Shared silhouette and sweep for the rendered wing and cargo contacts.
export const ROCKET_WING={root:.45,innerTop:.40,reach:1.18,bottom:.10,top:1.91,back:.555,bend:.51,span:.73,thickness:.014,frontLayer:.036};
const w=ROCKET_WING,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const wingBend=u=>w.bend*clamp(1-(Math.abs(u)-w.root)/w.span,0,1);
export function wingOutline(steps=16){
 const points=[{u:w.root,y:w.bottom},{u:w.reach,y:w.bottom}];
 for(let i=1;i<=steps;i++){const t=i/steps,a=1-t;points.push({u:a*a*a*w.reach+3*a*a*t*.91+3*a*t*t*.65+t*t*t*.48,y:a*a*a*w.bottom+3*a*a*t*.40+3*a*t*t*1.09+t*t*t*w.top});}
 points.push({u:w.innerTop,y:w.top});return points;
}
const slope=w.bend/w.span,norm=Math.hypot(slope,1),constant=-w.back+w.bend+slope*w.root+w.frontLayer;
const polygon=wingOutline().map(p=>({x:p.u*norm,y:p.y}));
// Finite polygon contact in the swept panel's tangent/height plane. The tiny
// root bend lies inside the rocket body; the exposed wing has this plane.
export function rocketWingContact(g,rx,rz,radius){
 const dx=g.x-rx,u=Math.abs(dx),inboard=-Math.sign(rz),v=(g.z-rz)*inboard;
 if(u<w.innerTop-radius||u>w.reach+radius||g.y<w.bottom-radius||g.y>w.top+radius||v>.25||v<-.565-radius)return null;
 const distance=(slope*u+v-constant)/norm,q=(u-slope*(v-constant))/(norm*norm)*norm;
 let inside=false,closestX=q,closestY=g.y,best=Infinity;
 for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
  const a=polygon[j],b=polygon[i];if((a.y>g.y)!==(b.y>g.y)&&q<(b.x-a.x)*(g.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  const ex=b.x-a.x,ey=b.y-a.y,t=clamp(((q-a.x)*ex+(g.y-a.y)*ey)/(ex*ex+ey*ey),0,1),x=a.x+t*ex,y=a.y+t*ey,d=(q-x)**2+(g.y-y)**2;
  if(d<best){best=d;closestX=x;closestY=y;}
 }
 const sign=Math.sign(dx)||1,nx=sign*slope/norm,nz=inboard/norm;
 // The rear pocket terminates at the guardrail. Recover old overlaps toward
 // the playing field instead of bouncing cargo deeper into that closed space.
 if(inside)return distance<radius?{nx,ny:0,nz,depth:radius-distance,recovery:distance<0}:null;
 const tangent=q-closestX,vertical=g.y-closestY,d=Math.hypot(distance,tangent,vertical);if(d>=radius)return null;if(d<1e-8)return {nx,ny:0,nz,depth:radius};
 const plane=Math.abs(distance)/(d||1),along=tangent/(d||1);
 return {nx:nx*plane+sign/norm*along,ny:vertical/(d||1),nz:nz*plane-inboard*slope/norm*along,depth:radius-d};
}
