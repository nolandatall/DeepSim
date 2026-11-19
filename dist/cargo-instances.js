import * as THREE from './vendor/three.module.js';
// All loose cargo share one sphere draw and one outline draw. Transforms still
// come from individual physics objects, including depot squash and rotation.
export function createCargoInstances(scene,geometry,material,outlineMaterial){
 let capacity=0,meshes=[];
 const transform=new THREE.Matrix4();
 function resize(count){for(const m of meshes){scene.remove(m);m.dispose();}capacity=Math.max(32,2**Math.ceil(Math.log2(count)));meshes=[material,outlineMaterial].map(mat=>{const m=new THREE.InstancedMesh(geometry,mat,capacity);m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.frustumCulled=false;m.castShadow=false;m.receiveShadow=mat===material;scene.add(m);return m;});}
 return {update(objects){let count=0;for(const o of objects)if(o?.visible&&o.userData.kind==='cargo')count++;if(count>capacity)resize(count);if(!meshes.length)return;let i=0;
   for(const o of objects)if(o?.visible&&o.userData.kind==='cargo'){
     o.updateMatrix();
     const {squashX:x=0,squashY:y=0,squashZ:z=0}=o.userData,s=Math.hypot(x,y,z);
     let matrix=o.matrix;
     if(s>.001){
       // Apply compression along the world-space contact normal, so the
       // flattening does not roll around the ball with its texture.
       const stretch=1+.3*s,d=-1.3/s;
       transform.set(stretch+d*x*x,d*x*y,d*x*z,0,d*y*x,stretch+d*y*y,d*y*z,0,d*z*x,d*z*y,stretch+d*z*z,0,0,0,0,1);
       matrix=transform.multiply(matrix).setPosition(o.position);
     }
     for(const m of meshes)m.setMatrixAt(i,matrix);
     i++;
   }
   for(const m of meshes){m.count=count;m.visible=count>0;m.instanceMatrix.needsUpdate=true;}
  },meshes:()=>meshes};
}
