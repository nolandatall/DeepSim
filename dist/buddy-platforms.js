import {terrainHeight,undersideSupport} from './hab.js';
export const BUDDY_DECK={offset:.98,z:-.14,width:.58,length:.46};
// Both low hinge lines and upright stowed frames remain inside the chassis.
export const BUDDY_FRAME={hingeX:.31,z:-.14,width:1.00,length:.52,y:.025,tube:.018};
export function buddyLocal(host,body){const dx=body.x-host.x,dz=body.z-host.z,c=Math.cos(host.heading),s=Math.sin(host.heading);return {x:dx*c-dz*s,z:dx*s+dz*c};}
export function buddyWorld(host,x,z){const c=Math.cos(host.heading),s=Math.sin(host.heading);return {x:host.x+x*c+z*s,z:host.z-x*s+z*c};}
export function deckSlot(s,index){return (index===0?-1:1)*(s.alliance==='red'?1:-1)*BUDDY_DECK.offset;}
export function supportedPartner(s,body,index){
 if((s.buddyDeployment||0)<.99)return false;
 const l=buddyLocal(s.robot,body),angle=body.heading-s.robot.heading;
 // The frame supports the central underside, while bumpers overhang it.
 const ex=.24*Math.abs(Math.cos(angle))+.20*Math.abs(Math.sin(angle)),ez=.24*Math.abs(Math.sin(angle))+.20*Math.abs(Math.cos(angle));
 return Math.abs(l.x-deckSlot(s,index))+ex<=BUDDY_DECK.width/2+.002&&Math.abs(l.z-BUDDY_DECK.z)+ez<=BUDDY_DECK.length/2+.002&&Math.abs(body.y-(s.robot.y+buddyDeckHeight(s,index)))<.025;
}

