import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createRocket} from '../dist/rocket-model.js';
import {createHatchFactory} from '../dist/hatch-model.js';
import {createState,portAnchor} from '../dist/engine.js';
import {batchStaticGeometry} from '../dist/static-batch.js';
import {prepareRocketOpacity,applyRocketOpacity,attachRocketHatch} from '../dist/rocket-opacity.js';

function fixture(side,z){
 const scene=new THREE.Scene(),skin=new THREE.MeshBasicMaterial(),mat=(color,options={})=>new THREE.MeshBasicMaterial({color,...options}),box=(w,h,d,m,x=0,y=0,z=0,parent=scene)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);parent.add(o);return o;};
 const rocket=createRocket(side,z,{scene,box,mat,metal:skin,dark:skin,red:skin,blue:skin}),hatch=createHatchFactory({mat,texture:new THREE.Texture()}),panels=[];
 for(const p of createState().ports.filter(p=>p.structure==='rocket'&&Math.sign(p.x)===side&&Math.sign(p.z)===Math.sign(z))){const a=portAnchor(p),g=new THREE.Group();g.position.set(a.x,a.y,a.z);g.lookAt(g.position.clone().add(new THREE.Vector3(a.nx,0,a.nz)));const panel=hatch();panel.position.z=.025;attachRocketHatch(g,panel);rocket.group.add(g);panels.push(panel);}
 batchStaticGeometry(rocket.group,panels);prepareRocketOpacity(rocket);return {rocket,panels,skin};
}

test('all rocket shells use opaque depth before hatches at all six scored locations',()=>{
 for(const side of [-1,1])for(const z of [-3.55,3.55]){const {rocket,panels,skin}=fixture(side,z);applyRocketOpacity(rocket,1);assert.equal(panels.length,6);
  const solids=rocket.materials.filter(m=>!m.transparent);assert.ok(solids.length>0);for(const {material} of solids){assert.equal(material.transparent,false);assert.equal(material.depthWrite,true);}
  for(const panel of panels){assert.equal(panel.renderOrder,1);panel.traverse(o=>{if(o.material)assert.equal(o.material.depthTest,true);});}assert.equal(skin.transparent,false);
 }
});

test('rocket fading restores original shell and hatch material states without shared-material leakage',()=>{
 const {rocket}=fixture(-1,-3.55),other=fixture(1,3.55).rocket;
 for(let i=0;i<3;i++){applyRocketOpacity(rocket,.22);for(const item of rocket.materials){assert.equal(item.material.transparent,true);assert.equal(item.material.depthWrite,false);assert.equal(item.material.opacity,item.opacity*.22);}applyRocketOpacity(rocket,1);
  for(const item of rocket.materials){assert.equal(item.material.transparent,item.transparent);assert.equal(item.material.depthWrite,item.depthWrite);assert.equal(item.material.opacity,item.opacity);}
 }
 assert.ok(other.materials.some(i=>!i.material.transparent));assert.ok(rocket.materials.some(i=>i.transparent&&!i.depthWrite));
});

test('opaque-to-faded rocket materials refresh their shader once per mode transition',()=>{
 const {rocket}=fixture(-1,-3.55),solid=rocket.materials.find(i=>!i.transparent),glass=rocket.materials.find(i=>i.transparent);let version=solid.material.version;const glassVersion=glass.material.version;
 applyRocketOpacity(rocket,1);assert.equal(solid.material.version,version);
 applyRocketOpacity(rocket,.8);assert.equal(solid.material.version,++version);assert.equal(solid.material.transparent,true);
 for(const opacity of [.6,.4,.22,.5,.9,.98])applyRocketOpacity(rocket,opacity);
 assert.equal(solid.material.version,version,'opacity animation must not refresh shaders every frame');
 applyRocketOpacity(rocket,1);assert.equal(solid.material.version,++version);assert.equal(solid.material.transparent,false);
 applyRocketOpacity(rocket,.22);assert.equal(solid.material.version,++version);assert.equal(glass.material.version,glassVersion,'already transparent hatch layers keep their shader');
});
