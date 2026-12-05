// Keep movement keys independent of one-shot mechanism actions and key repeat.
export class DriverInput {
  constructor(){this.held=new Set();this.precisionKeys=new Set();}
  down(code){const first=!this.held.has(code);this.held.add(code);return first;}
  up(code){this.held.delete(code);}
  setPrecision(code,pressed){
    if(pressed)this.precisionKeys.add(code);
    else this.precisionKeys.delete(code);
  }
  get precision(){return this.precisionKeys.size>0;}
  clear(){this.held.clear();this.precisionKeys.clear();}
  sample(pad={},precisionSpeed=100){
    const key=code=>Number(this.held.has(code));
    const clamp=value=>Math.max(-1,Math.min(1,value));
    // Keep the keyboard's normalized diagonal input when also using a controller.
    let forward=key('KeyW')-key('KeyS'),strafe=key('KeyA')-key('KeyD');
    const keyboardLength=Math.max(1,Math.hypot(forward,strafe));
    forward=clamp(forward/keyboardLength+(pad.forward||0));
    strafe=clamp(strafe/keyboardLength+(pad.strafe||0));
    const length=Math.max(1,Math.hypot(forward,strafe));
    const scale=this.precision?precisionSpeed/100:1;
    return {forward:forward/length*scale,strafe:strafe/length*scale,turn:clamp(key('KeyJ')-key('KeyL')+(pad.turn||0))*scale};
  }
}
