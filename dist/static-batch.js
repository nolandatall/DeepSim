import * as THREE from './vendor/three.module.js';
// One draw per compatible material/primitive, instead of one per field strut.
// Dynamic mechanisms, supplies, and per-bay state are explicitly excluded.
export function batchStaticGeometry(root,excluded=[]){
  root.updateMatrixWorld(true);const inverseRoot=root.matrixWorld.clone().invert();const excludedSet=new Set(excluded),groups=new Map();
  function visit(o){if(excludedSet.has(o))return;
    if((o.isMesh||o.isLineSegments)&&o.geometry&&!Array.isArray(o.material)){
      const attrs=Object.keys(o.geometry.attributes).sort(),signature=attrs.map(k=>k+':'+o.geometry.attributes[k].itemSize).join(','),key=[o.isMesh?'mesh':'lines',o.material.uuid,o.castShadow,o.receiveShadow,o.renderOrder,signature].join('|');
      if(!groups.has(key))groups.set(key,[]);groups.get(key).push(o);
    }for(const c of o.children)visit(c);
  }for(const child of root.children)visit(child);
  let removed=0,added=0;
  for(const objects of groups.values()){
    if(objects.length<2)continue;const sample=objects[0],attributes=Object.keys(sample.geometry.attributes),geometries=objects.map(o=>{const g=o.geometry.clone();g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverseRoot,o.matrixWorld));return g.index?g.toNonIndexed():g;}),merged=new THREE.BufferGeometry();
    for(const key of attributes){const total=geometries.reduce((n,g)=>n+g.attributes[key].array.length,0),array=new Float32Array(total);let offset=0;for(const g of geometries){array.set(g.attributes[key].array,offset);offset+=g.attributes[key].array.length;}merged.setAttribute(key,new THREE.BufferAttribute(array,sample.geometry.attributes[key].itemSize));}
    const object=sample.isMesh?new THREE.Mesh(merged,sample.material):new THREE.LineSegments(merged,sample.material);object.castShadow=sample.castShadow;object.receiveShadow=sample.receiveShadow;object.renderOrder=sample.renderOrder;object.userData.outlined=true;object.userData.ink=objects.every(o=>o.userData.ink);root.add(object);
    for(const o of objects){o.parent?.remove(o);removed++;}for(const g of geometries)g.dispose();added++;
  }return {removed,added};
}
