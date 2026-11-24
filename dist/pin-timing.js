export const PIN_LIMIT_SECONDS=5;
export const PIN_RELEASE_METERS=6*.3048;
export const PIN_RESET_SECONDS=3;

export function pinContactSeconds(pin,elapsed){
  return Math.min(elapsed,pin.pausedAt??elapsed)-pin.start-(pin.pausedFor??0);
}

export function pinProgress(pin,elapsed){
  const released=pin.releasedAt!=null;
  const age=released?elapsed-pin.releasedAt:pinContactSeconds(pin,elapsed);
  const limit=released?PIN_RESET_SECONDS:PIN_LIMIT_SECONDS;
  const progress=Math.max(0,Math.min(1,age/limit));
  if(released)return {progress,color:0x78d9ff};
  return {progress:pin.fouled?1:Math.min(.99,progress),color:progress>=.5||pin.fouled?0xff4c59:0xffd374};
}
