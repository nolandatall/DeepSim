import {listReplays,readReplay,removeReplay} from './replay-store.js';
export function createReplayLibrary(root,{onPlay,onDownload,onImport,onBack,robotName}){
  root.innerHTML='<div class="library-heading"><button class="main-menu-button" id="library-back">Main menu</button><div><span class="eyebrow gold">SAVED IN THIS BROWSER</span><h2>Replays</h2></div><span id="library-count" class="pill">0 / 10</span><button id="library-import" class="secondary-button">Import file</button></div><p class="library-note">Matches save automatically when they finish or you exit. The newest 10 replays stay here.</p><p id="library-status" role="status">Loading replays…</p><div id="replay-list" class="replay-list"></div>';
  root.querySelector('#library-back').addEventListener('click',onBack);root.querySelector('#library-import').addEventListener('click',onImport);
  const list=root.querySelector('#replay-list'),status=root.querySelector('#library-status');
  async function refresh(){
    status.hidden=false;status.textContent='Loading replays…';list.replaceChildren();
    try{
      const records=await listReplays();root.querySelector('#library-count').textContent=`${records.length} / 10`;
      status.hidden=records.length>0;status.textContent='No replays yet. Play a match or sandbox session to start your library.';
      for(const record of records){
        const card=document.createElement('article');card.className='saved-replay';card.dataset.replayId=record.id;
        const details=document.createElement('div'),title=document.createElement('h3'),info=document.createElement('p'),date=document.createElement('time');
        title.textContent=`${record.mode==='match'?'Match':'Sandbox'} · ${robotName(record.profileId)}`;
        const seconds=Math.floor(record.duration);info.textContent=`${record.alliance==='red'?'Red':'Blue'} alliance · ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
        date.textContent=new Date(record.createdAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});date.dateTime=new Date(record.createdAt).toISOString();details.append(title,info,date);
        const actions=document.createElement('div');actions.className='saved-replay-actions';
        for(const [label,action] of [['Play',async()=>onPlay(await readReplay(record.id))],['Download',async()=>onDownload(await readReplay(record.id))],['Delete',async()=>{if(confirm('Delete this saved replay?')){await removeReplay(record.id);await refresh();}}]]){
          const button=document.createElement('button');button.textContent=label;button.className=label==='Play'?'primary-button':'text-button';button.setAttribute('aria-label',`${label} ${title.textContent}, ${date.textContent}`);button.addEventListener('click',async()=>{button.disabled=true;try{await action();}catch(error){status.hidden=false;status.textContent=error.message||'Could not open this replay.';}finally{button.disabled=false;}});actions.append(button);
        }card.append(details,actions);list.append(card);
      }
    }catch(error){status.hidden=false;status.textContent=error.message||'Browser replay storage is unavailable.';}
  }
  return {refresh};
}
