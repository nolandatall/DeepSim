export const BUDDY_DECK={offset:.98,width:.58,length:.50,height:.205+(.98-.34)*Math.tan(-.11)+.0175,ramp:.34};
// Two whole rectangular frames, each on one chassis-side hinge.
export const BUDDY_FRAME={hingeX:.34,width:1.00,length:.54,y:.205,tube:.03};
export function buddyLocal(host,body){const dx=body.x-host.x,dz=body.z-host.z,c=Math.cos(host.heading),s=Math.sin(host.heading);return {x:dx*c-dz*s,z:dx*s+dz*c};}
export function buddyWorld(host,x,z){const c=Math.cos(host.heading),s=Math.sin(host.heading);return {x:host.x+x*c+z*s,z:host.z-x*s+z*c};}
export function deckSlot(s,index){return (index===0?-1:1)*(s.alliance==='red'?1:-1)*BUDDY_DECK.offset;}
export function supportedPartner(s,body,index){
 if((s.buddyDeployment||0)<.99)return false;
 const l=buddyLocal(s.robot,body),angle=body.heading-s.robot.heading;
 // The frame supports the central underside, while bumpers overhang it.
 const ex=.24*Math.abs(Math.cos(angle))+.20*Math.abs(Math.sin(angle)),ez=.24*Math.abs(Math.sin(angle))+.20*Math.abs(Math.cos(angle));
 return Math.abs(l.x-deckSlot(s,index))+ex<=BUDDY_DECK.width/2+.002&&Math.abs(l.z)+ez<=BUDDY_DECK.length/2+.002&&Math.abs(body.y-(s.robot.y+buddyDeckHeight(s)))<.025;
}

const clamp01=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp01(x);return x*x*(3-2*x);};
export const BUDDY_DEPLOY_SECONDS=4;
export const BUDDY_CRAWL_SPEED=.35;
// Upright within the chassis when stored; rotate the same rigid rectangle
// outwards, then level on this hinge for lifting. No translation or scaling.
export function buddyPlatformPose(deployment,hostY=0,rampFold=0){
 const t=smooth(deployment),angle=(1-t)*Math.PI/2-.11*t*(1-clamp01(rampFold));
 return {x:BUDDY_FRAME.hingeX+BUDDY_FRAME.width/2*Math.cos(angle),y:BUDDY_FRAME.y,hingeX:BUDDY_FRAME.hingeX,angle,rampAngle:0};
}
export function buddyDeckHeight(s){const angle=buddyPlatformPose(1,s.robot.y,s.buddyRampFold||0).angle;return BUDDY_FRAME.y+(BUDDY_DECK.offset-BUDDY_FRAME.hingeX)*Math.tan(angle)+BUDDY_FRAME.tube/2+.0025;}
export function buddyHingeWorld(host,side){
 const x=side*BUDDY_FRAME.hingeX,y=BUDDY_FRAME.y,roll=host.roll||0,pitch=host.pitch||0;
 const xx=x*Math.cos(roll)-y*Math.sin(roll),yy=x*Math.sin(roll)+y*Math.cos(roll),py=yy*Math.cos(pitch),pz=yy*Math.sin(pitch);
 const q=buddyWorld(host,xx,pz);return {...q,y:host.y+py};
}
export function buddyFrameSegments(host,deployment,rampFold=0){
 const {angle}=buddyPlatformPose(deployment,host.y,rampFold),f=BUDDY_FRAME,segments=[];
 for(const side of [-1,1]){
  const root=buddyHingeWorld(host,side),c=Math.cos(host.heading),s=Math.sin(host.heading);
  const point=(u,z)=>({x:root.x+side*u*Math.cos(angle)*c+z*s,y:root.y+u*Math.sin(angle),z:root.z-side*u*Math.cos(angle)*s+z*c});
  const a=point(0,-f.length/2),b=point(f.width,-f.length/2),c1=point(f.width,f.length/2),d=point(0,f.length/2);
  segments.push([a,b],[b,c1],[c1,d],[d,a]);
 }return segments;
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
