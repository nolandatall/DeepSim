import {shipBays,normalizeShipPresets} from './ship-presets.js';
export function createShipSetup(root,onChange){
  let mode='match',alliance='red',presets={},lastAlliance=null,lastKey='';
  root.innerHTML='<summary>Cargo ship presets <span id="ship-summary"></span></summary><div class="ship-setup-content"><div><div class="ship-alliance"><button data-ship-alliance="red">Red ship</button><button data-ship-alliance="blue">Blue ship</button></div><div class="ship-diagram"><div id="ship-side-a" class="ship-side"></div><div class="ship-spine"><span>CARGO SHIP</span><span>Front →</span></div><div id="ship-side-b" class="ship-side"></div><div id="ship-front" class="ship-front"></div></div></div><div class="ship-preset-tools"><p>Click a bay to change its starting piece.</p><div><button id="ship-all-hatches" class="secondary-button">All NULL hatches</button><button id="ship-no-hatches" class="secondary-button">No hatches</button><button id="ship-default" class="text-button">Default</button></div><p id="ship-preset-rule" class="small-note"></p></div></div>';
  const change=next=>{presets=normalizeShipPresets(next,mode);onChange(presets);};
  root.addEventListener('click',e=>{const button=e.target.closest('button');if(!button)return;if(button.dataset.shipAlliance){alliance=button.dataset.shipAlliance;lastKey='';render(mode,lastAlliance,presets);return;}if(button.dataset.bay){const kinds=mode==='match'?['hatch','cargo']:['empty','hatch','cargo'];change({...presets,[button.dataset.bay]:kinds[(kinds.indexOf(presets[button.dataset.bay])+1)%kinds.length]});}});
  root.querySelector('#ship-all-hatches').addEventListener('click',()=>change({...presets,...Object.fromEntries(shipBays(alliance).map(b=>[b.id,'hatch']))}));
  root.querySelector('#ship-no-hatches').addEventListener('click',()=>change({...presets,...Object.fromEntries(shipBays(alliance).map(b=>[b.id,mode==='match'?'cargo':'empty']))}));
  root.querySelector('#ship-default').addEventListener('click',()=>{const next={...presets};for(const b of shipBays(alliance))delete next[b.id];change(next);});
  function render(nextMode,selectedAlliance,selection){
    mode=nextMode;presets=normalizeShipPresets(selection,mode);if(selectedAlliance!==lastAlliance){alliance=selectedAlliance;lastAlliance=selectedAlliance;}
    const key=JSON.stringify([mode,alliance,presets]);if(key===lastKey)return;lastKey=key;
    root.querySelectorAll('[data-ship-alliance]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.shipAlliance===alliance)));
    for(const id of ['ship-side-a','ship-side-b','ship-front'])root.querySelector('#'+id).replaceChildren();
    for(const bay of shipBays(alliance)){
      const value=presets[bay.id],button=document.createElement('button');button.className=`ship-bay ${value}`;button.dataset.bay=bay.id;button.disabled=mode==='match'&&bay.front;
      button.setAttribute('aria-label',`${alliance==='red'?'Red':'Blue'} ${bay.label}: ${value==='hatch'?'NULL hatch panel (0 pts)':value==='cargo'?'Cargo':'Empty'}${button.disabled?' (required)':''}`);
      button.innerHTML=`<small>${bay.label}</small><span class="bay-piece" aria-hidden="true"></span><strong>${value==='hatch'?'NULL hatch':value==='cargo'?'Cargo':'Empty'}</strong>`;
      root.querySelector(bay.front?'#ship-front':bay.row===0?'#ship-side-a':'#ship-side-b').append(button);
    }
    const hatches=shipBays(alliance).filter(b=>presets[b.id]==='hatch').length;root.querySelector('#ship-summary').textContent=`${alliance==='red'?'Red':'Blue'} · ${hatches} ${hatches===1?'hatch':'hatches'}`;
    root.querySelector('#ship-preset-rule').textContent=mode==='match'?'NULL hatches score 0. Preset cargo scores 3 when secured by a hatch during Sandstorm: 5 total with the new hatch. Unsecured preset cargo spills for 0 points.':'Sandbox allows empty bays, hatch panels, or cargo. Starting pieces add no sandbox points.';
  }
  return {render};
}
