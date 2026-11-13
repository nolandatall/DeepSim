import {supportHeight,platformLevel} from './hab.js';
const toward=(a,b,d)=>a+Math.max(-d,Math.min(d,b-a));
export function makePartners(alliance,initial=false){const side=alliance==='red'?-1:1;return [-1,1].map((lane,i)=>({id:`partner-${i}`,x:side*(initial?6.32:4.95),z:lane*1.12,y:initial?.08:0,heading:-side*Math.PI/2,stage:initial?'exit':'idle',exited:!initial,bonusAwarded:false,loaded:false}));}
export function togglePartners(s,p){
  if(!p.buddyCapacity)return 'This robot has no buddy platforms.';
  if(s.robot.climb||s.buddyRaised)return 'The partners are supported by the climber. Restart to repeat the climb.';
  if(s.phase==='sandstorm'||s.phase==='field-reset'||s.mode==='finished')return 'Load partners after Sandstorm.';
  const side=s.alliance==='red'?-1:1;
  if(side*s.robot.x<5.85||side*s.robot.x>6.35||Math.abs(s.robot.z)>.06||Math.abs(Math.atan2(Math.sin(s.robot.heading-side*Math.PI/2),Math.cos(s.robot.heading-side*Math.PI/2)))>.20)return 'Center the robot at the front of your HAB and face your wall first.';
  s.buddyArmed=!s.buddyArmed;
  if(s.buddyArmed){if(!s.partners.length)s.partners=makePartners(s.alliance);for(const partner of s.partners)partner.stage='boarding';return 'Platforms deploying. Two practice allies are boarding.';}
  for(const partner of s.partners){partner.loaded=false;partner.stage='exit';}return 'Partners unloading.';
}
export function updatePartners(s,p,dt){
  if(!p.buddyCapacity)return;
  s.buddyDeployment=toward(s.buddyDeployment||0,s.buddyArmed?1:0,dt*1.7);
  const side=s.alliance==='red'?-1:1;
  for(const partner of s.partners){
    if(partner.loaded){const localX=(partner.id==='partner-0'?-1:1)*1.12*-side;partner.x=s.robot.x+localX*Math.cos(s.robot.heading);partner.z=s.robot.z-localX*Math.sin(s.robot.heading);partner.heading=s.robot.heading;
      const offset=s.robot.climb?.stage==='land'||s.robot.climb?.stage==='retract'||s.buddyRaised?.06:.024;partner.y=toward(partner.y,s.robot.y+offset,dt*1.5);continue;}
    if(partner.stage==='boarding'&&s.buddyDeployment<=.98)continue;
    const target=partner.stage==='boarding'&&s.buddyDeployment>.98?s.robot.x:side*4.95;
    if(partner.stage==='idle')continue;
    partner.heading=target>partner.x?Math.PI/2:-Math.PI/2;partner.x=toward(partner.x,target,dt*.9);
    partner.y=Math.max(supportHeight(partner.x,partner.z,partner.heading),toward(partner.y,supportHeight(partner.x,partner.z,partner.heading),dt*1.8));
    if(Math.abs(partner.x)<5.31&&!partner.exited){partner.exited=true;if(s.phase==='sandstorm'&&s.mode==='match'&&!partner.bonusAwarded){partner.bonusAwarded=true;s.score[s.alliance]+=3;s.breakdown.sandstorm+=3;}}
    if(Math.abs(partner.x-target)<.01){if(partner.stage==='boarding'&&s.buddyDeployment>.98){partner.y=s.robot.y+.024;partner.loaded=true;partner.stage='loaded';partner.heading=s.robot.heading;}else partner.stage='idle';}
  }
}
export function buddyBonus(s){
  if(!(s.buddyRaised||s.robot.climb?.buddy)||platformLevel(s.robot,s.alliance)!==3)return 0;
  return s.partners.filter(p=>p.loaded&&p.exited&&p.y+.026>=.56&&Math.abs(p.x-s.robot.x)<.02).length*12;
}
