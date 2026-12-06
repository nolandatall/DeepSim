import * as THREE from './vendor/three.module.js';
import {batchStaticGeometry} from './static-batch.js';
export const HATCH_DIMENSIONS={outer:.2413,inner:.0762,thickness:.0047625,tapeInner:.2159};
export const HATCH_COLORS={yellow:'#f5cd13',charcoal:'#344347',year:'#d1d23b',tape:'#f4f3e9',glass:'#d6e2df'};
function createHatchArtwork(){
 const c=document.createElement('canvas');c.width=c.height=512;const ctx=c.getContext('2d'),u=512/(2*HATCH_DIMENSIONS.outer),colors=HATCH_COLORS;
 ctx.translate(256,256);ctx.scale(u,-u);ctx.lineCap='butt';
 const ring=(radius,width,color)=>{ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();};
 ring(.2286,.0254,colors.tape);ring(.211,.012,colors.yellow);
 for(const angle of [Math.PI/4,3*Math.PI/4,5*Math.PI/4,7*Math.PI/4]){
  for(const [width,color] of [[.043,colors.yellow],[.025,colors.charcoal]]){ctx.beginPath();ctx.moveTo(Math.cos(angle)*.083,Math.sin(angle)*.083);ctx.lineTo(Math.cos(angle)*.214,Math.sin(angle)*.214);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();}
 }
 for(const angle of [0,Math.PI]){ctx.save();ctx.rotate(angle);ctx.beginPath();ctx.arc(0,0,.205,Math.PI/4,3*Math.PI/4);ctx.lineTo(-.074,.074);ctx.arc(0,0,.105,3*Math.PI/4,Math.PI/4,true);ctx.closePath();ctx.fillStyle=colors.charcoal;ctx.fill();ctx.strokeStyle=colors.yellow;ctx.lineWidth=.008;ctx.stroke();ctx.restore();}
 ring(.087,.021,colors.charcoal);
 ctx.strokeStyle='#cdd1c9';ctx.lineWidth=.0007;for(let i=0;i<60;i++){const a=i*Math.PI/30;ctx.beginPath();ctx.moveTo(Math.cos(a)*.219,Math.sin(a)*.219);ctx.lineTo(Math.cos(a)*.2408,Math.sin(a)*.2408);ctx.stroke();}
 ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle=colors.year;ctx.font='bold 43px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
 for(const angle of [0,Math.PI]){ctx.save();ctx.translate(256,256);ctx.rotate(angle);ctx.fillText('2019',0,-.157*u);ctx.restore();}
 return c;
}
export function createHatchTexture(){
 const texture=new THREE.CanvasTexture(createHatchArtwork());texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;return texture;
}
let iconArtwork;
export function createHatchIcon(){
 iconArtwork??=createHatchArtwork();
 const icon=document.createElement('canvas');icon.width=icon.height=96;icon.setAttribute('aria-hidden','true');
 const ctx=icon.getContext('2d');
 ctx.beginPath();ctx.arc(48,48,46,0,Math.PI*2);ctx.arc(48,48,46*HATCH_DIMENSIONS.inner/HATCH_DIMENSIONS.outer,0,Math.PI*2,true);
 ctx.fillStyle='rgba(214,226,223,.35)';ctx.fill();
 ctx.drawImage(iconArtwork,2,2,92,92);
 return icon;
}
export function createHatchFactory({mat,texture=createHatchTexture()}){
 const d=HATCH_DIMENSIONS,shape=new THREE.Shape();shape.absarc(0,0,d.outer,0,Math.PI*2);const hole=new THREE.Path();hole.absarc(0,0,d.inner,0,Math.PI*2,true);shape.holes.push(hole);
 const glassGeometry=new THREE.ExtrudeGeometry(shape,{depth:d.thickness,bevelEnabled:false,curveSegments:48}),graphicGeometry=new THREE.RingGeometry(d.inner,d.outer,96);
 const glass=mat(HATCH_COLORS.glass,{transparent:true,opacity:.24,depthWrite:false,side:THREE.DoubleSide}),graphic=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,side:THREE.FrontSide});
 const points=[];for(const r of [d.outer,d.inner])for(let i=0;i<96;i++){const a=i*Math.PI/48,b=(i+1)*Math.PI/48;points.push(r*Math.cos(a),r*Math.sin(a),d.thickness/2,r*Math.cos(b),r*Math.sin(b),d.thickness/2);}
 const edgeGeometry=new THREE.BufferGeometry();edgeGeometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));const edge=new THREE.LineBasicMaterial({color:'#303a3b',transparent:true,opacity:.7});
 const create=()=>{const g=new THREE.Group();g.name='hatch-panel';g.userData.outlined=true;
  const panel=new THREE.Mesh(glassGeometry,glass);panel.name='hatch-polycarbonate';panel.castShadow=true;g.add(panel);
  for(const back of [false,true]){const print=new THREE.Mesh(graphicGeometry,graphic);print.name='hatch-printed-face';print.position.z=back?-.0008:d.thickness+.0008;if(back)print.rotation.y=Math.PI;g.add(print);}
  const lines=new THREE.LineSegments(edgeGeometry,edge);lines.userData.ink=true;g.add(lines);batchStaticGeometry(g);return g;
 };
 create.geometry=glassGeometry;return create;
}
