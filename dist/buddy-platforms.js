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
// Four rigid ladder leaves fold into a stack within the chassis envelope.
// Deploy sideways while folded, unfold above the floor, then lower to support.
export function buddyPlatformPose(deployment,hostY=0,rampFold=0){
 const d=clamp01(deployment),reach=smooth(d/.40),unfold=smooth((d-.40)/.35),lower=smooth((d-.75)/.25);
 return {x:.16+.96*reach,y:.34*(1-lower)+(BUDDY_DECK.height-.0175)*lower,hingeX:.16+.96*reach,angle:(1-unfold)*Math.PI,fold:(1-unfold)*Math.PI,foldRear:(1-smooth((d-.40)/.175))*Math.PI,foldOuter:(1-smooth((d-.575)/.175))*Math.PI,reach,rampAngle:0,rampY:0,rampZ:-.56};
}
export function buddySweepBlocked(s,deployment=s.buddyDeployment){
 const pose=buddyPlatformPose(deployment,s.robot.y);
 return s.partners.some((b,i)=>{if(b.loaded||b.stage==='unloading')return false;const l=buddyLocal(s.robot,b);return [0,1].some(j=>Math.abs(l.x-deckSlot(s,j))<.51+.445&&Math.abs(l.z)<.56+.505&&b.y+.25>s.robot.y+pose.y-.02&&b.y+.025<s.robot.y+pose.y+.12);});
}
