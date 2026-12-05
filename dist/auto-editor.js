import {AUTO_ACTIONS,AUTO_DIRECTIONS,AUTO_MAX_COMMANDS,AUTO_MAX_TICKS,AUTO_TICK_RATE,autoCommandTicks,autoPathTicks,isFullAutoRecording,normalizeAutoPlan} from './auto-plan.js';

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
    total=dialog.querySelector('output'),add=form.querySelector('[data-add]'),record=form.querySelector('[data-record]'),full=dialog.querySelector('[data-record-full]'),
    test=form.querySelector('[data-test]'),save=form.querySelector('[data-save]'),submit=form.querySelector('[type="submit"]'),
    status=form.querySelector('[data-auto-status]'),pathPicker=form.elements.savedPath,
    insertPath=form.querySelector('[data-insert-path]');
  const title=dialog.querySelector('h2'),presetLabel=dialog.querySelector('[data-preset-label]'),
    presetActions=dialog.querySelector('[data-preset-actions]'),watchButton=dialog.querySelector('[data-watch-preset]');
  const choice=dialog.querySelector('[data-auto-choice]'),program=choice.querySelector('[data-program-custom]'),
    programTools=form.querySelector('[data-program-tools]'),recordSequence=programTools.querySelector('[data-record-sequence]');
  const editChoice=dialog.querySelector('[data-edit-choice]'),library=dialog.querySelector('[data-edit-library]'),
    picker=library.querySelector('[data-edit-picker]'),libraryStatus=library.querySelector('[data-edit-status]'),
    openPreset=library.querySelector('[data-open-preset]'),deletePreset=library.querySelector('[data-delete-preset]'),
    rerecord=form.querySelector('[data-rerecord]');
  const deleteDialog=document.getElementById('delete-auto-preset-dialog'),
    confirmDelete=deleteDialog.querySelector('[data-confirm-delete-preset]');
  const pathDialog=document.getElementById('save-auto-path-dialog'),
    pathForm=pathDialog.querySelector('form'),pathName=pathForm.elements.pathName;
  let presets=loadLibrary(storageKey),paths=loadLibrary(pathStorageKey),pathToSave;
  const selectors=new Set();
  let apply,run,previewPlan,selectedPreset,preferredPreset,editingPreset,recordedLibrary,removingPreset;
  function read(){
    return Array.from(rows.children,row=>row.readCommand());
  }
  const minimumSeconds=commands=>commands.reduce((sum,step)=>sum+autoCommandTicks(step),0)/AUTO_TICK_RATE;
  function showView(view,presetName){
    choice.hidden=view!=='choice';
    editChoice.hidden=view!=='edit-choice';
    library.hidden=view!=='library';
    form.hidden=view!=='editor'&&view!=='recorded';
    programTools.hidden=view!=='editor';
    rerecord.hidden=view!=='recorded'||!editingPreset;
    presetLabel.hidden=presetActions.hidden=view!=='preset';
    title.textContent=view==='preset'?presetName:view==='choice'?'Add auto':
      view==='edit-choice'?'Edit auto':view==='library'?(recordedLibrary?'Fully recorded presets':'Programmed presets'):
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
    submit.disabled=!valid;
    const labels=Object.keys(paths);
    pathPicker.parentElement.parentElement.hidden=!labels.length;
    for(const option of pathPicker.options){
      if(option.value==='')continue;
      const path=paths[option.value];
      option.disabled=!valid||commands.length>=AUTO_MAX_COMMANDS||seconds+autoPathTicks(path)/AUTO_TICK_RATE>maxSeconds+1e-8;
    }
    insertPath.disabled=pathPicker.value===''||pathPicker.selectedOptions[0]?.disabled;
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
      label.textContent=step.recordingKind==='segment'?'Recorded command sequence':step.events?.length?'Recorded drive and actions':'Recorded drive path';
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
      const watchPath=control('Watch path',()=>{
        if(!form.reportValidity())return;
        const end=Array.from(rows.children).indexOf(row)+1;
        const plan=normalizeAutoPlan(read().slice(0,end));
        dialog.close();
        run('path-preview',plan,()=>{dialog.showModal();watchPath.focus();});
      });
      tools.append(watchPath);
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
    try{localStorage.setItem(storageKey,JSON.stringify(presets));return true;}
    catch{return false;}
  }
  function refreshSelectors(){
    for(const binding of selectors)binding.refresh();
  }
  function loadDraft(plan,label=''){
    name.value=label;
    status.textContent='';
    rows.replaceChildren();
    plan.forEach(append);
    update();
  }
  function showLibrary(preferred=preferredPreset||selectedPreset){
    const labels=Object.keys(presets).filter(label=>isFullAutoRecording(normalizeAutoPlan(presets[label]))===recordedLibrary);
    picker.replaceChildren(...labels.map(label=>new Option(label,label)));
    if(labels.includes(preferred))picker.value=preferred;
    picker.disabled=openPreset.disabled=deletePreset.disabled=!labels.length;
    libraryStatus.textContent=recordedLibrary?'No fully recorded presets saved.':'No programmed presets saved.';
    libraryStatus.hidden=!!labels.length;
    showView('library');
    (labels.length?picker:library.querySelector('[data-edit-back]')).focus();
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
    rows.lastElementChild.querySelector('select').focus();
  };
  rows.oninput=update;
  function refreshPaths(){
    const selected=pathPicker.value;
    pathPicker.replaceChildren(new Option('Choose a path',''),...Object.keys(paths).map(label=>new Option(label,label)));
    if(Object.hasOwn(paths,selected))pathPicker.value=selected;
    update();
  }
  pathPicker.onchange=update;
  insertPath.onclick=()=>{
    if(insertPath.disabled)return;
    const path=paths[pathPicker.value];
    append({drive:'path',duration:autoPathTicks(path)/AUTO_TICK_RATE,action:'',recordingKind:'drive',path});
  };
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
  editChoice.querySelector('[data-close-edit]').onclick=()=>dialog.close();
  editChoice.querySelector('[data-edit-recorded]').onclick=()=>{recordedLibrary=true;showLibrary();};
  editChoice.querySelector('[data-edit-programmed]').onclick=()=>{recordedLibrary=false;showLibrary();};
  library.querySelector('[data-edit-back]').onclick=()=>{showView('edit-choice');editChoice.querySelector('button').focus();};
  openPreset.onclick=()=>{
    editingPreset=picker.value;
    loadDraft(normalizeAutoPlan(presets[editingPreset]),editingPreset);
    showView(recordedLibrary?'recorded':'editor');
    name.focus();
  };
  function requestDelete(label){
    if(!Object.hasOwn(presets,label))return;
    removingPreset=label;
    deleteDialog.querySelector('p').textContent='Remove “'+label+'” from the saved autos in this browser?';
    deleteDialog.showModal();
  }
  deletePreset.onclick=()=>requestDelete(picker.value);
  deleteDialog.querySelector('[data-keep-preset]').onclick=()=>deleteDialog.close();
  confirmDelete.onclick=async()=>{
    const label=removingPreset;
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
      if(dialog.open&&!library.hidden)showLibrary();
    }finally{confirmDelete.disabled=false;}
  };
  dialog.querySelector('[data-close-preset]').onclick=()=>dialog.close();
  watchButton.onclick=()=>{
    dialog.close();
    run('test',previewPlan,()=>{
      dialog.showModal();
      watchButton.focus();
    },true);
  };
  function launch(mode){
    if(mode!=='full'&&!form.reportValidity())return;
    dialog.close();
    run(mode,mode==='full'?[]:normalizeAutoPlan(read()),(command,action)=>{
      if(command){
        if(mode==='full'){rows.replaceChildren();showView('recorded');}
        append(command);
        if(action==='preset'&&mode==='full'){
          name.value=editingPreset||nextPresetName();
          status.textContent='Name this recording, then save it as a preset.';
        }
      }
      dialog.showModal();
      if(action==='apply'&&command){void applySequence(true);return;}
      (command?name:mode==='test'?test:mode==='full'?(editingPreset?rerecord:full):mode==='segment'?recordSequence:record).focus();
      if(action==='preset'&&mode==='full')name.select();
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
  async function applySequence(recorded=false){
    submit.disabled=true;
    try{
      const plan=normalizeAutoPlan(read()),label=name.value.trim();
      if(plan.length&&label&&(label===editingPreset||!Object.hasOwn(presets,label)))storePreset(label,plan);
      if(await apply(plan))dialog.close();
      else if(recorded&&dialog.open){status.textContent='Could not apply the recording. Save it as a preset or try again.';name.focus();}
    }
    finally{update();}
  }
  form.onsubmit=event=>{event.preventDefault();void applySequence();};
  return {
    bindPresets(picker,getPlan,onApply,onOpen){
      const refresh=preferred=>{
        const plan=getPlan();
        refreshSelector(picker,plan,preferred);
      };
      selectors.add({refresh,clearSelected:label=>getPlan()?.length&&picker.dataset.selectedPreset===label?onApply([]):true});
      const list=picker.querySelector('[data-auto-options]');
      picker.addEventListener('click',async event=>{
        const button=event.target.closest('[data-auto-select],[data-auto-action]'),value=button?.value;
        if(!button||list.inert)return;
        const action=button.dataset.autoAction;
        if(action==='remove'){requestDelete(value);return;}
        if(action){onOpen(action,value);return;}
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
    open(steps,onApply,onRun,selectedName,mode='add',targetName){
      apply=onApply;run=onRun;
      const plan=normalizeAutoPlan(steps),current=planKey(plan);
      const matchedName=typeof selectedName==='string'&&Object.hasOwn(presets,selectedName)&&planKey(presets[selectedName])===current?selectedName:
        Object.keys(presets).find(label=>plan.length&&planKey(presets[label])===current);
      selectedPreset=matchedName;
      preferredPreset=targetName;
      editingPreset=null;
      previewPlan=mode==='view'?normalizeAutoPlan(presets[targetName]):null;
      loadDraft([]);
      showView(mode==='view'?'preset':mode==='edit'?'edit-choice':'choice',targetName);
      dialog.showModal();
      if(previewPlan)watchButton.focus();
    }
  };
}
