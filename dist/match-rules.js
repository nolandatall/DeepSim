import {SHIP_AFT} from './ship-layout.js';
import {ROBOT_HALF_WIDTH,ROBOT_HALF_LENGTH,ROBOT_CONTACT_MARGIN} from './hab.js';
import {BUDDY_FRAME,buddyFramePose} from './buddy-platforms.js';
import {bumpersNearContact,bumpersSeparatedBy,bumpersWithin} from './robot-contacts.js';
import {PIN_LIMIT_SECONDS,PIN_RELEASE_METERS,PIN_RESET_SECONDS} from './pin-timing.js';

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
export const newMatchRules=()=>({points:{red:0,blue:0},rocketRP:{},habAwards:{},cards:{},latest:null,calls:0});

export const descriptions={
  G3:'Crossed the defense line in Sandstorm',G9:'Extra defender',G10:'Mechanism extended on defense',
  G11:'Cargo launched on defense',G12:'Robot above the HAB height limit',G13:'Contact in opponent HAB',
  G14:'Partner carried outside own HAB',
  G16:'Opponent rocket contact in final 20 seconds',G18:'Pinning an opponent',G20:'Mechanism contact inside opponent frame',
  G23:'Climb lifted bumpers outside own HAB',G24:'Mechanism extended more than 30 inches'
};

function call(s,rule,tech=false,{card,cardOnly=false,...extra}={}){
  const ledger=s.rules,beneficiary=other(s.alliance),points=cardOnly?0:tech?10:3;
  if(card){
    const seat=s.matchType==='playoff'?s.alliance:s.playerId??'local';
    const previous=ledger.cards[seat];
    card=previous?'red':card;
    ledger.cards[seat]=card;
  }
  ledger.points[beneficiary]+=points;
  s.score[beneficiary]+=points;
  ledger.latest={id:++ledger.calls,rule,team:s.alliance,beneficiary,points,time:s.elapsed,card,...extra};
  if(rule==='G16')ledger.rocketRP[beneficiary]=true;
}
export function judgeCargoLaunch(s){
  if(s.rules&&inDefenseZone(s))call(s,'G11');
}

