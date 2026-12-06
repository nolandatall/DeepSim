import {AUTO_ACTIONS,AUTO_DIRECTIONS,AUTO_MAX_COMMANDS,AUTO_MAX_TICKS,AUTO_TICK_RATE,autoCommandTicks,autoPathTicks,isFullAutoRecording,normalizeAutoPlan} from './auto-plan.js';
import {createAutoPreview} from './auto-preview.js';
import {enhanceDropdown} from './dropdown.js';

const storageKey='deepsim-auto-presets-v1';
const pathStorageKey='deepsim-auto-paths-v1';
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
function loadLibrary(key){
  try{
    const stored=JSON.parse(localStorage.getItem(key)||'{}');
    if(stored&&typeof stored==='object'&&!Array.isArray(stored))return stored;
  }catch{/* Empty library. */}
  return {};
}

export function createAutoEditor(dialog){
  const form=dialog.querySelector('form'),name=form.elements.presetName,rows=dialog.querySelector('.auto-steps'),
    total=form.querySelector('.auto-toolbar output'),add=form.querySelector('[data-add]'),record=form.querySelector('[data-record]'),full=dialog.querySelector('[data-record-full]'),
    test=form.querySelector('[data-test]'),save=form.querySelector('[data-save]'),submit=form.querySelector('[type="submit"]'),
    status=form.querySelector('[data-auto-status]'),savedPaths=form.querySelector('.saved-drive-paths'),
    pathList=savedPaths.querySelector('[data-auto-options]');
  const title=dialog.querySelector('h2');
  const choice=dialog.querySelector('[data-auto-choice]'),program=choice.querySelector('[data-program-custom]'),
    programTools=form.querySelector('[data-program-tools]'),recordSequence=programTools.querySelector('[data-record-sequence]');
  const rerecord=form.querySelector('[data-rerecord]');
  const deleteDialog=document.getElementById('delete-auto-preset-dialog'),
    confirmDelete=deleteDialog.querySelector('[data-confirm-delete-preset]'),keepItem=deleteDialog.querySelector('[data-keep-preset]');
  const pathDialog=document.getElementById('save-auto-path-dialog'),
    pathForm=pathDialog.querySelector('form'),pathName=pathForm.elements.pathName;
  const fullAutoDialog=document.getElementById('save-full-auto-dialog'),
    fullAutoForm=fullAutoDialog.querySelector('form'),fullAutoName=fullAutoForm.elements.presetName;
  const fullAutoSubmit=fullAutoForm.querySelector('[type="submit"]'),fullAutoCancel=fullAutoForm.querySelector('[data-cancel-full-auto]'),
    fullAutoError=fullAutoForm.querySelector('[data-full-auto-error]');
  const sequenceDialog=document.getElementById('name-auto-sequence-dialog'),
    sequenceForm=sequenceDialog.querySelector('form'),sequenceName=sequenceForm.elements.sequenceName;
  const preview=createAutoPreview(form.querySelector('.auto-preview'),()=>form.reportValidity()?normalizeAutoPlan(read()):[]);
  dialog.addEventListener('close',()=>{if(!dialog.open)preview.stop();});
  let presets=loadLibrary(storageKey),paths=loadLibrary(pathStorageKey),pathToSave;
  const selectors=new Set();
  let apply,run,selectedPreset,editingPreset,removal;
  function read(){
    return Array.from(rows.children,row=>row.readCommand());
  }
  const minimumSeconds=commands=>commands.reduce((sum,step)=>sum+autoCommandTicks(step),0)/AUTO_TICK_RATE;
  function showView(view){
    choice.hidden=view!=='choice';
    form.hidden=view!=='editor'&&view!=='recorded';
    programTools.hidden=view!=='editor';
    rerecord.hidden=view!=='recorded'||!editingPreset;
    title.textContent=view==='choice'?'Add auto':
      view==='recorded'?(editingPreset||'Recorded auto'):'Autonomous command sequence';
  }
  function update(){
    const commands=read(),seconds=minimumSeconds(commands),hasActions=commands.some(step=>step.untilDone);
    const valid=form.checkValidity()&&seconds<=maxSeconds+1e-8;
    total.textContent=seconds.toFixed(2).replace(/0$/,'')+(hasActions?'+':'')+' / '+maxSeconds+' s';
    total.setAttribute('aria-label',hasActions?'Minimum sequence duration. Mechanism commands wait for completion.':'Sequence duration');
    add.disabled=commands.length>=AUTO_MAX_COMMANDS||seconds+.2>maxSeconds+1e-8;
    recordSequence.disabled=record.disabled=!valid||commands.length>=AUTO_MAX_COMMANDS||maxSeconds-seconds<1/AUTO_TICK_RATE-1e-8;
    test.disabled=save.disabled=!valid||!commands.length;
    preview.update(valid&&commands.length>0);
    submit.disabled=!valid;
    for(const button of pathList.querySelectorAll('[data-path-duration]')){
      button.disabled=!valid||commands.length>=AUTO_MAX_COMMANDS||seconds+Number(button.dataset.pathDuration)>maxSeconds+1e-8;
    }
    Array.from(rows.children).forEach((row,index)=>{
      row.querySelector('[data-earlier]').disabled=index===0;
      row.querySelector('[data-later]').disabled=index===rows.children.length-1;
    });
  }
  function watchPath(plan,button){
    dialog.close();
    run('path-preview',normalizeAutoPlan(plan),()=>{dialog.showModal();button.focus();});
  }
  function append(step){
    const row=document.createElement('div');
    if(step.drive==='path'){
      const label=document.createElement('strong');
      label.className='auto-recorded-path';
      label.textContent=step.name||(step.recordingKind==='segment'?'Recorded command sequence':step.events?.length?'Recorded drive and actions':'Recorded drive path');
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
      time.type='number';time.min=.2;time.max=15;time.step=.1;time.required=true;time.value=step.duration??1;
      time.setAttribute('aria-label','Command duration in seconds');
      let keepSavedTiming=step.drive==='wait'&&!!step.action&&!step.untilDone;
      const setDurationVisibility=()=>{
        const isMechanism=command.value.startsWith('action:');
        time.hidden=time.disabled=isMechanism;
        row.classList.toggle('auto-step-without-duration',isMechanism);
      };
      command.oninput=()=>{keepSavedTiming=false;setDurationVisibility();};
      setDurationVisibility();
      row.readCommand=()=>{
        const [type,key]=command.value.split(':');
        if(type==='action'&&!keepSavedTiming)return {drive:'wait',action:key,untilDone:true};
        return {duration:Number(time.value),drive:type==='drive'?key:type==='combined'?step.drive:'wait',
          action:type==='action'?key:type==='combined'?step.action:''};
      };
      row.append(command,time);
      enhanceDropdown(command);
    }
    const tools=document.createElement('div');
    tools.className='auto-command-actions';
    const earlier=control('↑',()=>{const previous=row.previousElementSibling;if(previous)rows.insertBefore(row,previous);update();earlier.focus();});
    const later=control('↓',()=>{const next=row.nextElementSibling;if(next)rows.insertBefore(next,row);update();later.focus();});
    earlier.dataset.earlier='';earlier.setAttribute('aria-label','Move command earlier');
    later.dataset.later='';later.setAttribute('aria-label','Move command later');
    for(const [button,rotation] of [[earlier,0],[later,180]]){
      button.innerHTML=`<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><path transform="rotate(${rotation} 9 9)" d="M4 8l5-5 5 5M9 3v12" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    tools.append(earlier,later);
    if(step.drive==='path'){
      const watch=control(step.recordingKind==='segment'?'Watch sequence':'Watch path',()=>{
        if(!form.reportValidity())return;
        const end=Array.from(rows.children).indexOf(row)+1;
        watchPath(read().slice(0,end),watch);
      });
      tools.append(watch);
    }
    const remove=control('Remove',()=>{row.remove();update();});
    remove.className='danger-button';
    tools.append(remove);
    row.append(tools);rows.append(row);update();
  }
  function nextPresetName(){
    let index=1;
    while(Object.hasOwn(presets,'Auto '+index))index++;
    return 'Auto '+index;
  }
  function storePreset(label,plan){
    presets={...presets,[label]:plan};
    return persistPresets();
  }
  function persistPresets(){
    try{localStorage.setItem(storageKey,JSON.stringify(presets));return true;}
    catch{return false;}
  }
  function refreshSelectors(preferred,applyTo){
    for(const binding of selectors)binding.refresh(binding.onApply===applyTo?preferred:undefined);
  }
  fullAutoCancel.onclick=()=>fullAutoDialog.close();
  fullAutoDialog.addEventListener('cancel',event=>{if(fullAutoSubmit.disabled)event.preventDefault();});
  fullAutoName.addEventListener('input',()=>{fullAutoError.hidden=true;});
  sequenceDialog.querySelector('[data-cancel-sequence]').onclick=()=>sequenceDialog.close();
  function nameSequence(command,onNamed){
    const names=new Set(read().map(step=>step.name));
    let index=1;
    while(names.has('Sequence '+index))index++;
    sequenceName.value='Sequence '+index;
    sequenceForm.onsubmit=event=>{
      event.preventDefault();
      const label=sequenceName.value.trim();
      if(!label){sequenceName.focus();return;}
      sequenceDialog.close();
      onNamed({...command,name:label});
    };
    sequenceDialog.showModal();sequenceName.select();
  }
  function saveFullRecording(command,use,onSaved){
    const plan=normalizeAutoPlan([command]);
    const action=use?'Save and use':'Save preset';
    fullAutoSubmit.textContent=action;
    fullAutoDialog.setAttribute('aria-label',action);
    fullAutoError.hidden=true;
    fullAutoForm.onsubmit=async event=>{
      event.preventDefault();
      if(fullAutoSubmit.disabled)return;
      const label=fullAutoName.value.trim();
      if(!label){fullAutoName.focus();return;}
      const existing=Object.hasOwn(presets,label),previous=presets[label];
      if(use&&existing&&label!==editingPreset){
        fullAutoError.textContent='That preset name is already in use.';fullAutoError.hidden=false;
        fullAutoName.focus();return;
      }
      if(use){
        // Make the name available when the selected plan refreshes, then persist on success.
        presets={...presets,[label]:plan};
        fullAutoSubmit.disabled=fullAutoCancel.disabled=fullAutoName.disabled=true;
        let applied=false;
        try{applied=await apply(plan);}catch{/* Keep the recording available for retry. */}
        finally{fullAutoSubmit.disabled=fullAutoCancel.disabled=fullAutoName.disabled=false;}
        if(!applied){
          if(existing)presets[label]=previous;else delete presets[label];
          refreshSelectors();
          fullAutoError.textContent='Could not select this auto. Try again or save it as a preset.';fullAutoError.hidden=false;
          if(fullAutoDialog.open)fullAutoName.focus();
          return;
        }
      }
      const persisted=storePreset(label,plan);
      refreshSelectors(use?label:undefined,apply);
      fullAutoDialog.close();
      onSaved(persisted);
    };
    fullAutoName.value=use&&editingPreset?editingPreset:nextPresetName();
    fullAutoDialog.showModal();fullAutoName.select();
  }
  function loadDraft(plan,label=''){
    name.value=label;
    status.textContent='';
    rows.replaceChildren();
    plan.forEach(append);
    update();
  }
  function refreshSelector(picker,plan,preferred=picker.dataset.selectedPreset){
    const normalized=normalizeAutoPlan(plan),current=JSON.stringify(normalized);
    let selectedName;
    if(normalized.length){
      selectedName=typeof preferred==='string'&&Object.hasOwn(presets,preferred)&&planKey(presets[preferred])===current?
        preferred:Object.keys(presets).find(label=>planKey(presets[label])===current);
      if(!selectedName){
        selectedName=nextPresetName();
        storePreset(selectedName,normalized);
      }
    }
    const options=Object.keys(presets),list=picker.querySelector('[data-auto-options]');
    // Keep the rows stable during lobby refreshes so focus stays put.
    const key=JSON.stringify(options);
    if(picker.dataset.library!==key){
      picker.dataset.library=key;
      list.replaceChildren(...options.map(label=>{
        const row=document.createElement('div'),button=document.createElement('button');
        row.className='auto-preset-row';
        button.type='button';button.dataset.autoSelect='';button.value=label;button.textContent=label;
        button.title=label;
        row.append(button);
        const actions=document.createElement('div');
        actions.className='auto-selection-actions';
        for(const [action,text] of [['view','View auto'],['edit','Edit auto'],['remove','Remove auto']]){
          const actionButton=document.createElement('button');
          actionButton.type='button';actionButton.value=label;actionButton.dataset.autoAction=action;
          actionButton.className=action==='remove'?'danger-button':'text-button';
          actionButton.textContent=text;actionButton.setAttribute('aria-label',text+' · '+label);
          actions.append(actionButton);
        }
        row.append(actions);
        return row;
      }));
    }
    const value=selectedName||'',summary=picker.querySelector('[data-auto-selected]');
    picker.dataset.selectedPreset=value;
    if(summary.textContent!==(value||'Manual driving'))summary.textContent=value||'Manual driving';
    for(const button of picker.querySelectorAll('[data-auto-select]')){
      const pressed=String(button.value===value);
      if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
    }
  }
  add.onclick=()=>{
    const remaining=maxSeconds-minimumSeconds(read());
    append({duration:Math.min(1,Math.floor(remaining*10+1e-8)/10),drive:'wait',action:''});
    enhanceDropdown(rows.lastElementChild.querySelector('select')).focus();
  };
  rows.oninput=update;
  function refreshPaths(){
    const pathRows=Object.entries(paths).map(([label,path])=>{
      const [step]=normalizeAutoPlan([{drive:'path',recordingKind:'drive',path}]);
      if(!step)return null;
      const row=document.createElement('div'),title=document.createElement('strong'),actions=document.createElement('div');
      row.className='auto-preset-row';
      title.className='saved-drive-path-name';title.textContent=label;
      actions.className='auto-selection-actions';
      const watch=control('Watch path',()=>watchPath([step],watch));
      const insert=control('Insert path',()=>{append(step);rows.lastElementChild.querySelector('button:not(:disabled)').focus();});
      const remove=control('Remove path',()=>requestDelete(label,'path'));
      insert.className='secondary-button';remove.className='danger-button';
      for(const button of [watch,insert,remove])button.setAttribute('aria-label',button.textContent+' · '+label);
      insert.dataset.pathDuration=step.duration;
      actions.append(watch,insert,remove);row.append(title,actions);
      return row;
    }).filter(Boolean);
    pathList.replaceChildren(...pathRows);
    savedPaths.hidden=!pathRows.length;
    update();
  }
  function savePath(path){
    pathToSave=path;
    let index=1;
    while(Object.hasOwn(paths,'Path '+index))index++;
    pathName.value='Path '+index;
    pathDialog.showModal();pathName.select();
  }
  pathForm.querySelector('[data-cancel-path]').onclick=()=>pathDialog.close();
  pathForm.onsubmit=event=>{
    event.preventDefault();
    const label=pathName.value.trim();
    if(!label){pathName.focus();return;}
    paths={...paths,[label]:pathToSave};
    try{localStorage.setItem(pathStorageKey,JSON.stringify(paths));status.textContent='Drive path saved.';}
    catch{status.textContent='Drive path saved for this visit.';}
    pathDialog.close();refreshPaths();
  };
  refreshPaths();
  form.querySelector('[data-close]').onclick=()=>dialog.close();
  choice.querySelector('[data-close-choice]').onclick=()=>dialog.close();
  program.onclick=()=>{showView('editor');add.focus();};
  function requestDelete(label,kind='auto'){
    const isPath=kind==='path';
    if(!Object.hasOwn(isPath?paths:presets,label))return;
    removal={label,isPath};
    deleteDialog.querySelector('h2').textContent=isPath?'Remove drive path?':'Delete preset?';
    deleteDialog.querySelector('p').textContent='Remove “'+label+'” from the '+(isPath?'saved drive paths':'saved autos')+' in this browser?';
    keepItem.textContent=isPath?'Keep path':'Keep preset';
    confirmDelete.textContent=isPath?'Remove path':'Delete preset';
    deleteDialog.showModal();
  }
  keepItem.onclick=()=>deleteDialog.close();
  confirmDelete.onclick=async()=>{
    const {label,isPath}=removal;
    if(isPath){
      delete paths[label];
      try{localStorage.setItem(pathStorageKey,JSON.stringify(paths));status.textContent='Drive path removed.';}
      catch{status.textContent='Drive path removed for this visit.';}
      deleteDialog.close();refreshPaths();
      (savedPaths.hidden?record:savedPaths.querySelector('summary')).focus();
      return;
    }
    confirmDelete.disabled=true;
    try{
      for(const binding of selectors){
        if(!await binding.clearSelected(label)){
          deleteDialog.querySelector('p').textContent='The preset is still in use. Choose Manual driving and try again.';
          return;
        }
      }
      delete presets[label];
      try{localStorage.setItem(storageKey,JSON.stringify(presets));}catch{/* Keep the updated library for this visit. */}
      refreshSelectors();
      deleteDialog.close();
    }finally{confirmDelete.disabled=false;}
  };
  function launch(mode){
    if(mode!=='full'&&!form.reportValidity())return;
    dialog.close();
    run(mode,mode==='full'?[]:normalizeAutoPlan(read()),(command,action)=>{
      if(action==='saved')return;
      if(command){
        if(mode==='full'){rows.replaceChildren();showView('recorded');}
        append(command);
      }
      dialog.showModal();
      if(mode==='segment'&&command){rows.lastElementChild.querySelector('.text-button:not(:disabled)').focus();return;}
      (command?name:mode==='test'?test:mode==='full'?(editingPreset?rerecord:full):mode==='segment'?recordSequence:record).focus();
      if(action==='preset'&&mode==='record'&&command)savePath(command.path);
    });
  }
  test.onclick=()=>launch('test');
  record.onclick=()=>launch('record');
  recordSequence.onclick=()=>launch('segment');
  full.onclick=()=>launch('full');
  rerecord.onclick=()=>launch('full');
  async function savePreset(){
    if(save.disabled||!form.reportValidity())return;
    const label=name.value.trim();
    if(!label){status.textContent='Enter a name for this preset.';name.focus();return;}
    const plan=normalizeAutoPlan(read()),persisted=storePreset(label,plan);
    if(editingPreset===label&&label===selectedPreset)await apply(plan);
    status.textContent=persisted?'Preset saved.':'Preset saved for this visit.';
    refreshSelectors();
  }
  save.onclick=savePreset;
  name.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.isComposing)return;
    event.preventDefault();
    savePreset();
  });
  async function applySequence(){
    submit.disabled=true;
    try{
      const plan=normalizeAutoPlan(read()),label=name.value.trim();
      if(plan.length&&label&&(label===editingPreset||!Object.hasOwn(presets,label)))storePreset(label,plan);
      if(await apply(plan))dialog.close();
    }
    finally{update();}
  }
  form.onsubmit=event=>{event.preventDefault();void applySequence();};
  return {
    saveFullRecording,
    nameSequence,
    bindPresets(picker,getPlan,onApply,onOpen){
      const refresh=preferred=>{
        const plan=getPlan();
        refreshSelector(picker,plan,preferred);
      };
      selectors.add({refresh,onApply,clearSelected:label=>getPlan()?.length&&picker.dataset.selectedPreset===label?onApply([]):true});
      const list=picker.querySelector('[data-auto-options]');
      picker.addEventListener('click',async event=>{
        const button=event.target.closest('[data-auto-select],[data-auto-action]'),value=button?.value;
        if(!button||list.inert)return;
        const action=button.dataset.autoAction;
        if(action==='remove'){requestDelete(value);return;}
        if(action){onOpen(action,value,()=>button.focus({preventScroll:true}));return;}
        if(value===picker.dataset.selectedPreset)return;
        list.inert=true;
        let applied=false;
        try{applied=await onApply(value===''?[]:normalizeAutoPlan(presets[value]));}
        finally{
          list.inert=false;
          refresh(applied?value:undefined);
          if(button.isConnected&&picker.open)button.focus();
        }
      });
      refresh();
      return refresh;
    },
    open(steps,onApply,{play,create,simulate},selectedName,mode='add',targetName,onBack){
      if(mode!=='add'&&!Object.hasOwn(presets,targetName))return;
      const targetPlan=normalizeAutoPlan(presets[targetName]);
      if(mode==='view'){play('test',targetPlan,onBack,true);return;}
      apply=onApply;run=play;
      preview.show(create,simulate);
      const plan=normalizeAutoPlan(steps),current=planKey(plan);
      const matchedName=typeof selectedName==='string'&&Object.hasOwn(presets,selectedName)&&planKey(presets[selectedName])===current?selectedName:
        Object.keys(presets).find(label=>plan.length&&planKey(presets[label])===current);
      selectedPreset=matchedName;
      editingPreset=mode==='edit'?targetName:null;
      loadDraft(editingPreset?targetPlan:[],editingPreset||'');
      showView(editingPreset?(isFullAutoRecording(targetPlan)?'recorded':'editor'):'choice');
      dialog.showModal();
      if(editingPreset)name.focus();
    }
  };
}
