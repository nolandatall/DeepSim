import {shipBayBounds,SHIP_SHOULDER_HEIGHT,SHIP_FRONT,SHIP_HALF_WIDTH} from './ship-layout.js';
const R=.1651,TOLERANCE=.004;
// A scoring sensor lives inside each physical compartment, below its open
// upper mouth. It checks the ball's volume, never its intended shot or entry
// direction. Roof/rail contact and a ball beside a bay cannot trigger it.
export function cargoInsideShipBay(ball,port){
 if(port.structure!=='ship'||!Number.isFinite(ball.x)||!Number.isFinite(ball.y)||!Number.isFinite(ball.z)||ball.y<.30+R-.018||ball.y+R>SHIP_SHOULDER_HEIGHT+.012)return false;
 const b=shipBayBounds(port),margin=R-TOLERANCE;
 return ball.x>=b.x0+margin&&ball.x<=b.x1-margin&&ball.z>=b.z0+margin&&ball.z<=b.z1-margin;
}
export function containedShipPort(state,ball){
 if(ball.y<.30+R-.018||ball.y+R>SHIP_SHOULDER_HEIGHT+.012||Math.abs(ball.x)>SHIP_FRONT||Math.abs(ball.z)>SHIP_HALF_WIDTH)return null;
 return state.ports.find(port=>!port.cargo&&cargoInsideShipBay(ball,port)&&!state.flights.some(other=>other!==ball&&!other.done&&other.physics==='ship'&&cargoInsideShipBay(other,port)))||null;
}
