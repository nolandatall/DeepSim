// Keep solid rocket skins in the opaque pass. Treating them as transparent
// even at opacity 1 lets a later skin draw overwrite the lower hatch artwork.
export function prepareRocketOpacity(rocket){
 rocket.materials=[];rocket.inks=[];const copies=new Map();
 rocket.group.traverse(o=>{
  if(o.userData.ink){rocket.inks.push(o);return;}
  if(o.material){const original=o.material;if(!copies.has(original)){
   const material=original.clone();copies.set(original,material);
   rocket.materials.push({material,opacity:material.opacity,transparent:material.transparent,depthWrite:material.depthWrite});
  }o.material=copies.get(original);}
 });
}
export function applyRocketOpacity(rocket,opacity){
 const faded=opacity<.99;
 for(const item of rocket.materials){
  const material=item.material,transparent=faded||item.transparent;
  // Three.js compiles OPAQUE into the shader. A render-list switch alone
  // keeps forcing alpha to 1 after the rocket has already been drawn.
  if(material.transparent!==transparent){material.transparent=transparent;material.needsUpdate=true;}
  material.opacity=item.opacity*opacity;material.depthWrite=faded?false:item.depthWrite;
 }
 for(const line of rocket.inks)line.visible=opacity>.95;
}
// During obstruction fading the shell cannot write depth. Render attached
// transparent hatch layers after that shell, with depth testing still enabled.
export function attachRocketHatch(group,panel){panel.renderOrder=1;group.add(panel);}