const clamp01=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp01(x);return x*x*(3-2*x);};
export const BUDDY_DEPLOY_SECONDS=4;
export const BUDDY_CRAWL_SPEED=.35;
// Upright within the chassis when stored; rotate the same rigid rectangle
// outwards, then level on this hinge for lifting. No translation or scaling.
export function buddyPlatformPose(deployment){
 const t=smooth(deployment),angle=(1-t)*Math.PI/2;
 return {x:BUDDY_FRAME.hingeX+BUDDY_FRAME.width/2*Math.cos(angle),y:BUDDY_FRAME.y,hingeX:BUDDY_FRAME.hingeX,angle};
}
export function buddyHingeWorld(host,side){
 const x=side*BUDDY_FRAME.hingeX,y=BUDDY_FRAME.y,z=BUDDY_FRAME.z,roll=host.roll||0,pitch=host.pitch||0;
 const xx=x*Math.cos(roll)-y*Math.sin(roll),yy=x*Math.sin(roll)+y*Math.cos(roll),py=yy*Math.cos(pitch)-z*Math.sin(pitch),pz=yy*Math.sin(pitch)+z*Math.cos(pitch);
 const q=buddyWorld(host,xx,pz);return {...q,y:host.y+py};
}
export function buddyFramePose(host,side,deployment=1,rampFold=0){
 const root=buddyHingeWorld(host,side),f=BUDDY_FRAME,angle=buddyPlatformPose(deployment).angle;
 let pitch=0;
 // Solve the rear half against every terrain contact, including HAB edges.
 for(let n=0;n<8;n++){
  let bound=-.6;
  for(let j=1;j<=16;j++){const distance=f.length/2*j/16;for(const u of [0,f.width/2,f.width]){const q=buddyWorld({x:root.x,z:root.z,heading:host.heading},side*u,-distance*Math.cos(pitch));bound=Math.max(bound,(terrainHeight(q.x,q.z)+f.tube/2+.004-root.y)/distance);}}
  pitch=Math.asin(Math.min(0,Math.max(-.6,bound)));
 }
 pitch*=smooth((deployment-.65)/.35)*(1-clamp01(rampFold));
 return {root,angle,pitch};
}
export function buddyFrameSegments(host,deployment,rampFold=0){
 const f=BUDDY_FRAME,segments=[];
 for(const side of [-1,1]){
  const {root,angle,pitch}=buddyFramePose(host,side,deployment,rampFold),c=Math.cos(host.heading),s=Math.sin(host.heading);
  const point=(u,v)=>{const py=-v*Math.sin(pitch),pz=v*Math.cos(pitch),px=side*u*Math.cos(angle)-py*Math.sin(side*angle),y=side*u*Math.sin(side*angle)+py*Math.cos(angle);return {x:root.x+px*c+pz*s,y:root.y+y,z:root.z-px*s+pz*c};};
  const a=point(0,f.length/2),b=point(f.width,f.length/2),c1=point(f.width,-f.length/2),d=point(0,-f.length/2);segments.push([a,b],[b,c1],[c1,d],[d,a]);
 }return segments;
}
export function buddySupportPose(s,index=0,body=null){
 const side=Math.sign(deckSlot(s,index)),frame=buddyFramePose(s.robot,side,1,s.buddyRampFold||0),position=buddyWorld(s.robot,deckSlot(s,index),BUDDY_DECK.z),segments=buddyFrameSegments(s.robot,s.buddyDeployment,s.buddyRampFold||0);
 const base=body||{...position,heading:s.robot.heading,y:0},relative=(base.heading||0)-s.robot.heading,desired=frame.pitch*Math.cos(relative);
 const evaluate=pitch=>{const candidate={...base,pitch,roll:0};return {y:Math.max(buddyBarSupport(s,candidate,segments),undersideSupport(candidate)),pitch,roll:0};};
 // Quasi-static support: minimize COM height while clearing both the ground
 // and the real bars. This lets overhanging wheels stay on the floor until lift.
 let lo=Math.min(0,desired),hi=Math.max(0,desired),best=evaluate(desired);
 const flat=evaluate(0);if(flat.y<best.y)best=flat;
 for(let n=0;n<12;n++){const a=lo+(hi-lo)/3,b=hi-(hi-lo)/3,pa=evaluate(a),pb=evaluate(b);if(pa.y<best.y)best=pa;if(pb.y<best.y)best=pb;if(pa.y<pb.y)hi=b;else lo=a;}
 return best;
}
export function buddyDeckHeight(s,index=0){return buddySupportPose(s,index).y-s.robot.y;}
// Height required to keep the body's entire underside above every overlapping
// frame bar. This applies while boarding too, not only after the loaded flag.
export function buddyBarSupport(s,body,segments=buddyFrameSegments(s.robot,s.buddyDeployment,s.buddyRampFold||0)){
 let required=-Infinity;
 for(const [a,b] of segments){
  const p=buddyLocal(body,a),q=buddyLocal(body,b);let lo=0,hi=1;
  for(const [axis,half] of [['x',.445],['z',.505]]){const delta=q[axis]-p[axis];if(Math.abs(delta)<1e-9){if(Math.abs(p[axis])>half){lo=2;break;}continue;}let t0=(-half-p[axis])/delta,t1=(half-p[axis])/delta;if(t0>t1)[t0,t1]=[t1,t0];lo=Math.max(lo,t0);hi=Math.min(hi,t1);}
  if(lo>hi)continue;
  for(const t of [lo,hi]){const x=p.x+(q.x-p.x)*t,z=p.z+(q.z-p.z)*t,y=a.y+(b.y-a.y)*t,offset=x*Math.tan(body.roll||0)-z*Math.tan(body.pitch||0);required=Math.max(required,y+BUDDY_FRAME.tube*.72+.003-offset);}
 }
 return required;
}
// A segment against the other robot's oriented chassis/body envelope. Checking
// whole bars, rather than only the final deck rectangle, catches the hinge sweep.
function barHitsBody(a,b,body){
 const p=buddyLocal(body,a),q=buddyLocal(body,b),pad=BUDDY_FRAME.tube/2+.004;
 const start=[p.x,a.y-body.y,p.z],end=[q.x,b.y-body.y,q.z],lo=[-.445-pad,.026-pad,-.505-pad],hi=[.445+pad,1.05+pad,.505+pad];
 let enter=0,exit=1;
 for(let i=0;i<3;i++){const delta=end[i]-start[i];if(Math.abs(delta)<1e-9){if(start[i]<lo[i]||start[i]>hi[i])return false;continue;}let t0=(lo[i]-start[i])/delta,t1=(hi[i]-start[i])/delta;if(t0>t1)[t0,t1]=[t1,t0];enter=Math.max(enter,t0);exit=Math.min(exit,t1);if(enter>exit)return false;}
 return true;
}
export function buddySweepBlocked(s,deployment=s.buddyDeployment){
 const from=s.buddyDeployment||0;
 return [from,(from+deployment)/2,deployment].some(d=>buddyFrameSegments(s.robot,d,s.buddyRampFold||0).some(([a,b])=>s.partners.some(body=>!body.loaded&&body.stage!=='unloading'&&barHitsBody(a,b,body))));
}