function judgeOnce(s,key,condition,rule,tech=false,extra){
  const flags=s.ruleFlags;
  if(condition){
    if(!flags[key])call(s,rule,tech,extra);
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
function rocketGap(r,x,z){
  const dx=x-r.x,dz=z-r.z,cs=Math.cos(r.heading),sn=Math.sin(r.heading);
  return Math.hypot(Math.max(0,Math.abs(dx*cs-dz*sn)-ROBOT_HALF_WIDTH),
    Math.max(0,Math.abs(dx*sn+dz*cs)-ROBOT_HALF_LENGTH))-.51;
}
function judgeRocket(s,intent,dt){
  const r=s.robot,flags=s.ruleFlags,x=direction(other(s.alliance))*2.44;
  for(const z of [-3.55,3.55]){
    const key='rocket'+z;
    if(s.matchType!=='qualification'||s.matchTime+1e-8<130||Math.abs(r.z-z)>1.2||
      Math.abs(r.x-x)>1.2||rocketGap(r,x,z)>.024){delete flags[key];continue;}
    // Intent and sustained pressure distinguish a drive-by from interference.
    const pushing=toward(intent,r,x,z)>.18||Math.abs(intent.turn)>.35&&rocketGap(r,x,z)<.008;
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

  // Read the same bumper contacts used for physical collision response.
  for(const [i,j,contact] of contacts){
    const a=list[i],b=list[j];
    if(a.s.alliance===b.s.alliance)continue;
    for(const [defender,opponent] of [[a,b],[b,a]]){
      const {s,r,flags}=defender,otherId=opponent.s.playerId;
      const aligned=toward(opponent.intent,opponent.r,r.x,r.z);
      if(defender.edge&&!defenseEdge(defender.previous,s.alliance)&&aligned>.20)flags.forced=s.elapsed;
      if(ownHab(opponent.r,opponent.s.alliance))recordHabContact(s,opponent.s);
      const victimSpeed=toward(opponent.motion,r,opponent.r.x,opponent.r.z);
      const dx=opponent.r.x-r.x,dz=opponent.r.z-r.z,norm=Math.hypot(dx,dz)||1;
      const escape={...opponent.r,x:opponent.r.x+dx/norm*.09,z:opponent.r.z+dz/norm*.09};
      const trapped=blocked(escape.x,escape.z,escape.heading)||list.some(third=>third!==defender&&third!==opponent&&bumpersWithin(escape,third.r,0));
      if(contact.depth>0&&toward(defender.intent,r,opponent.r.x,opponent.r.z)>.20&&victimSpeed<.24&&
        (trapped||toward(opponent.intent,opponent.r,r.x,r.z)>.20)){
        flags.pins??={};
        flags.pins[otherId]??={start:s.elapsed,next:s.elapsed+PIN_LIMIT_SECONDS};
        const pin=flags.pins[otherId];
        if(pin.releasedAt!=null){
          if(s.elapsed-pin.releasedAt+1e-8<PIN_RESET_SECONDS)call(s,'G18');
          flags.pins[otherId]={start:s.elapsed,next:s.elapsed+PIN_LIMIT_SECONDS};
        }
      }
    }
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
    judgeOnce(s,'height',tooTall,'G12',false,{card:s.robot.climb||flags.previousHeight?'yellow':undefined});
    if(tooTall)flags.previousHeight=true;
    judgeOnce(s,'carried',teamSign*r.x+projection(r)<habLine&&s.partners.some(p=>p.loaded),'G14',false,{card:'yellow',cardOnly:true});
    judgeOnce(s,'bumper',!ownHab(r,s.alliance)&&r.climb&&r.y>.24&&r.climb.stage!=='retract','G23');
    judgeOnce(s,'reach',Math.max(reach.front,reach.side)>.762,'G24');
    if(s.phase==='endgame')judgeRocket(s,intent,dt);
    for(const opponent of list){
      if(s===opponent.s||s.alliance===opponent.s.alliance)continue;
      const otherId=opponent.s.playerId,rr=opponent.r;
      // The ramp changes bumper height at the facing edges. A pressing robot
      // within contact tolerance can be stopped short of solver penetration.
      const pressing=toward(intent,r,rr.x,rr.z)>.18||toward(item.motion,r,rr.x,rr.z)>.18;
      if(pressing&&ownHab(rr,opponent.s.alliance)&&bumpersNearContact(r,rr,.025))recordHabContact(s,opponent.s);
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
          if(s.elapsed+1e-8>=pin.next){
            call(s,'G18',pin.next>pin.start+PIN_LIMIT_SECONDS&&(g9||g10));
            pin.next+=PIN_LIMIT_SECONDS;
          }
          if(!pin.red&&s.elapsed-pin.start>15){call(s,'G18',false,{card:'red',cardOnly:true});pin.red=true;}
        }
        pins.push({target:otherId,pinner:s.playerId,start:pin.start,
          releasedAt:pin.releasedAt,fouled:pin.next>pin.start+PIN_LIMIT_SECONDS});
      }
      if(reach.front>.02){
        const x=r.x+Math.sin(r.heading)*(.49+reach.front),z=r.z+Math.cos(r.heading)*(.49+reach.front),
          dx=x-rr.x,dz=z-rr.z,cs=Math.cos(rr.heading),sn=Math.sin(rr.heading),y=r.y+r.lift;
        const within=Math.abs(dx*cs-dz*sn)<.39&&Math.abs(dx*sn+dz*cs)<.43;
        judgeOnce(s,'frame'+otherId,within&&y>=rr.y+.20&&y<=rr.y+Math.max(.7,rr.lift+.13)&&
          (toward(intent,r,rr.x,rr.z)>.25||r.placementProgress>.15),'G20',true,{card:'yellow'});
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
