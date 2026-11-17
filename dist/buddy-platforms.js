export const BUDDY_DECK={offset:1.12,width:1.02,length:1.12,height:.06,ramp:.22};
export function buddyLocal(host,body){const dx=body.x-host.x,dz=body.z-host.z,c=Math.cos(host.heading),s=Math.sin(host.heading);return {x:dx*c-dz*s,z:dx*s+dz*c};}
export function buddyWorld(host,x,z){const c=Math.cos(host.heading),s=Math.sin(host.heading);return {x:host.x+x*c+z*s,z:host.z-x*s+z*c};}
export function deckSlot(s,index){return (index===0?-1:1)*(s.alliance==='red'?1:-1)*BUDDY_DECK.offset;}
export function supportedPartner(s,body,index){
 if((s.buddyDeployment||0)<.99)return false;
 const l=buddyLocal(s.robot,body),angle=body.heading-s.robot.heading;
 const ex=.445*Math.abs(Math.cos(angle))+.505*Math.abs(Math.sin(angle)),ez=.445*Math.abs(Math.sin(angle))+.505*Math.abs(Math.cos(angle));
 return Math.abs(l.x-deckSlot(s,index))+ex<=BUDDY_DECK.width/2+.002&&Math.abs(l.z)+ez<=BUDDY_DECK.length/2+.002&&Math.abs(body.y-(s.robot.y+BUDDY_DECK.height))<.025;
}

const clamp01=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp01(x);return x*x*(3-2*x);};
export const BUDDY_DEPLOY_SECONDS=4;
export const BUDDY_CRAWL_SPEED=.35;
// Rigid panels hinge down first; the rear gates unfold only after the decks are
// horizontal. During climbing those same gates fold upright and remain attached.
export function buddyPlatformPose(deployment,hostY=0,rampFold=0){
 const d=clamp01(deployment),open=smooth(d),x=.49+.63*open;
 return {x,y:BUDDY_DECK.height-.0175,hingeX:.49+.12*open,angle:(1-open)*Math.PI/2,rampAngle:0,rampY:0,rampZ:-.56,reach:open};
}
