import {CARGO_RADIUS,FIELD,makePorts} from './engine.js';
import {DEPOTS,depotCargo,depotRails} from './depots.js';
import {fieldMarkings} from './field-markings.js';
import {LOADING_STATIONS} from './loading-stations.js';
import {SHIP_AFT,SHIP_END_BULKHEAD,SHIP_FRONT,SHIP_HALF_WIDTH,SHIP_ROOF_FRONT,SHIP_ROOF_HALF_WIDTH,SHIP_SIDE_CENTERS} from './ship-layout.js';

const colors={'-1':{trim:'#ff6b74',top:'#b82436',edge:'#671f2c'},1:{trim:'#6faaff',top:'#225cb2',edge:'#213c73'}};
const rect=(x,y,w,h,fill,attrs='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${attrs}/>`;
const tape=(x,z,w,d,color)=>rect(x-w/2,z-d/2,w,d,color);
const markings=fieldMarkings(makePorts());
const cargo=depotCargo();

function hab(side){
  const {trim,top,edge}=colors[side];
  return `<g transform="scale(${side} 1)">
    <path d="M7-1.915H6.09L5.8-1.625v3.25l.29.29H7z" fill="#8b97a6" stroke="#404958" stroke-width=".032"/>
    ${rect(6.09,-1.625,.91,3.25,'#c7cdd2','stroke="#697484" stroke-width=".035"')}
    ${rect(7,-1.63,1.23,3.26,edge,'stroke="#222e3b" stroke-width=".05"')}
    ${[-1.625,-.61,.61].map((z,i)=>rect(7.06,z+.035,1.163,i===1?1.15:.945,top)).join('')}
    <path d="M7.06-1.59v.945m0 .07v1.15m0 .07v.945" stroke="${trim}" stroke-width=".065"/>
    <path d="M6.09-1.61v3.22m.82-3.22v3.22" stroke="#e0e4e8" stroke-width=".022" opacity=".65"/>
  </g>`;
}

function cargoShip(id){
  const h=SHIP_HALF_WIDTH,roof=SHIP_ROOF_HALF_WIDTH;
  return `<g stroke-linejoin="round">
    ${rect(-SHIP_FRONT+.06,-h+.09,SHIP_FRONT*2,h*2,'#121a24','rx=".08" opacity=".38"')}
    ${rect(-SHIP_AFT,-h,SHIP_AFT*2,h*2,'#8aa7b8','stroke="#a0adbc" stroke-width=".04"')}
    <path d="M${-SHIP_AFT} ${-roof}H${SHIP_AFT}m${-2*SHIP_AFT} ${2*roof}H${SHIP_AFT}" stroke="#d0d9e1" stroke-width=".03"/>
    ${[-1,1].map(side=>{
      const {trim,top,edge}=colors[side];
      const ribs=[...SHIP_SIDE_CENTERS.map(x=>x-.265),SHIP_END_BULKHEAD];
      return `<g transform="scale(${side} 1)">
        ${rect(SHIP_AFT,-h,SHIP_FRONT-SHIP_AFT,h*2,edge,'stroke="#222a36" stroke-width=".05"')}
        <path d="M${SHIP_AFT} ${-h}H${SHIP_FRONT}L${SHIP_ROOF_FRONT} ${-roof}H${SHIP_AFT}z M${SHIP_AFT} ${h}H${SHIP_FRONT}L${SHIP_ROOF_FRONT} ${roof}H${SHIP_AFT}z" fill="url(#${id}-net)" stroke="#aebac8" stroke-width=".036"/>
        <path d="${ribs.map(x=>`M${x} ${-h}V${-roof}M${x} ${roof}V${h}`).join(' ')}" stroke="#adb8c6" stroke-width=".036"/>
        ${rect(SHIP_AFT,-roof,SHIP_ROOF_FRONT-SHIP_AFT,roof*2,top,'stroke="#d3dbe4" stroke-width=".03"')}
        <path d="M${SHIP_AFT} ${-roof+.045}H${SHIP_ROOF_FRONT}M${SHIP_FRONT} ${-h}V${h}" stroke="${trim}" stroke-width=".055"/>
        <path d="M${SHIP_ROOF_FRONT} 0H${SHIP_FRONT}" stroke="#adb8c6" stroke-width=".032"/>
      </g>`;
    }).join('')}
  </g>`;
}

function rocket(side,z,id){
  const {trim,top}=colors[side];
  return `<g transform="translate(${side*2.44} ${z}) scale(1 ${-Math.sign(z)})" stroke-linejoin="round">
    <path d="M-.64-.5L-1.08-.48l.43.36h1.3l.43-.36L.64-.5z" fill="#1e2936" stroke="#141f29" stroke-width=".04"/>
    <path d="M-.64-.47h-.34l.38.29h1.2l.38-.29H.64z" fill="${top}"/>
    <circle cx=".045" cy=".06" r=".61" fill="#151d27" opacity=".46"/>
    <path d="M-.54-.37H.54L.63.075.26.52h-.52L-.63.075z" fill="url(#${id}-steel)" stroke="#293645" stroke-width=".045"/>
    <circle cy="-.05" r=".47" fill="#202b37" stroke="#d1d8e1" stroke-width=".035"/>
    <path d="M-.47-.05A.47.47 0 0 0 .47-.05z" fill="${top}"/>
    <path d="M-.36.005a.365.365 0 0 0 .42.29" fill="none" stroke="${trim}" stroke-width=".043"/>
    <path d="M-.48.23l.21.25m.75-.25-.21.25" stroke="#eef1f4" stroke-width=".032"/>
  </g>`;
}

function depots(id){
  return DEPOTS.map(depot=>{
    const {trim}=colors[depot.side];
    const rails=depotRails.filter(rail=>rail.depotId===depot.id);
    return `<g data-field-depot="${depot.id}">
      ${rails.map(rail=>rect(rail.lo,rail.z0,rail.hi-rail.lo,rail.z1-rail.z0,'#253144',`stroke="${trim}" stroke-width=".025"`)).join('')}
      ${cargo.filter(piece=>piece.depotId===depot.id).map(({x,z})=>{
        const y=z-depot.lane*.025,r=CARGO_RADIUS*.78;
        return `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id}-cargo)" stroke="#a95929" stroke-width=".024"/>
          <path d="M${x-r*.8} ${y-r*.55}q${r*.5} ${r*1.2} ${r*1.58} ${r*1.06}" stroke="#9f4b20" stroke-width=".015" fill="none" opacity=".7"/>`;
      }).join('')}
    </g>`;
  }).join('');
}

