import {AUTO_ACTIONS,AUTO_DIRECTIONS,normalizeAutoPlan} from './auto-plan.js';

const key='deepsim-auto-presets-v1';
const makeOption=(label,value)=>new Option(label,value);
export function createAutoEditor(dialog){
  const form=dialog.querySelector('form'),name=form.elements.presetName,picker=form.elements.preset,
    rows=dialog.querySelector('.auto-steps'),total=dialog.querySelector('output'),add=dialog.querySelector('[data-add]');
  let presets={};
  try{presets=JSON.parse(localStorage.getItem(key)||'{}')||{};}catch{/* Empty library. */}
  let apply;
  function refreshPicker(value=''){
    picker.replaceChildren(makeOption('Load a preset',''),...Object.keys(presets).map(name=>makeOption(name,name)));
    picker.value=value;
  }
  const read=()=>[...rows.children].map(row=>({
    duration:Number(row.querySelector('input').value),drive:row.querySelector('[aria-label="Drive"]').value,
    action:row.querySelector('[aria-label="Action at start"]').value
  }));
  function update(){
    const duration=read().reduce((sum,step)=>sum+step.duration,0);
    total.textContent=duration.toFixed(1)+' / 15 s';
    add.disabled=rows.children.length>=12;
    form.querySelector('[type="submit"]').disabled=duration>15.00001;
    form.querySelector('[data-save]').disabled=duration>15.00001;
  }
  function append(step={duration:1,drive:'wait',action:''}){
    const row=document.createElement('div');
    const time=document.createElement('input');
    time.type='number';time.min=.2;time.max=15;time.step=.1;time.required=true;time.value=step.duration;
    time.setAttribute('aria-label','Step duration in seconds');
    const drive=document.createElement('select'),action=document.createElement('select');
    drive.setAttribute('aria-label','Drive');action.setAttribute('aria-label','Action at start');
    drive.append(...Object.entries(AUTO_DIRECTIONS).map(([id,[name]])=>makeOption(name,id)));
    action.append(makeOption('No action',''),...Object.entries(AUTO_ACTIONS).map(([id,name])=>makeOption(name,id)));
    drive.value=step.drive;action.value=step.action;
    const remove=document.createElement('button');
    remove.type='button';remove.className='text-button';remove.textContent='Remove';
    remove.onclick=()=>{row.remove();update();};
    row.append(time,drive,action,remove);rows.append(row);update();
  }
  function show(steps){rows.replaceChildren();normalizeAutoPlan(steps).forEach(append);update();}
  add.onclick=()=>append();
  rows.oninput=update;
  picker.onchange=()=>{if(picker.value){name.value=picker.value;show(presets[picker.value]);}};
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.querySelector('[data-save]').onclick=()=>{
    if(!form.reportValidity())return;
    const label=name.value.trim();
    if(!label){name.focus();return;}
    presets={...presets,[label]:normalizeAutoPlan(read())};
    try{localStorage.setItem(key,JSON.stringify(presets));}catch{/* Available for this visit. */}
    refreshPicker(label);
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    const submit=form.querySelector('[type="submit"]');
    submit.disabled=true;
    try{if(await apply(normalizeAutoPlan(read())))dialog.close();}
    finally{update();}
  };
  return {open(steps,onApply){apply=onApply;name.value='';refreshPicker();show(steps);dialog.showModal();}};
}
