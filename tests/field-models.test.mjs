import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createRocket,rocketHatchCutout} from '../dist/rocket-model.js';
import {createHatchFactory,HATCH_DIMENSIONS,HATCH_COLORS} from '../dist/hatch-model.js';
import {createIllustratedMaterials} from '../dist/ink.js';
const kit=()=>{const scene=new THREE.Scene(),ink=createIllustratedMaterials(),mat=ink.material,box=(w,h,d,m,x=0,y=0,z=0,parent=scene)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);parent.add(o);return o;};return {scene,box,mat,metal:mat('#aaa'),dark:mat('#222'),cream:mat('#ddd'),red:mat('#ed1c24'),blue:mat('#0057dc')};};
test('rocket retains three flat perforated scoring faces with curved nose and two connected swept wings',()=>{
 for(const side of [-1,1])for(const z of [-3.55,3.55]){const k=kit(),r=createRocket(side,z,k),panels=[],nose=[],wings=[];r.group.traverse(o=>{if(o.name==='rocket-flat-panel')panels.push(o);if(o.name==='rocket-curved-nose')nose.push(o);if(o.name==='rocket-wing')wings.push(o);});assert.equal(panels.length,3);assert.ok(panels.every(p=>p.geometry.parameters.shapes.holes.length===3));assert.equal(nose.length,3);assert.ok(nose.every(n=>n.geometry.type==='LatheGeometry'));assert.equal(wings.length,2);
  for(const wing of wings){const a=wing.geometry.attributes.position;let min=Infinity,max=-Infinity;for(let i=0;i<a.count;i++){min=Math.min(min,a.getZ(i));max=Math.max(max,a.getZ(i));}assert.ok(max-min>.45,'wing must span from the body toward the guardrail instead of floating behind it');}
 }
});
test('rocket hatch openings have the manual circular bulge and rectangular neck while remaining true cutouts',()=>{
 const p=rocketHatchCutout(.48).getPoints(96),xs=p.map(q=>q.x),ys=p.map(q=>q.y);assert.ok(Math.abs(Math.min(...xs)+.20955)<.001);assert.ok(Math.abs(Math.max(...xs)-.20955)<.001);assert.ok(Math.abs(Math.max(...ys)-Math.min(...ys)-.635)<1e-8);assert.ok(p.some(q=>Math.abs(q.x-.1016)<1e-8&&Math.abs(q.y-(.48+.3175))<1e-8));
});
test('hatch panels retain physical dimensions, a real center hole, clear plastic, double-sided prints and white/yellow/charcoal styling',()=>{
 const ink=createIllustratedMaterials(),factory=createHatchFactory({mat:ink.material,texture:new THREE.Texture()}),panel=factory();factory.geometry.computeBoundingBox();const b=factory.geometry.boundingBox;assert.ok(Math.abs(b.max.x-b.min.x-.4826)<1e-6);assert.ok(Math.abs(b.max.z-b.min.z-HATCH_DIMENSIONS.thickness)<1e-6);assert.equal(factory.geometry.parameters.shapes.holes.length,1);assert.ok(Math.abs(factory.geometry.parameters.shapes.holes[0].getPoints()[0].x-.0762)<1e-8);
 let glass=0,printed=0;panel.traverse(o=>{if(o.material?.isMeshToonMaterial){glass++;assert.ok(o.material.opacity<.3);}if(o.material?.map){printed++;assert.equal(o.material.side,THREE.FrontSide);}});assert.equal(glass,1);assert.equal(printed,1,'both outward-facing printed faces share one batched draw');assert.equal(HATCH_COLORS.yellow,'#f5cd13');assert.equal(HATCH_COLORS.charcoal,'#344347');
});
