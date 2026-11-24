import {showPinFoul} from './pin-timing.js';

const robotKeys=['x','y','z','heading','pitch','roll','lift','placementProgress'],pieceKeys=['x','y','z','rx','ry','rz','spin','squashX','squashY','squashZ'];
// Compare pooled scalar slots instead of allocating/stringifying a nested copy
// of every game piece and port on every animation callback.
export function createVisualChangeTracker(){
 const values=[];let length=0;
 return (s,screen,camera,revision,width,height)=>{let i=0,changed=false;
  const put=v=>{if(values[i]!==v){values[i]=v;changed=true;}i++;},number=v=>put(Math.round((v||0)*10000));
  for(const v of [screen,camera,revision,width,height,s.profileId,s.alliance,s.phase,s.selectedPiece,s.climbTarget,s.robot.held,s.robot.level])put(v);
  number(s.buddyDeployment);for(const k of robotKeys)number(s.robot[k]);
  for(const a of [s.robot.climb,s.assist,s.action]){put(a?.type);put(a?.stage);number(a?.time);number(a?.stageTime);if(a?.feet)for(const f of a.feet)number(f.y);}
  for(const p of s.ports){put(p.hatch);put(p.cargo);put(p.cooldown>0);}
  put(s.pieces.length);for(const p of s.pieces){put(p.kind);put(p.active);put(p.staged);if(p.active)for(const k of pieceKeys)number(p[k]);}
  for(const r of s.remoteRobots||[]){put(r.id);put(r.profileId);put(r.held);for(const key of robotKeys)number(r[key]);}
  put(s.remoteRobots?.length||0);
  const pins=s.rules?.pins;
  put(pins?.length||0);
  if(pins?.length){
    const time=s.pinTime??s.elapsed;
    number(pins.some(pin=>pin.pausedAt==null||pin.releasedAt!=null)?time:0);
    for(const pin of pins){
      put(pin.target);put(pin.pinner);put(showPinFoul(pin,time));number(pin.foulContactSeconds);
      number(pin.start);number(pin.releasedAt);number(pin.pausedAt);number(pin.pausedFor);
    }
  }
  for(const key of ['flights','partners']){put(s[key]?.length||0);for(const p of s[key]||[]){put(p.kind);put(p.id);put(p.portId);put(p.loaded);for(const k of ['x','y','z','heading','time'])number(p[k]);}}
  if(i!==length){length=i;values.length=i;changed=true;}return changed;
 };
}