export function fieldOverviewMarkup(id='field',width=860,height=430,scale=50){
  const x=FIELD.length/2,z=FIELD.width/2;
  return `<defs>
    <linearGradient id="${id}-carpet" x2="0" y2="1"><stop stop-color="#556171"/><stop offset="1" stop-color="#414d5d"/></linearGradient>
    <linearGradient id="${id}-steel" x2="1" y2="1"><stop stop-color="#d7e0e7"/><stop offset="1" stop-color="#8593a3"/></linearGradient>
    <radialGradient id="${id}-cargo" cx=".33" cy=".25" r=".74"><stop stop-color="#ffd186"/><stop offset=".52" stop-color="#f29537"/><stop offset="1" stop-color="#ce641d"/></radialGradient>
    <pattern id="${id}-tiles" width=".5" height=".5" patternUnits="userSpaceOnUse"><path d="M.5 0H0v.5" fill="none" stroke="#a1adbc" opacity=".18" stroke-width=".024"/></pattern>
    <pattern id="${id}-net" width=".115" height=".115" patternUnits="userSpaceOnUse"><rect width=".115" height=".115" fill="#334254"/><path d="M.115 0H0v.115" fill="none" stroke="#90a0af" stroke-width=".022"/></pattern>
  </defs><g transform="translate(${width/2} ${height/2}) scale(${scale})" pointer-events="none" aria-hidden="true">
    ${rect(-x,-z,2*x,2*z,`url(#${id}-carpet)`,'stroke="#253348" stroke-width=".055" rx=".045"')}
    ${rect(-x,-z,2*x,2*z,`url(#${id}-tiles)`)}
    <path d="M0 ${-z}V${z}" stroke="#b3bdca" stroke-width=".033" stroke-dasharray=".13 .12" opacity=".58"/>
    ${markings.map(mark=>{
      const offset=mark.type==='alignment'?mark.length/2:0,angle=Math.atan2(mark.nx,mark.nz)*180/Math.PI;
      return `<g transform="translate(${mark.x+mark.nx*offset} ${mark.z+mark.nz*offset}) rotate(${-angle})" opacity="${mark.type==='alignment'?'.72':'.54'}">${tape(0,0,mark.width,mark.length,mark.color)}</g>`;
    }).join('')}
    ${[-1,1].map(side=>hab(side)+[-3.55,3.55].map(lane=>rocket(side,lane,id)).join('')).join('')}
    ${LOADING_STATIONS.map(({side,x,z})=>tape(side*7.63,z,.65,1.1,'#b78b48')+tape(x,z,.18,1.08,colors[side].trim)+tape(x,z,.16,.49,'#344150')).join('')}
    ${cargoShip(id)}${depots(id)}
    ${[-1,1].map(side=>tape(0,side*(z-.024),2*x,.05,'#a4aebc')+tape(side*(x-.023),0,.046,2*z,colors[side].trim)).join('')}
  </g>`;
}
