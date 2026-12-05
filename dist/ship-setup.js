import {shipBays,normalizeShipPresets} from './ship-presets.js';
export function createShipSetup(root,onChange,{allianceOnly=false}={}){
  let mode='match',alliance='red',presets={},lastAlliance=null,lastKey='';
  root.innerHTML='<summary>Cargo ship presets <span data-ship-part="summary"></span></summary><div class="ship-setup-content"><div><div class="ship-alliance"><button data-ship-alliance="red">Red ship</button><button data-ship-alliance="blue">Blue ship</button></div><div class="ship-diagram"><div data-ship-part="side-a" class="ship-side"></div><div class="ship-spine"><span>FIELD CENTER</span><span>Alliance wall →</span></div><div data-ship-part="side-b" class="ship-side"></div><div data-ship-part="front" class="ship-front"></div></div></div><div class="ship-preset-tools"><p>Click a bay to change its starting piece.</p><div><button data-ship-part="all-hatches" class="secondary-button">All NULL hatches</button><button data-ship-part="no-hatches" class="secondary-button">No hatches</button><button data-ship-part="default" class="text-button">Default</button></div><p data-ship-part="preset-rule" class="small-note"></p></div></div>';
  const part=name=>root.querySelector('[data-ship-part="'+name+'"]');
  root.querySelector('.ship-alliance').hidden=allianceOnly;
  if(allianceOnly){
    root.querySelector('.ship-preset-tools > p').textContent='Anyone on your alliance can edit your six side bays before the match. Front bays always start with cargo.';
    part('no-hatches').textContent='All cargo';
    part('default').hidden=true;
  }
  let busy=false;
  const change=next=>{
    if(busy)return;
    const normalized=normalizeShipPresets(next,mode);
    const updates=Object.fromEntries(Object.entries(normalized).filter(([id,value])=>presets[id]!==value));
    if(Object.keys(updates).length)onChange(normalized,updates);
  };
  function setBusy(value){
    busy=value;
    for(const button of root.querySelectorAll('button'))button.disabled=busy||button.hasAttribute('data-required');
  }
  root.addEventListener('click',e=>{const button=e.target.closest('button');if(!button)return;if(button.dataset.shipAlliance){alliance=button.dataset.shipAlliance;lastKey='';render(mode,lastAlliance,presets);return;}if(button.dataset.bay){const kinds=mode==='match'?['hatch','cargo']:['empty','hatch','cargo'];change({...presets,[button.dataset.bay]:kinds[(kinds.indexOf(presets[button.dataset.bay])+1)%kinds.length]});}});
  part('all-hatches').addEventListener('click',()=>change({...presets,...Object.fromEntries(shipBays(alliance).map(b=>[b.id,'hatch']))}));
  part('no-hatches').addEventListener('click',()=>change({...presets,...Object.fromEntries(shipBays(alliance).map(b=>[b.id,mode==='match'?'cargo':'empty']))}));
  part('default').addEventListener('click',()=>{const next={...presets};for(const b of shipBays(alliance))delete next[b.id];change(next);});
  function render(nextMode,selectedAlliance,selection){
    mode=nextMode;presets=normalizeShipPresets(selection,mode);if(selectedAlliance!==lastAlliance){alliance=selectedAlliance;lastAlliance=selectedAlliance;}
    const key=JSON.stringify([mode,alliance,presets]);if(key===lastKey)return;lastKey=key;
    root.querySelectorAll('[data-ship-alliance]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.shipAlliance===alliance)));
    for(const name of ['side-a','side-b','front'])part(name).replaceChildren();
    for(const bay of shipBays(alliance)){
      const value=presets[bay.id],button=document.createElement('button');button.className=`ship-bay ${value}`;button.dataset.bay=bay.id;const required=mode==='match'&&bay.front;button.toggleAttribute('data-required',required);button.disabled=busy||required;
      button.setAttribute('aria-label',`${alliance==='red'?'Red':'Blue'} ${bay.label}: ${value==='hatch'?'NULL hatch panel (0 pts)':value==='cargo'?'Cargo':'Empty'}${required?' (required)':''}`);
      button.innerHTML=`<small>${bay.label}</small><span class="bay-piece" aria-hidden="true"></span><strong>${value==='hatch'?'NULL hatch':value==='cargo'?'Cargo':'Empty'}</strong>`;
      part(bay.front?'front':bay.row===0?'side-a':'side-b').append(button);
    }
    const hatches=shipBays(alliance).filter(b=>presets[b.id]==='hatch').length;part('summary').textContent=`${alliance==='red'?'Red':'Blue'} · ${hatches} ${hatches===1?'hatch':'hatches'}`;
    part('preset-rule').textContent=mode==='match'?'NULL hatches score 0. Preset cargo scores 3 when secured by a hatch during Sandstorm: 5 total with the new hatch. Unsecured preset cargo spills for 0 points.':'Sandbox allows empty bays, hatch panels, or cargo. Starting pieces add no sandbox points.';
  }
  return {render,setBusy};
}
