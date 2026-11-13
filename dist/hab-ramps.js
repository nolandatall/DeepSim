// Manual 4.5: 3-in L1 deck, 11.5-in / 15-degree ramps on front and sides.
const H=.08,X0=5.8,X1=6.09,X2=7,Z=1.625,OUT=1.915;
export const HAB_RAMP_TRIANGLES=[];
const quad=(a,b,c,d)=>HAB_RAMP_TRIANGLES.push([a,b,c],[a,c,d]);
quad([X0,0,-Z],[X1,H,-Z],[X1,H,Z],[X0,0,Z]);
for(const side of [-1,1]){
 quad([X1,H,side*Z],[X2,H,side*Z],[X2,0,side*OUT],[X1,0,side*OUT]);
 quad([X0,0,side*Z],[X1,H,side*Z],[X1,0,side*OUT],[X0,0,side*OUT]);
}
export function rampHeight(x,z){return Math.max(0,Math.min(H,(x-X0)*H/(X1-X0),(OUT-Math.abs(z))*H/(OUT-Z)));}
