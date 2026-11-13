export const REPLAY_LIMIT=10;
export function replayMetadata(data,id,context={},now=Date.now()){
  if(!data?.frames?.length)throw Error('This replay has no frames.');
  const first=data.frames[0],last=data.frames.at(-1),s=last.state;
  return {id,createdAt:context.createdAt||now,updatedAt:now,title:context.title||`${context.mode==='match'?'Match':'Sandbox'} · ${context.robotName||s.profileId}`,mode:context.mode||'sandbox',profileId:s.profileId,alliance:s.alliance,duration:Math.max(0,last.time-first.time),frameCount:data.frames.length};
}
export function replayEvictions(records,limit=REPLAY_LIMIT){return records.slice().sort((a,b)=>b.updatedAt-a.updatedAt||b.createdAt-a.createdAt||b.id.localeCompare(a.id)).slice(limit).map(r=>r.id);}
let connection;
function openDatabase(){
  if(!connection)connection=new Promise((resolve,reject)=>{
    const request=indexedDB.open('deepspacesim-replays',1);
    request.onupgradeneeded=()=>{request.result.createObjectStore('replays',{keyPath:'id'});request.result.createObjectStore('recordings',{keyPath:'id'});};
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();connection=null;};resolve(db);};
    request.onerror=()=>{connection=null;reject(request.error||Error('Browser replay storage is unavailable.'));};
    request.onblocked=()=>{connection=null;reject(Error('Close another simulator tab and try again.'));};
  });return connection;
}
export async function listReplays(){const db=await openDatabase();return new Promise((resolve,reject)=>{const request=db.transaction('replays').objectStore('replays').getAll();request.onsuccess=()=>resolve(request.result.sort((a,b)=>b.updatedAt-a.updatedAt));request.onerror=()=>reject(request.error);});}
export async function readReplay(id){const db=await openDatabase();return new Promise((resolve,reject)=>{const request=db.transaction('recordings').objectStore('recordings').get(id);request.onsuccess=()=>request.result?resolve(request.result.data):reject(Error('This replay is no longer available.'));request.onerror=()=>reject(request.error);});}
export async function saveReplay(data,id,context={}){
  const db=await openDatabase(),metadata=replayMetadata(data,id,context);
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['replays','recordings'],'readwrite'),meta=tx.objectStore('replays'),recordings=tx.objectStore('recordings');
    meta.put(metadata);recordings.put({id,data});
    const all=meta.getAll();all.onsuccess=()=>{for(const expired of replayEvictions(all.result)){meta.delete(expired);recordings.delete(expired);}};
    tx.oncomplete=()=>resolve(metadata);tx.onabort=tx.onerror=()=>reject(tx.error||Error('Could not save this replay in the browser.'));
  });
}
export async function removeReplay(id){const db=await openDatabase();return new Promise((resolve,reject)=>{const tx=db.transaction(['replays','recordings'],'readwrite');tx.objectStore('replays').delete(id);tx.objectStore('recordings').delete(id);tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);});}
