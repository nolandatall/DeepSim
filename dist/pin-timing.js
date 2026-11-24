export const PIN_LIMIT_SECONDS=5;
export const PIN_RELEASE_METERS=6*.3048;
export const PIN_RESET_SECONDS=3;
const FOUL_DISPLAY_SECONDS=1.5;

export function pinContactSeconds(pin,elapsed){
  return Math.min(elapsed,pin.pausedAt??elapsed)-pin.start-(pin.pausedFor??0);
}

export function showPinFoul(pin,elapsed){
  return pin.releasedAt==null&&pin.lastFoulAt!=null&&elapsed<pin.lastFoulAt+FOUL_DISPLAY_SECONDS;
}

export function pinProgress(pin,elapsed){
  if(pin.releasedAt!=null){
    const progress=Math.max(0,Math.min(1,(elapsed-pin.releasedAt)/PIN_RESET_SECONDS));
    return {progress,color:0x78d9ff};
  }
  if(showPinFoul(pin,elapsed))return {progress:1,color:0xff4c59};
  const fouledContact=pin.foulContactSeconds??0;
  const hold=fouledContact>0?FOUL_DISPLAY_SECONDS:0;
  const age=pinContactSeconds(pin,elapsed)-fouledContact-hold;
  const limit=PIN_LIMIT_SECONDS-hold;
  const progress=Math.max(0,Math.min(1,age/limit));
  return {progress:Math.min(.99,progress),color:progress>=.5?0xff4c59:0xffd374};
}
