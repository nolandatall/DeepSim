import {SHIP_AFT} from './ship-layout.js';
import {canTraverse,ROBOT_HALF_WIDTH,ROBOT_HALF_LENGTH,ROBOT_CONTACT_MARGIN} from './hab.js';
import {BUDDY_FRAME,buddyFramePose} from './buddy-platforms.js';
import {bumpersNearContact,bumpersSeparatedBy,bumpersWithin} from './robot-contacts.js';
import {pinContactSeconds,PIN_LIMIT_SECONDS,PIN_RELEASE_METERS,PIN_RESET_SECONDS} from './pin-timing.js';

// FIRST 2019 Game and Season Manual, sections 4.2, 5.3 and 8.
const other=team=>team==='red'?'blue':'red';
const direction=team=>team==='red'?-1:1;
const habLine=5.8;
const projection=r=>(ROBOT_HALF_WIDTH+ROBOT_CONTACT_MARGIN)*Math.abs(Math.cos(r.heading))+
  (ROBOT_HALF_LENGTH+ROBOT_CONTACT_MARGIN)*Math.abs(Math.sin(r.heading));
const ownHab=(r,team)=>direction(team)*r.x-projection(r)>=habLine;
const defenseEdge=(r,team)=>direction(other(team))*r.x+projection(r)>=SHIP_AFT;
const defenseWhole=(r,team)=>direction(other(team))*r.x-projection(r)>SHIP_AFT;
const active=s=>s.mode==='match'&&['sandstorm','teleop','endgame'].includes(s.phase);
export const inDefenseZone=s=>active(s)&&defenseEdge(s.robot,s.alliance);
export const newMatchRules=()=>({points:{red:0,blue:0},rocketRP:{},habAwards:{},latest:null,calls:0});

export const descriptions={
  G3:'Crossed the defense line in Sandstorm',G9:'Extra defender',G10:'Mechanism extended on defense',
  G11:'Cargo launched on defense',G12:'Robot above the HAB height limit',G13:'Contact in opponent HAB',
  G16:'Opponent rocket contact in final 20 seconds',G18:'Pinning an opponent',G20:'Mechanism contact inside opponent frame',
  G23:'Climb lifted bumpers outside own HAB',G24:'Mechanism extended more than 30 inches'
};

function call(s,rule,tech=false,extra){
  const ledger=s.rules,beneficiary=other(s.alliance),points=tech?10:3;
  ledger.points[beneficiary]+=points;
  s.score[beneficiary]+=points;
  ledger.latest={id:++ledger.calls,rule,team:s.alliance,beneficiary,points,time:s.elapsed,...extra};
  if(rule==='G16')ledger.rocketRP[beneficiary]=true;
}
export function judgeCargoLaunch(s){
  if(s.rules&&inDefenseZone(s))call(s,'G11');
}

function judgeOnce(s,key,condition,rule,tech=false){
  const flags=s.ruleFlags;
  if(condition){
    if(!flags[key])call(s,rule,tech);
    flags[key]=true;
  }else delete flags[key];
}

// A straight-up elevator fits inside the perimeter. Only the horizontal
// stroke, deployed floor pickup, and deployed buddy hardware use this envelope.
function extension(s,profile){
  const r=s.robot,stroke=r.placementProgress||0;
  const front=stroke>.025?.37*stroke:s.action?.source==='floor'&&profile.floorHatch?.16:0;
  const angle=s.buddyDeployment>.02?buddyFramePose(r,1,s.buddyDeployment,s.buddyRampFold||0).angle:Math.PI/2;
  const side=Math.max(0,BUDDY_FRAME.hingeX+BUDDY_FRAME.width*Math.cos(angle)-.39);
  return {front,side};
}
function driveIntent(s,profile,input,r){
  const heading=profile.drive==='tank'?r.heading:input.referenceHeading??Math.PI;
  const forward=input.forward||0,strafe=profile.drive==='swerve'?(input.strafe||0):0;
  return {x:Math.sin(heading)*forward+Math.cos(heading)*strafe,
    z:Math.cos(heading)*forward-Math.sin(heading)*strafe,turn:input.turn||0};
}
function toward(v,from,x,z){
  const dx=x-from.x,dz=z-from.z;
  return (v.x*dx+v.z*dz)/(Math.hypot(dx,dz)||1);
}
function rocketContact(r,x,z){
  const dx=x-r.x,dz=z-r.z,cs=Math.cos(r.heading),sn=Math.sin(r.heading);
  const localX=dx*cs-dz*sn,localZ=dx*sn+dz*cs;
  const bumperX=localX-Math.max(-ROBOT_HALF_WIDTH,Math.min(ROBOT_HALF_WIDTH,localX));
  const bumperZ=localZ-Math.max(-ROBOT_HALF_LENGTH,Math.min(ROBOT_HALF_LENGTH,localZ));
  return {gap:Math.hypot(bumperX,bumperZ)-.51,
    x:bumperX*cs+bumperZ*sn,z:bumperZ*cs-bumperX*sn};
}
function judgeRocket(s,intent,dt){
  const r=s.robot,flags=s.ruleFlags,x=direction(other(s.alliance))*2.44;
  for(const z of [-3.55,3.55]){
    const key='rocket'+z;
    if(s.matchType!=='qualification'||s.matchTime+1e-8<130||Math.abs(r.z-z)>1.2||Math.abs(r.x-x)>1.2){
      delete flags[key];continue;
    }
    // Movement stops before penetration, so allow one physics step of clearance.
    const contact=rocketContact(r,x,z);
    if(contact.gap>.045){delete flags[key];continue;}
    const inward=(intent.x*contact.x+intent.z*contact.z)/(Math.hypot(contact.x,contact.z)||1);
    const pushing=inward>.18||Math.abs(intent.turn)>.35&&contact.gap<.015;
    if(flags[key]===true)continue;
    flags[key]=pushing?(flags[key]||0)+dt:0;
    if(flags[key]>=.20){call(s,'G16');flags[key]=true;}
  }
}

