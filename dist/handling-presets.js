const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const finite=(v,fallback)=>Number.isFinite(Number(v))&&v!==null&&v!==''?Number(v):fallback;
export function handlingDefaults(profile){return {speedScale:1,turnScale:1.45,alignTimeScale:1,acceleration:12,massKg:60,...profile.handling};}
export function normalizeHandling(profile,values={}){
 const d=handlingDefaults(profile);
 return {massKg:clamp(finite(values.massKg,d.massKg),35,85),speedScale:clamp(finite(values.speedScale,d.speedScale),.7,1.2),turnScale:clamp(finite(values.turnScale,d.turnScale),.75,2),alignTimeScale:clamp(finite(values.alignTimeScale,d.alignTimeScale),.5,2),acceleration:clamp(finite(values.acceleration,d.acceleration),6,18)};
}
// Per-archetype custom tuning stays independent while switching robots.
export function createHandlingPresets(profiles,initial={}){
 const saved=new Map(),profile=id=>profiles.find(p=>p.id===id)||profiles[0];
 for(const p of profiles)if(Object.hasOwn(initial,p.id))saved.set(p.id,normalizeHandling(p,initial[p.id]));
 return {get(id){const p=profile(id);return {...(saved.get(p.id)||handlingDefaults(p))};},set(id,values){const p=profile(id),next=normalizeHandling(p,values);saved.set(p.id,next);return {...next};},reset(id){const p=profile(id);saved.delete(p.id);return handlingDefaults(p);},snapshot(){return Object.fromEntries([...saved].map(([id,values])=>[id,{...values}]));}};
}

// Straight approach from 1 m to the alignment planner's 4.5 cm stop radius.
export const alignReferenceTime=profile=>profile.drive==='tank'?1.25:1;
