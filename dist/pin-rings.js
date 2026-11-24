import * as THREE from './vendor/three.module.js';
import {guardrailSafeZ} from './engine.js';
import {pinProgress} from './pin-timing.js';

const segments=96;
const priority=pin=>pin.releasedAt!=null?0:pin.pausedAt!=null?1:2;

export function createPinRings(scene){
  const rings=[];

  function ring(){
    const group=new THREE.Group();
    group.rotation.x=-Math.PI/2;
    const track=new THREE.Mesh(new THREE.RingGeometry(.700,.794,segments),
      new THREE.MeshBasicMaterial({color:0x3e4b61,side:THREE.DoubleSide,transparent:true,opacity:.75,depthTest:false,depthWrite:false}));
    const arc=new THREE.Mesh(new THREE.RingGeometry(.710,.784,segments,1,Math.PI/2),
      new THREE.MeshBasicMaterial({side:THREE.DoubleSide,transparent:true,opacity:.92,depthTest:false,depthWrite:false}));
    // Keep the countdown readable from either driver's side of the contact.
    track.renderOrder=6;
    arc.renderOrder=7;
    group.add(track,arc);
    scene.add(group);
    return {group,arc};
  }

  return function draw(s,screen){
    for(const {group} of rings)group.visible=false;
    const pins=s.rules?.pins;
    if(screen!=='game'||!pins?.length||!['teleop','endgame','sandstorm'].includes(s.phase))return;
    const visible=new Map();
    for(const pin of pins){
      const current=visible.get(pin.target);
      if(!current||priority(pin)>priority(current)||
        priority(pin)===priority(current)&&pin.start<current.start)visible.set(pin.target,pin);
    }
    let index=0;
    for(const [id,pin] of visible){
      const robot=id===s.playerId?s.robot:s.remoteRobots?.find(peer=>peer.id===id);
      if(!robot)continue;
      const {group,arc}=rings[index]??=ring();
      index++;
      const {progress,color}=pinProgress(pin,s.pinTime??s.elapsed);
      group.position.set(robot.x,robot.y+.022,guardrailSafeZ(robot.z,robot.heading));
      group.visible=true;
      arc.material.color.setHex(color);
      arc.geometry.setDrawRange(0,6*Math.ceil(progress*segments));
    }
  };
}