function recordHabContact(s,opponent){
  const key='hab'+opponent.playerId;
  if(!s.ruleFlags[key])call(s,'G13');
  s.ruleFlags[key]=true;
  if(s.matchTime+1e-8>=120)s.rules.habAwards[opponent.playerId]=true;
}

function canPin(pusher,victim,robots,blocked){
  const {r,intent}=pusher,rr=victim.r;
  if(toward(intent,r,rr.x,rr.z)<=.20||toward(victim.motion,r,rr.x,rr.z)>=.24)return false;
  const dx=rr.x-r.x,dz=rr.z-r.z,scale=.09/(Math.hypot(dx,dz)||1);
  const escape={...rr,x:rr.x+dx*scale,z:rr.z+dz*scale};
  return !!rr.climb||blocked(escape.x,escape.z,escape.heading)||!canTraverse(rr,escape)||
    robots.some(third=>third!==pusher&&third!==victim&&bumpersWithin(escape,third.r,0));
}

function startPin(pusher,victim){
  const {s,flags}=pusher,id=victim.s.playerId;
  flags.pins??={};
  const pin=flags.pins[id];
  if(pin&&pin.releasedAt==null)return;
  if(pin&&s.elapsed-pin.releasedAt+1e-8<PIN_RESET_SECONDS)call(s,'G18');
  flags.pins[id]={start:s.elapsed,next:s.elapsed+PIN_LIMIT_SECONDS};
}

