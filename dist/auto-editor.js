import {AUTO_ACTIONS,AUTO_DIRECTIONS,AUTO_MAX_COMMANDS,AUTO_MAX_TICKS,AUTO_TICK_RATE,autoPathTicks,normalizeAutoPlan} from './auto-plan.js';

const storageKey='deepsim-auto-presets-v1';
const maxSeconds=AUTO_MAX_TICKS/AUTO_TICK_RATE;
const commandOptions=[
  ...Object.entries(AUTO_DIRECTIONS).map(([id,[label]])=>['drive:'+id,label]),
  ...Object.entries(AUTO_ACTIONS).map(([id,label])=>['action:'+id,label])
];
const planKey=plan=>JSON.stringify(normalizeAutoPlan(plan));
const control=(label,handler)=>{
  const button=document.createElement('button');
  button.type='button';button.className='text-button';button.textContent=label;
  button.onclick=handler;
  return button;
};

export function createAutoEditor(dialog){
  const form=dialog.querySelector('form'),name=form.elements.presetName,rows=dialog.querySelector('.auto-steps'),
    total=dialog.querySelector('output'),add=form.querySelector('[data-add]'),record=form.querySelector('[data-record]'),full=form.querySelector('[data-record-full]'),
    test=form.querySelector('[data-test]'),save=form.querySelector('[data-save]'),submit=form.querySelector('[type="submit"]'),
    status=form.querySelector('[data-auto-status]');
  let presets={};
  try{
    const stored=JSON.parse(localStorage.getItem(storageKey)||'{}');
    if(stored&&typeof stored==='object'&&!Array.isArray(stored))presets=stored;
  }catch{/* Empty library. */}
  const selectors=new Set();
  let apply,run;
  function read(){
    return Array.from(rows.children,row=>row.readCommand());
  }
  function update(){
    const commands=read(),seconds=commands.reduce((sum,step)=>sum+step.duration,0);
    const valid=form.checkValidity()&&seconds<=maxSeconds+1e-8;
    total.textContent=seconds.toFixed(2).replace(/0$/,'')+' / '+maxSeconds+' s';
    add.disabled=commands.length>=AUTO_MAX_COMMANDS||seconds+.2>maxSeconds+1e-8;
    record.disabled=!valid||commands.length>=AUTO_MAX_COMMANDS||maxSeconds-seconds<1/AUTO_TICK_RATE-1e-8;
    test.disabled=save.disabled=!valid||!commands.length;
    submit.disabled=!valid;
    Array.from(rows.children).forEach((row,index)=>{
      row.querySelector('[data-earlier]').disabled=index===0;
      row.querySelector('[data-later]').disabled=index===rows.children.length-1;
    });
  }
  function append(step){
    const row=document.createElement('div');
    if(step.drive==='path'){
      const label=document.createElement('strong');
      label.className='auto-recorded-path';
      label.textContent=step.events?.length?'Recorded drive and actions':'Recorded drive path';
      if(step.events?.length){
        const actions=document.createElement('small');
        actions.textContent=step.events.map(([,action])=>AUTO_ACTIONS[action]).join(' · ');
        label.append(actions);
      }
      const duration=document.createElement('span');
      duration.textContent=(autoPathTicks(step.path)/AUTO_TICK_RATE).toFixed(2)+' s';
      row.append(label,duration);
      row.readCommand=()=>step;
    }else{
      const command=document.createElement('select'),time=document.createElement('input');
      command.setAttribute('aria-label','Command');
      command.append(...commandOptions.map(([value,label])=>new Option(label,value)));
      if(step.drive!=='wait'&&step.action){
        command.append(new Option(AUTO_ACTIONS[step.action]+' + '+AUTO_DIRECTIONS[step.drive][0],'combined'));
        command.value='combined';
      }else command.value=step.action?'action:'+step.action:'drive:'+step.drive;
      time.type='number';time.min=.2;time.max=15;time.step=.1;time.required=true;time.value=step.duration;
      time.setAttribute('aria-label','Command duration in seconds');
      row.readCommand=()=>{
        const [type,key]=command.value.split(':');
        return {duration:Number(time.value),drive:type==='drive'?key:type==='combined'?step.drive:'wait',
          action:type==='action'?key:type==='combined'?step.action:''};
      };
      row.append(command,time);
    }
    const tools=document.createElement('div');
    tools.className='auto-command-actions';
    const earlier=control('↑',()=>{const previous=row.previousElementSibling;if(previous)rows.insertBefore(row,previous);update();earlier.focus();});
    const later=control('↓',()=>{const next=row.nextElementSibling;if(next)rows.insertBefore(next,row);update();later.focus();});
    earlier.dataset.earlier='';earlier.setAttribute('aria-label','Move command earlier');
    later.dataset.later='';later.setAttribute('aria-label','Move command later');
    tools.append(earlier,later,control('Remove',()=>{row.remove();update();}));
    row.append(tools);rows.append(row);update();
  }
  function refreshSelector(select,plan){
    const options=Object.keys(presets),current=planKey(plan),selected=options.findIndex(label=>planKey(presets[label])===current);
    // Keep the DOM stable during lobby refreshes so the open menu can be used.
    const key=JSON.stringify([options,selected,!!plan?.length]);
    if(select.dataset.library!==key){
      select.dataset.library=key;
      select.replaceChildren(new Option('Manual driving',''),...options.map((label,index)=>new Option(label,String(index))));
      if(plan?.length&&selected===-1)select.append(new Option('Current routine','current'));
    }
    const value=selected>=0?String(selected):plan?.length?'current':'';
    if(select.value!==value)select.value=value;
  }
  add.onclick=()=>{
    const remaining=maxSeconds-read().reduce((sum,step)=>sum+step.duration,0);
    append({duration:Math.min(1,Math.floor(remaining*10+1e-8)/10),drive:'wait',action:''});
    rows.lastElementChild.querySelector('select').focus();
  };
  rows.oninput=update;
  form.querySelector('[data-close]').onclick=()=>dialog.close();
  function launch(mode){
    if(mode!=='full'&&!form.reportValidity())return;
    dialog.close();
    run(mode,mode==='full'?[]:normalizeAutoPlan(read()),command=>{
      if(command){
        if(mode==='full')rows.replaceChildren();
        append(command);
      }
      dialog.showModal();
      (command?name:mode==='test'?test:mode==='full'?full:record).focus();
    });
  }
  test.onclick=()=>launch('test');
  record.onclick=()=>launch('record');
  full.onclick=()=>launch('full');
  save.onclick=()=>{
    if(!form.reportValidity())return;
    const label=name.value.trim();
    if(!label){name.focus();return;}
    presets={...presets,[label]:normalizeAutoPlan(read())};
    try{localStorage.setItem(storageKey,JSON.stringify(presets));status.textContent='Preset saved.';}
    catch{status.textContent='Preset saved for this visit.';}
    for(const refresh of selectors)refresh();
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    submit.disabled=true;
    try{if(await apply(normalizeAutoPlan(read())))dialog.close();}
    finally{update();}
  };
  return {
    bindPresets(select,getPlan,onApply){
      const refresh=()=>refreshSelector(select,getPlan());
      selectors.add(refresh);
      select.onchange=async()=>{
        const value=select.value;
        if(value==='current')return;
        select.disabled=true;
        try{await onApply(value===''?[]:normalizeAutoPlan(presets[Object.keys(presets)[Number(value)]]));}
        finally{select.disabled=false;refresh();}
      };
      refresh();
      return refresh;
    },
    open(steps,onApply,onRun){
      apply=onApply;run=onRun;
      const plan=normalizeAutoPlan(steps),current=planKey(plan);
      name.value=Object.keys(presets).find(label=>plan.length&&planKey(presets[label])===current)||'';
      status.textContent='';
      rows.replaceChildren();plan.forEach(append);update();
      dialog.showModal();
    }
  };
}
