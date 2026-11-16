export const BUDDY_DECK={offset:1.12,width:1.02,length:1.12,height:.06,ramp:.70};
export function buddyLocal(host,body){const dx=body.x-host.x,dz=body.z-host.z,c=Math.cos(host.heading),s=Math.sin(host.heading);return {x:dx*c-dz*s,z:dx*s+dz*c};}
export function buddyWorld(host,x,z){const c=Math.cos(host.heading),s=Math.sin(host.heading);return {x:host.x+x*c+z*s,z:host.z-x*s+z*c};}
export function deckSlot(s,index){return (index===0?-1:1)*(s.alliance==='red'?1:-1)*BUDDY_DECK.offset;}
export function supportedPartner(s,body,index){
 if((s.buddyDeployment||0)<.99)return false;
 const l=buddyLocal(s.robot,body),angle=body.heading-s.robot.heading;
 const ex=.445*Math.abs(Math.cos(angle))+.505*Math.abs(Math.sin(angle)),ez=.445*Math.abs(Math.sin(angle))+.505*Math.abs(Math.cos(angle));
 return Math.abs(l.x-deckSlot(s,index))+ex<=BUDDY_DECK.width/2+.002&&Math.abs(l.z)+ez<=BUDDY_DECK.length/2+.002&&Math.abs(body.y-(s.robot.y+BUDDY_DECK.height))<.025;
}