export function judgeMatch(robots,previous,inputs,contacts,profileFor,blocked,dt){
  if(!active(robots[0])||!robots[0].rules)return;
  const pins=robots[0].rules.pins=[];
  const list=robots.map((s,i)=>{
    const r=s.robot,p=profileFor(s),input=inputs[s.playerId]||{};
    s.ruleFlags??={};
    const flags=s.ruleFlags,intent=driveIntent(s,p,input,r),edge=defenseEdge(r,s.alliance);
    if(edge&&!flags.defendingAt)flags.defendingAt=s.elapsed;
    if(!edge){delete flags.defendingAt;delete flags.forced;}
    const motion={x:(r.x-previous[i].x)/dt,z:(r.z-previous[i].z)/dt};
    return {s,r,p,previous:previous[i],flags,intent,motion,edge,extension:extension(s,p),pin:false};
  });

  for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
    const a=list[i],b=list[j];
    if(a.s.alliance===b.s.alliance)continue;
    const contact=contacts.some(([first,second])=>first===i&&second===j);
    // Tilted bumpers can be held just outside the solver's penetration range.
    if(!contact&&!bumpersNearContact(a.r,b.r,.025))continue;
    (a.touching??=[]).push(b.s.playerId);
    (b.touching??=[]).push(a.s.playerId);
    for(const [defender,opponent] of [[a,b],[b,a]]){
      const {s,r,flags}=defender,rr=opponent.r;
      const aligned=toward(opponent.intent,opponent.r,r.x,r.z);
      if(contact&&defender.edge&&!defenseEdge(defender.previous,s.alliance)&&aligned>.20)flags.forced=s.elapsed;
      const pressing=toward(defender.intent,r,rr.x,rr.z)>.18||toward(defender.motion,r,rr.x,rr.z)>.18;
      if((contact||pressing)&&ownHab(rr,opponent.s.alliance))recordHabContact(s,opponent.s);
    }
    const aPin=a.flags.pins?.[b.s.playerId],bPin=b.flags.pins?.[a.s.playerId];
    if((aPin&&aPin.releasedAt==null)||(bPin&&bPin.releasedAt==null))continue;
    const aCanPin=canPin(a,b,list,blocked),bCanPin=canPin(b,a,list,blocked);
    if(aCanPin&&(!bCanPin||ownHab(b.r,b.s.alliance)))startPin(a,b);
    else if(bCanPin&&(!aCanPin||ownHab(a.r,a.s.alliance)))startPin(b,a);
  }

  for(const item of list){
    const {s,r,p,flags,intent,edge,extension:reach}=item,teamSign=direction(s.alliance);
    const returning=flags.forced&&(s.elapsed-flags.forced<.20||teamSign*intent.x>.15);
    if(flags.forced&&!returning)delete flags.forced;
    const peers=list.filter(other=>other!==item&&other.s.alliance===s.alliance&&other.edge);
    const g9=edge&&!returning&&peers.some(peer=>peer.flags.defendingAt<flags.defendingAt||
      peer.flags.defendingAt===flags.defendingAt&&list.indexOf(peer)<list.indexOf(item));
    const g10=defenseWhole(r,s.alliance)&&!returning&&(reach.front>.01||reach.side>.01);
    judgeOnce(s,'storm',s.phase==='sandstorm'&&edge,'G3',true);
    const fullHab=ownHab(r,s.alliance)||ownHab(r,other(s.alliance));
    const height=r.y+Math.max(p.maxLevel>1?1.286:.876,r.lift+.156);
    const tooTall=fullHab&&height>1.9812;
    judgeOnce(s,'height',tooTall,'G12');
    judgeOnce(s,'bumper',!ownHab(r,s.alliance)&&r.climb&&r.y>.24&&r.climb.stage!=='retract','G23');
    judgeOnce(s,'reach',Math.max(reach.front,reach.side)>.762,'G24');
    if(s.phase==='endgame')judgeRocket(s,intent,dt);
    for(const opponent of list){
      if(s===opponent.s||s.alliance===opponent.s.alliance)continue;
      const otherId=opponent.s.playerId,rr=opponent.r;
      if(flags['hab'+otherId]&&!bumpersWithin(r,rr,.07)&&!bumpersNearContact(r,rr,.07))delete flags['hab'+otherId];
      const pin=flags.pins?.[otherId];
      if(pin){
        const retreat=toward(intent,r,rr.x,rr.z)<-.20&&toward(item.motion,r,rr.x,rr.z)<-.12;
        const chase=toward(opponent.intent,rr,r.x,r.z)>.20&&toward(opponent.motion,rr,r.x,r.z)>.12;
        if(pin.releasedAt==null&&retreat&&chase){delete flags.pins[otherId];continue;}
        if(pin.releasedAt==null&&bumpersSeparatedBy(r,rr,PIN_RELEASE_METERS))pin.releasedAt=s.elapsed;
        if(pin.releasedAt!=null){
          if(s.elapsed-pin.releasedAt+1e-8>=PIN_RESET_SECONDS){delete flags.pins[otherId];continue;}
        }else{
          item.pin=true;
          if(!item.touching?.includes(otherId))pin.pausedAt??=s.elapsed;
          else if(pin.pausedAt!=null){
            pin.pausedFor=(pin.pausedFor??0)+s.elapsed-pin.pausedAt;
            delete pin.pausedAt;
          }
          if(pin.pausedAt==null&&pinContactSeconds(pin,s.elapsed)+1e-8>=pin.next-pin.start){
            call(s,'G18',pin.next>pin.start+PIN_LIMIT_SECONDS&&(g9||g10));
            pin.lastFoulAt=s.elapsed;
            pin.next+=PIN_LIMIT_SECONDS;
          }
        }
        const fouled=pin.next>pin.start+PIN_LIMIT_SECONDS;
        pins.push({target:otherId,pinner:s.playerId,start:pin.start,
          releasedAt:pin.releasedAt,pausedAt:pin.pausedAt,pausedFor:pin.pausedFor,
          lastFoulAt:pin.lastFoulAt,foulContactSeconds:fouled?pin.next-pin.start-PIN_LIMIT_SECONDS:undefined,fouled});
      }
      if(reach.front>.02){
        const x=r.x+Math.sin(r.heading)*(.49+reach.front),z=r.z+Math.cos(r.heading)*(.49+reach.front),
          dx=x-rr.x,dz=z-rr.z,cs=Math.cos(rr.heading),sn=Math.sin(rr.heading),y=r.y+r.lift;
        const within=Math.abs(dx*cs-dz*sn)<.39&&Math.abs(dx*sn+dz*cs)<.43;
        judgeOnce(s,'frame'+otherId,within&&y>=rr.y+.20&&y<=rr.y+Math.max(.7,rr.lift+.13)&&
          (toward(intent,r,rr.x,rr.z)>.25||r.placementProgress>.15),'G20',true);
      }else delete flags['frame'+otherId];
    }
    if(item.pin){delete flags.defenseNext;continue;}
    if(((g9&&s.phase!=='sandstorm')||g10)&&s.elapsed+1e-8>=(flags.defenseNext||0)){
      const repeat=!!flags.defenseNext;
      call(s,g9?'G9':'G10',repeat&&g9&&g10,g9&&g10?{also:'G10'}:undefined);
      flags.defenseNext=s.elapsed+5;
    }else if(!g9&&!g10)delete flags.defenseNext;
  }
}
