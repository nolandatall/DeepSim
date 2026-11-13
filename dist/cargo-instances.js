import * as THREE from './vendor/three.module.js';
// All loose cargo share one sphere draw and one outline draw. Transforms still
// come from individual physics objects, including depot squash and rotation.
export function createCargoInstances(scene,geometry,material,outlineMaterial){
 let capacity=0,meshes=[];
 function resize(count){for(const m of meshes){scene.remove(m);m.dispose();}capacity=Math.max(32,2**Math.ceil(Math.log2(count)));meshes=[material,outlineMaterial].map(mat=>{const m=new THREE.InstancedMesh(geometry,mat,capacity);m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.frustumCulled=false;m.castShadow=false;m.receiveShadow=mat===material;scene.add(m);return m;});}
 return {update(objects){let count=0;for(const o of objects)if(o?.visible&&o.userData.kind==='cargo')count++;if(count>capacity)resize(count);if(!meshes.length)return;let i=0;
   for(const o of objects)if(o?.visible&&o.userData.kind==='cargo'){o.updateMatrix();for(const m of meshes)m.setMatrixAt(i,o.matrix);i++;}
   for(const m of meshes){m.count=count;m.visible=count>0;m.instanceMatrix.needsUpdate=true;}
  },meshes:()=>meshes};
}
