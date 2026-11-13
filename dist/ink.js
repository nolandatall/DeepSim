import * as THREE from './vendor/three.module.js';

export function createIllustratedMaterials(){
  const gradient=new THREE.DataTexture(new Uint8Array([105,170,235]),3,1,THREE.RedFormat);
  gradient.minFilter=gradient.magFilter=THREE.NearestFilter;gradient.generateMipmaps=false;gradient.needsUpdate=true;
  const materials=new Map();
  function material(color,options={}){
    const {roughness,metalness,...rest}=options;
    // Reuse immutable primitive material definitions so field markings and
    // repeated bay parts can join the same static draw batch.
    const cacheable=Object.values(rest).every(v=>v===null||typeof v!=='object'),key=cacheable?String(color)+JSON.stringify(Object.entries(rest).sort()):null;
    if(key&&materials.has(key))return materials.get(key);
    const result=new THREE.MeshToonMaterial({color,gradientMap:gradient,...rest});if(key)materials.set(key,result);return result;
  }
  const resolution=new THREE.Vector2(1280,720),edgeCache=new WeakMap();
  const edgeMaterial=new THREE.LineBasicMaterial({color:'#080a12',transparent:true,opacity:.96});
  const silhouetteMaterial=new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,toneMapped:false,
    uniforms:{resolution:{value:resolution},thickness:{value:1.05}},
    vertexShader:`uniform vec2 resolution; uniform float thickness;
      void main(){
        vec4 localPosition=vec4(position,1.0);vec3 localNormal=normal;
        #ifdef USE_INSTANCING
          localPosition=instanceMatrix*localPosition;
          mat3 im=mat3(instanceMatrix);
          localNormal/=vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2]));
          localNormal=im*localNormal;
        #endif
        vec4 viewPosition=modelViewMatrix*localPosition;
        vec3 viewNormal=normalize(normalMatrix*localNormal);
        vec4 clip=projectionMatrix*viewPosition;
        vec2 normal2=(projectionMatrix*vec4(viewNormal,0.0)).xy;
        float length2=length(normal2);
        if(length2>0.0001)clip.xy+=(normal2/length2)*thickness*2.0/resolution*clip.w;
        gl_Position=clip;
      }`,
    fragmentShader:'void main(){gl_FragColor=vec4(0.015,0.019,0.027,1.0);}'
  });
  function outline(mesh){
    if(!mesh.isMesh||mesh.userData.ink||mesh.userData.outlined||!mesh.material.isMeshToonMaterial||mesh.material.opacity<.4)return;
    if((mesh.geometry.parameters?.width||0)>30)return;
    mesh.userData.outlined=true;
    let edges=edgeCache.get(mesh.geometry);
    if(!edges){edges=new THREE.EdgesGeometry(mesh.geometry,mesh.geometry.type==='TorusGeometry'?55:30);edgeCache.set(mesh.geometry,edges);}
    const lines=new THREE.LineSegments(edges,edgeMaterial);lines.userData.ink=true;mesh.add(lines);
    if(['SphereGeometry','CylinderGeometry','ConeGeometry','TorusGeometry','LatheGeometry'].includes(mesh.geometry.type)){
      const silhouette=new THREE.Mesh(mesh.geometry,silhouetteMaterial);silhouette.userData.ink=true;silhouette.frustumCulled=mesh.frustumCulled;mesh.add(silhouette);
    }
  }
  function outlineTree(root){const meshes=[];root.traverse(object=>{if(object.isMesh&&!object.userData.ink)meshes.push(object);});for(const mesh of meshes)outline(mesh);}
  return {material,outline,outlineTree,silhouetteMaterial,resize:(width,height)=>resolution.set(width,height)};
}
