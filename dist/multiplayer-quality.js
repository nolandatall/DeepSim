export function createMultiplayerQuality(){
  let ratio=0,over=0,under=0;
  return {
    sample({width,height,deviceScale,hertz,dt}){
      const area=Math.max(1,width*height);
      const ceiling=Math.min(deviceScale,1.15,Math.max(.5,Math.sqrt(1_650_000/area)));
      const initial=Math.max(.5,Math.sqrt(1_050_000/area));
      ratio=Math.min(ceiling,ratio||initial);
      if(dt>1.22/hertz&&dt<.10){over++;under=0;}
      else if(dt<1.06/hertz){over=Math.max(0,over-1);under++;}
      else {over=Math.max(0,over-1);under=0;}
      if(over>=12){ratio=Math.max(Math.min(ceiling,.5),ratio*.85);over=0;}
      if(under>=180){ratio=Math.min(ceiling,ratio+.04);under=0;}
      return ratio;
    },
    reset(){ratio=over=under=0;}
  };
}
