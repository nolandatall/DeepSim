const dropdowns=new WeakMap();
let nextId=0,openDropdown;

export function closeDropdown(){openDropdown?.close();}

function observeDropdowns(){
  document.addEventListener('pointerdown',event=>{
    if(openDropdown&&!openDropdown.contains(event.target))closeDropdown();
  },true);
  document.addEventListener('scroll',event=>{
    if(openDropdown&&!openDropdown.menu.contains(event.target))openDropdown.position();
  },true);
  window.addEventListener('resize',()=>openDropdown?.position());
  document.addEventListener('close',event=>{
    if(openDropdown&&event.target.contains(openDropdown.menu))closeDropdown();
  },true);
}

export function enhanceDropdown(select){
  if(dropdowns.has(select))return dropdowns.get(select).trigger;
  const menu=document.createElement('span');
  if(typeof menu.showPopover!=='function'||select.multiple||select.size>1)return select;
  if(nextId===0)observeDropdowns();
  const wrapper=document.createElement('span'),trigger=document.createElement('button');
  const id='dropdown-'+(++nextId),labels=[...select.labels];
  const label=select.getAttribute('aria-label')||labels.map(node=>{
    const copy=node.cloneNode(true);
    copy.querySelector('select')?.remove();
    return copy.textContent.trim();
  }).join(' ');
  wrapper.className='dropdown';
  trigger.className='dropdown-trigger';
  trigger.type='button';trigger.id=id;trigger.setAttribute('role','combobox');
  trigger.setAttribute('aria-expanded','false');
  trigger.setAttribute('aria-label',label);
  trigger.setAttribute('aria-controls',id+'-options');
  menu.className='dropdown-menu';
  menu.id=id+'-options';menu.setAttribute('popover','manual');
  menu.setAttribute('role','listbox');menu.setAttribute('aria-label',label);
  select.before(wrapper);
  wrapper.append(trigger,select,menu);
  select.hidden=true;
  for(const node of labels)node.htmlFor=id;
  let active=-1,items=[],query='',typedAt=0;

  function close(){
    if(openDropdown!==dropdown)return;
    menu.hidePopover();
    trigger.setAttribute('aria-expanded','false');
    trigger.removeAttribute('aria-activedescendant');
    openDropdown=undefined;
    active=-1;query='';
  }
  function sync(){
    const text=select.selectedOptions[0]?.label||'';
    if(trigger.textContent!==text)trigger.textContent=text;
    const disabled=select.matches(':disabled');
    if(trigger.disabled!==disabled)trigger.disabled=disabled;
    if(openDropdown!==dropdown)return;
    if(trigger.disabled){close();return;}
    items.forEach((item,index)=>{
      item.setAttribute('aria-selected',String(select.selectedIndex===index));
      item.setAttribute('aria-disabled',String(select.options[index]?.disabled??true));
    });
  }
  function position(){
    const box=trigger.getBoundingClientRect();
    if(!box.width||box.bottom<0||box.top>innerHeight){close();return;}
    const below=innerHeight-box.bottom-8,above=box.top-8;
    const up=below<Math.min(menu.scrollHeight+10,256)&&above>below;
    const width=Math.min(innerWidth-16,Math.max(box.width,176));
    menu.style.left=Math.max(8,Math.min(box.left,innerWidth-width-8))+'px';
    menu.style.width=width+'px';
    menu.style.top=up?'auto':box.bottom+4+'px';
    menu.style.bottom=up?innerHeight-box.top+4+'px':'auto';
    menu.style.setProperty('--dropdown-room',Math.max(40,up?above:below)+'px');
  }
  const enabled=index=>!!select.options[index]&&!select.options[index].disabled;
  const enabledIndexes=()=>items.map((_,index)=>index).filter(enabled);
  function highlight(index){
    if(index===undefined||!enabled(index))return;
    items[active]?.classList.remove('active');
    active=index;
    const item=items[active];
    item.classList.add('active');trigger.setAttribute('aria-activedescendant',item.id);
    if(item.offsetTop<menu.scrollTop)menu.scrollTop=item.offsetTop;
    else if(item.offsetTop+item.offsetHeight>menu.scrollTop+menu.clientHeight)menu.scrollTop=item.offsetTop+item.offsetHeight-menu.clientHeight;
  }
  function open(){
    if(trigger.disabled||openDropdown===dropdown)return;
    closeDropdown();
    items=[...select.options].map((option,index)=>{
      const item=document.createElement('span');
      item.id=`${id}-option-${index}`;item.dataset.option=index;
      item.setAttribute('role','option');item.textContent=option.label;
      return item;
    });
    menu.replaceChildren(...items);
    menu.showPopover();openDropdown=dropdown;
    trigger.setAttribute('aria-expanded','true');
    sync();position();
    highlight(enabled(select.selectedIndex)?select.selectedIndex:enabledIndexes()[0]);
  }
  function choose(index){
    if(!enabled(index))return;
    close();
    trigger.focus({preventScroll:true});
    if(select.selectedIndex===index)return;
    select.selectedIndex=index;sync();
    select.dispatchEvent(new Event('input',{bubbles:true}));
    select.dispatchEvent(new Event('change',{bubbles:true}));
  }
  trigger.onclick=()=>{
    if(openDropdown===dropdown)close();
    else{trigger.focus({preventScroll:true});open();}
  };
  trigger.addEventListener('blur',close);
  menu.addEventListener('mousedown',event=>event.preventDefault());
  menu.addEventListener('click',event=>{
    event.preventDefault();
    const item=event.target.closest('[data-option]');
    if(item)choose(Number(item.dataset.option));
  });
  trigger.addEventListener('keydown',event=>{
    if(event.metaKey||event.ctrlKey||event.altKey)return;
    const key=event.key,expanded=openDropdown===dropdown;
    if(key==='Tab'){close();return;}
    if(key==='Escape'&&!expanded)return;
    if(!['Enter',' ','ArrowDown','ArrowUp','Home','End','Escape'].includes(key)&&key.length!==1)return;
    event.preventDefault();
    if(key==='Escape'){close();return;}
    if(key==='Enter'||key===' '){
      if(event.repeat)return;
      if(expanded)choose(active);else open();
      return;
    }
    open();
    const indexes=enabledIndexes(),index=indexes.indexOf(active);
    if(key==='Home')highlight(indexes[0]);
    else if(key==='End')highlight(indexes.at(-1));
    else if(expanded&&key==='ArrowDown')highlight(indexes[index+1]);
    else if(expanded&&key==='ArrowUp')highlight(indexes[index-1]);
    else if(key.length===1){
      const now=performance.now();
      query=(now-typedAt>700?'':query)+key.toLowerCase();typedAt=now;
      const repeated=[...query].every(char=>char===query[0]);
      const candidates=repeated?[...indexes.slice(index+1),...indexes.slice(0,index+1)]:indexes;
      highlight(candidates.find(option=>items[option].textContent.toLowerCase().startsWith(repeated?query[0]:query)));
    }
  });
  select.addEventListener('input',sync);
  select.addEventListener('change',sync);
  const dropdown={trigger,menu,sync,position,close,contains:target=>wrapper.contains(target)};
  dropdowns.set(select,dropdown);sync();
  return trigger;
}

export function enhanceDropdowns(root){root.querySelectorAll('select').forEach(enhanceDropdown);}
export function syncDropdown(select){dropdowns.get(select)?.sync();}
