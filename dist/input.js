// Keep movement keys independent of one-shot mechanism actions and key repeat.
export class DriverInput {
  constructor(){this.held=new Set();}
  down(code){const first=!this.held.has(code);this.held.add(code);return first;}
  up(code){this.held.delete(code);}
  clear(){this.held.clear();}
  sample(){
    const key=code=>Number(this.held.has(code));
    let forward=key('KeyW')-key('KeyS'),strafe=key('KeyA')-key('KeyD');
    const length=Math.max(1,Math.hypot(forward,strafe));
    return {forward:forward/length,strafe:strafe/length,turn:key('KeyJ')-key('KeyL')};
  }
}
