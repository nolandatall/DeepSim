import {platformLevel,groundPose,terrainHeight} from './hab.js';
import {BUDDY_DECK,buddyDeckHeight,BUDDY_DEPLOY_SECONDS,buddyPlatformPose,buddySweepBlocked,buddyLocal,buddyWorld,deckSlot,supportedPartner} from './buddy-platforms.js';
const toward=(a,b,d)=>a+Math.max(-d,Math.min(d,b-a));
export function makePartners(alliance,initial=false){const side=alliance==='red'?-1:1;return [-1,1].map((lane,i)=>({id:`partner-${i}`,x:side*(initial?6.32:4.95),z:lane*1.12,y:initial?.08:0,heading:-side*Math.PI/2,massKg:i===0?64:68,omega:0,impactOmega:0,vx:0,vz:0,vy:0,pitch:0,roll:0,stage:initial?'exit':'idle',exited:!initial,bonusAwarded:false,loaded:false}));}
export function unloadPartners(s){s.buddyArmed=false;for(const partner of s.partners){partner.loaded=false;partner.stage='unloading';}s.buddyUnloading=true;}
export function togglePartners(s,p){
 if(!p.buddyCapacity)return 'This robot has no buddy platforms.';
 if(s.robot.climb||s.buddyRaised)return 'The partners are supported by the climber. Restart to repeat the climb.';
 if(s.phase==='sandstorm'||s.phase==='field-reset'||s.mode==='finished')return 'Load partners after Sandstorm.';
 if(s.buddyUnloading)return 'Wait for the partners to clear the ramps.';
 const side=s.alliance==='red'?-1:1;
 if(side*s.robot.x<5.85||side*s.robot.x>6.35||Math.abs(s.robot.z)>.06||Math.abs(Math.atan2(Math.sin(s.robot.heading-side*Math.PI/2),Math.cos(s.robot.heading-side*Math.PI/2)))>.20)return 'Center the robot at the front of your HAB and face your wall first.';
 if(s.buddyArmed){unloadPartners(s);return 'Partners driving down the ramps.';}
 s.buddyArmed=true;for(const partner of s.partners)partner.stage='boarding';return 'Platforms deploying. Nearby practice allies are boarding.';
}
// The same deck surface drives the rendered platforms and the partner chassis.
// Rear ramps provide a continuous approach; no robot is moved onto a platform
// simply because a timer expired or a load button was pressed.
function deckGround(s,body,index,dt){
 groundPose(body,dt);
 if(s.buddyDeployment<.99)return;
 const l=buddyLocal(s.robot,body),d=BUDDY_DECK,slot=deckSlot(s,index);
 if(Math.abs(l.x-slot)>d.width/2+.24)return;
 const pose=buddyPlatformPose(s.buddyDeployment,s.robot.y,s.buddyRampFold),rampAngle=pose.rampAngle,height=buddyDeckHeight(s);
 const rear=-d.length/2-d.ramp*Math.cos(rampAngle),front=d.length/2;
 if(l.z<rear-.505||l.z>front+.505)return;
 const sample=z=>{if(z<rear||z>front)return 0;const w=buddyWorld(s.robot,slot,z),base=terrainHeight(w.x,w.z);return z<-d.length/2?base+(s.robot.y+height-base)*Math.max(0,Math.min(1,(z-rear)/d.ramp)):s.robot.y+height;};
 const back=sample(l.z-.21),ahead=sample(l.z+.21),surface=Math.max(sample(l.z),(back+ahead)/2);
 if(surface>body.y){body.y=surface;body.vy=0;body.pitch=toward(body.pitch||0,-Math.atan2(ahead-back,.42),dt*2);body.roll=toward(body.roll||0,Math.sign(slot)*pose.angle,dt*2);}
}
export function updatePartners(s,p,dt,canMove=()=>true){
 if(!s.partners.length)return;
 const keepOpen=s.buddyArmed||s.buddyRaised||s.robot.climb?.buddy||s.buddyUnloading;
 const next=toward(s.buddyDeployment||0,keepOpen?1:0,dt/BUDDY_DEPLOY_SECONDS);
 s.buddyObstructed=next!==s.buddyDeployment&&buddySweepBlocked(s,next);
 if(!s.buddyObstructed)s.buddyDeployment=next;
 // The two whole frames level gently under the partners before lifting.
 // Retain the existing replay field for that single-hinge leveling interval.
 s.buddyRampFold=toward(s.buddyRampFold||0,s.robot.climb?.buddy||s.buddyRaised?1:0,dt/.95);
 const side=s.alliance==='red'?-1:1;
 for(let i=0;i<s.partners.length;i++){
  const partner=s.partners[i];
  if(partner.loaded){
   if(!supportedPartner({...s,robot:{...s.robot,y:partner.supportHostY??s.robot.y}},partner,i)){partner.loaded=false;partner.stage='idle';delete partner.supportHostY;}
   else {const pos=buddyWorld(s.robot,deckSlot(s,i),0);partner.vx=s.robot.vx||0;partner.vz=s.robot.vz||0;Object.assign(partner,pos,{y:s.robot.y+buddyDeckHeight(s),heading:s.robot.heading,pitch:0,roll:Math.sign(deckSlot(s,i))*buddyPlatformPose(1,s.robot.y,s.buddyRampFold).angle,vy:s.robot.vy||0,omega:s.robot.omega||0,impactOmega:0,supportHostY:s.robot.y});continue;}
  }
  partner.omega=0;
  if(dt===0)continue;
  let vx=(partner.vx||0)*Math.exp(-dt*(partner.stage==='idle'?10:2)),vz=(partner.vz||0)*Math.exp(-dt*(partner.stage==='idle'?10:2));
  const boarding=partner.stage==='boarding'&&s.buddyDeployment>=.99,unloading=partner.stage==='unloading';
  if(boarding||unloading||partner.stage==='exit'){
   const target=boarding?buddyWorld(s.robot,deckSlot(s,i),0):{x:side*4.95,z:partner.z};
   const dx=target.x-partner.x,dz=target.z-partner.z,dist=Math.hypot(dx,dz),speed=Math.min(.8,dist*3);
   // Turn in place gradually before approaching the ramp, rather than snapping.
   const desired=boarding?s.robot.heading:Math.atan2(dx,dz),angle=Math.atan2(Math.sin(desired-partner.heading),Math.cos(desired-partner.heading));
   const next=partner.heading+Math.max(-dt*3,Math.min(dt*3,angle));if(canMove(partner,partner.x,partner.z,next)){partner.omega=(next-partner.heading)/dt;partner.heading=next;}
   const aligned=Math.abs(angle)<.12;vx=toward(vx,aligned&&dist>.004?dx/dist*speed:0,dt*3);vz=toward(vz,aligned&&dist>.004?dz/dist*speed:0,dt*3);
   if(!boarding&&dist<.02){partner.stage='idle';vx=0;vz=0;}
  }
  const nx=partner.x+vx*dt,nz=partner.z+vz*dt;
  if(canMove(partner,nx,nz,partner.heading)){partner.x=nx;partner.z=nz;}else{vx=0;vz=0;}
  if(partner.stage==='idle'){const speed=Math.hypot(vx,vz),scale=speed?Math.max(0,speed-1.8*dt)/speed:0;vx*=scale;vz*=scale;}
  partner.vx=vx;partner.vz=vz;deckGround(s,partner,i,dt);
  if(Math.abs(partner.x)<5.31&&!partner.exited){partner.exited=true;if(s.phase==='sandstorm'&&s.mode==='match'&&!partner.bonusAwarded){partner.bonusAwarded=true;s.score[s.alliance]+=3;s.breakdown.sandstorm+=3;}}
 }
 if(s.buddyUnloading&&s.partners.every(b=>b.stage==='idle'))s.buddyUnloading=false;
}
export function securePartners(s){
 for(let i=0;i<s.partners.length;i++){const b=s.partners[i];if(b.stage==='boarding'&&supportedPartner(s,b,i)){b.loaded=true;b.stage='loaded';b.supportHostY=s.robot.y;b.vx=0;b.vz=0;b.omega=0;b.impactOmega=0;}}
}
export function buddyBonus(s){
 if(!(s.buddyRaised||s.robot.climb?.buddy)||platformLevel(s.robot,s.alliance)!==3)return 0;
 return s.partners.filter((p,i)=>p.loaded&&p.exited&&supportedPartner(s,p,i)).length*12;
}
