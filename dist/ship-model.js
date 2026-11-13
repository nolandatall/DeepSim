import * as THREE from './vendor/three.module.js';
// Simplified 2019 ship: recessed chassis, circular hatch apertures, open upper
// loading mouths, sloping divider frames, a narrow spine, and cargo-retaining net.
export function createCargoShip(side,ports,kit){
  const {scene,box,mat,metal,dark,cream,red,blue}=kit,alliance=side<0?red:blue;
  box(2.43,.17,1.15,dark,side*1.445,.085,0);box(2.43,.04,1.416,metal,side*1.445,.195,0);
  box(2.43,.035,.46,alliance,side*1.445,1.215,0);
  const netMaterial=new THREE.LineBasicMaterial({color:'#18232e',transparent:true,opacity:.75});
  for(const p of ports){
    if(p.structure!=='ship'||Math.sign(p.x)!==side)continue;
    const width=Math.abs(p.nx)>.5?.69:.74,face=new THREE.Group();face.position.set(p.x,0,p.z);face.rotation.y=Math.atan2(p.nx,p.nz);scene.add(face);
    const outline=new THREE.Shape();outline.moveTo(-width/2,.215);outline.lineTo(width/2,.215);outline.lineTo(width/2,.80);outline.lineTo(-width/2,.80);outline.closePath();
    const aperture=new THREE.Path();aperture.absarc(0,.4826,.20955,0,Math.PI*2,true);outline.holes.push(aperture);
    const panel=new THREE.Mesh(new THREE.ExtrudeGeometry(outline,{depth:.025,bevelEnabled:false,curveSegments:40}),alliance);face.add(panel);
    for(const x of [-width/2,width/2]){
      box(.027,.59,.04,metal,x,.505,0,face);
      const upper=box(.026,.59,.026,metal,x,1.00,-.145,face);upper.rotation.x=-.54;
      const cheek=box(.035,.30,.29,cream,x,.93,-.14,face);cheek.rotation.x=-.54;
    }
    box(width,.026,.03,metal,0,.80,0,face);box(width,.026,.03,metal,0,1.215,-.31,face);
    const tray=box(width-.04,.024,.56,mat('#727b88'),0,.30,-.26,face);tray.rotation.x=.14;
    // Net at the back of each bay leaves the actual intake opening unobstructed.
    const lines=[];for(let x=-width/2;x<=width/2+.001;x+=.10)lines.push(x,.29,-.53,x,1.20,-.53);for(let y=.29;y<1.21;y+=.10)lines.push(-width/2,y,-.53,width/2,y,-.53);
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));face.add(new THREE.LineSegments(geometry,netMaterial));
    const posts=[];for(const x of [-.25,.25])for(const y of [.33,.47,.61])posts.push(x,y,.038);const postGeometry=new THREE.BufferGeometry();postGeometry.setAttribute('position',new THREE.Float32BufferAttribute(posts,3));face.add(new THREE.Points(postGeometry,new THREE.PointsMaterial({color:'#d2d8df',size:.017,sizeAttenuation:true})));
  }
}
