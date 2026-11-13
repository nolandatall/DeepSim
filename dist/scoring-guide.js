export const GUIDE_OPACITY=.85,GUIDE_GREEN='#39ff14',GUIDE_RED='#ff3030';
// This guide uses the exact active scoring target and readiness that Space uses.
export function sandstormScoringGuide(s,status){
  const visible=s.mode==='match'&&s.phase==='sandstorm'&&!!s.robot.held&&!!status.port&&Number.isFinite(status.distance)&&status.distance<=3.5;
  const ready=!status.willReject&&(!!status.ready||!!status.port&&s.assist?.portId===status.port.id);
  return {visible,ready,color:ready?GUIDE_GREEN:GUIDE_RED,opacity:GUIDE_OPACITY};
}
