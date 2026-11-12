// Simulation state is independent of Three.js and the page. Units are metres / seconds.
export const FIELD = { length: 16.46, width: 8.23 };
export const PROFILES = [
  { id: 'elevator', name: 'Elevator Generalist', drive: 'tank', description: 'Stable tank drive. Hatch and cargo placement on all three rocket levels.', maxLevel: 3, speed: 3.3, turn: 2.3, color: '#a6e8df' },
  { id: 'hatch', name: 'Hatch Runner', drive: 'tank', description: 'Low, simple hatch specialist. Fast travel, with level-one placement.', maxLevel: 1, speed: 4.0, turn: 2.7, color: '#e9c78d', hatchOnly: true },
  { id: 'swerve', name: 'Compact Swerve', drive: 'swerve', description: 'Independent translation and rotation. Low hatch and cargo placement.', maxLevel: 1, speed: 3.7, turn: 2.5, color: '#c3b2f3' }
];
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export function makePorts() {
  const ports = [];
  for (const alliance of ['red', 'blue']) {
    const side = alliance === 'red' ? -1 : 1;
    for (const z of [-0.82, 0.82]) for (const x of [0.55, 1.33, 2.10])
      ports.push({ id: `${alliance}-ship-${x}-${z}`, alliance, structure: 'ship', x: side * x, z, nx: 0, nz: Math.sign(z), level: 1, hatch: true, cargo: false });
    for (const z of [-0.37, 0.37])
      ports.push({ id: `${alliance}-ship-front-${z}`, alliance, structure: 'ship', x: side * 2.62, z, nx: side, nz: 0, level: 1, hatch: false, cargo: false });
    for (const rz of [-3.55, 3.55]) for (const face of [-1, 1]) for (let level = 1; level <= 3; level++) {
      const nx = face * .8, nz = -Math.sign(rz) * .6;
      ports.push({ id: `${alliance}-rocket-${rz}-${face}-${level}`, alliance, structure: 'rocket', x: side * 2.44 + nx * .55, z: rz + nz * .55, nx, nz, level, hatch: false, cargo: false });
    }
  }
  return ports;
}
export function createState(profileId = 'elevator', alliance = 'red', speedScale = 1) {
  const profile = PROFILES.find(p => p.id === profileId) || PROFILES[0];
  const side = alliance === 'red' ? -1 : 1;
  return { version: 1, profileId: profile.id, alliance, speedScale, mode: 'practice', elapsed: 0,
    robot: { x: side * 6.35, z: -.9, heading: -side * Math.PI / 2, vx: 0, vz: 0, level: 1, held: null },
    ports: makePorts(), pieces: [-2.5, 0, 2.5].flatMap(z => [-1, 1].map(s => ({ x: s * 5.35, z, active: true }))),
    score: { red: 0, blue: 0 }, scored: { hatch: 0, cargo: 0 }, selectedPiece: 'hatch', events: [] };
}
export const profileFor = state => PROFILES.find(p => p.id === state.profileId);
export function blocked(x, z) {
  if (Math.abs(x) > 7.75 || Math.abs(z) > 3.64) return true;
  if (Math.abs(x) < 2.99 && Math.abs(z) < 1.14) return true;
  for (const rx of [-2.44, 2.44]) for (const rz of [-3.55, 3.55]) if (Math.hypot(x-rx, z-rz) < .92) return true;
  return false;
}
export function tick(state, input, dt) {
  if (state.mode === 'finished') return;
  dt = clamp(dt, 0, 1/30);
  state.elapsed += dt;
  if (state.mode === 'match' && state.elapsed >= 150) { state.elapsed = 150; state.mode = 'finished'; return; }
  const p = profileFor(state), r = state.robot;
  r.heading = wrap(r.heading + (input.turn || 0) * p.turn * dt);
  let f = input.forward || 0, l = p.drive === 'swerve' ? input.strafe || 0 : 0;
  const magnitude = Math.max(1, Math.hypot(f, l)); f /= magnitude; l /= magnitude;
  const speed = p.speed * state.speedScale;
  const tx = (Math.sin(r.heading)*f + Math.cos(r.heading)*l)*speed;
  const tz = (Math.cos(r.heading)*f - Math.sin(r.heading)*l)*speed;
  const alpha = 1-Math.exp(-dt*8);
  r.vx += (tx-r.vx)*alpha; r.vz += (tz-r.vz)*alpha;
  const nx = r.x+r.vx*dt, nz = r.z+r.vz*dt;
  if (!blocked(nx,r.z)) r.x = nx; else r.vx = 0;
  if (!blocked(r.x,nz)) r.z = nz; else r.vz = 0;
}
export function nearestPort(state) {
  return state.ports.filter(p => p.alliance === state.alliance && p.level === state.robot.level)
    .map(p => ({ port: p, distance: Math.hypot(state.robot.x-p.x, state.robot.z-p.z) }))
    .sort((a,b) => a.distance-b.distance)[0];
}
export function targetStatus(state) {
  const result = nearestPort(state), r = state.robot;
  if (!result) return { ready: false, message: 'No target at this height.' };
  const p = result.port;
  const dot = Math.sin(r.heading)*(-p.nx)+Math.cos(r.heading)*(-p.nz);
  const outside = (r.x-p.x)*p.nx+(r.z-p.z)*p.nz > .3;
  if (!r.held) return { ...result, ready: false, message: 'Collect a hatch or cargo first.' };
  if (result.distance > 1.0) return { ...result, ready: false, message: 'Drive closer to the highlighted port.' };
  if (!outside || dot < .85) return { ...result, ready: false, message: 'Turn the intake toward the port.' };
  if (r.held === 'hatch' && p.hatch) return { ...result, ready: false, message: 'This port already has a hatch.' };
  if (r.held === 'cargo' && !p.hatch) return { ...result, ready: false, message: 'Place a hatch here before cargo.' };
  if (r.held === 'cargo' && p.cargo) return { ...result, ready: false, message: 'This cargo bay is full.' };
  return { ...result, ready: true, message: 'Aligned. Press Space to place.' };
}
const event = (s, type, details = {}) => s.events.push({ time: s.elapsed, type, ...details });
export function collect(state) {
  if (state.mode === 'finished') return 'Reset the field to keep practicing.';
  const r = state.robot, p = profileFor(state);
  if (r.held) return 'Already holding a game piece. Use X to drop it.';
  if (state.selectedPiece === 'cargo' && p.hatchOnly) return 'This hatch specialist cannot carry cargo.';
  const stationX = state.alliance === 'red' ? -7.68 : 7.68;
  const atStation = Math.abs(r.x-stationX) < 1.05 && Math.abs(Math.abs(r.z)-2.85)<.85;
  if (atStation) { r.held = state.selectedPiece; event(state,'collect',{ piece:r.held, source:'station' }); return `${r.held === 'hatch' ? 'Hatch' : 'Cargo'} collected from loading station.`; }
  if (state.selectedPiece === 'cargo') {
    const piece = state.pieces.find(g => g.active && Math.hypot(g.x-r.x,g.z-r.z)<.9);
    if (piece) { piece.active = false; r.held = 'cargo'; event(state,'collect',{ piece:'cargo', source:'floor' }); return 'Floor cargo collected.'; }
  }
  return 'Visit a glowing loading station at your alliance wall, or collect orange floor cargo.';
}
export function place(state) {
  if (state.mode === 'finished') return 'The match has ended.';
  const status = targetStatus(state);
  if (!status.ready) return status.message;
  const piece = state.robot.held, points = piece === 'hatch' ? 2 : 3;
  status.port[piece] = true; state.robot.held = null;
  state.score[state.alliance] += points; state.scored[piece]++;
  event(state, 'score', { piece, portId:status.port.id, points });
  return `${piece === 'hatch' ? 'Hatch secured' : 'Cargo placed'} · +${points} points`;
}
export function drop(state) {
  if (state.robot.held === 'cargo') state.pieces.push({ x:state.robot.x+Math.sin(state.robot.heading)*.75, z:state.robot.z+Math.cos(state.robot.heading)*.75, active:true });
  state.robot.held = null;
}
export function changeLevel(state, level) {
  state.robot.level = clamp(level,1,profileFor(state).maxLevel);
}
export const snapshot = s => JSON.parse(JSON.stringify(s));
export function validateReplay(data) {
  if (data?.format !== 'deepspacesim-replay-v1' || !Array.isArray(data.frames) || data.frames.length<1 || data.frames.length>4600) throw Error('Choose a DeepSpaceSim replay file.');
  let previous = -1;
  const frames = data.frames.map(frame => {
    const s = frame.state;
    if (!Number.isFinite(frame.time) || frame.time<previous || frame.time>900 || !s || !PROFILES.some(p=>p.id===s.profileId) || !['red','blue'].includes(s.alliance)) throw Error('Replay has invalid frame data.');
    previous = frame.time;
    const r = s.robot;
    if (!r || !['x','z','heading'].every(k=>Number.isFinite(r[k])) || Math.abs(r.x)>10 || Math.abs(r.z)>6 || ![1,2,3].includes(r.level) || ![null,'hatch','cargo'].includes(r.held)) throw Error('Replay has invalid robot data.');
    if (!Array.isArray(s.ports) || s.ports.length!==40 || !Array.isArray(s.pieces) || s.pieces.length>500 || !s.pieces.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z))) throw Error('Replay has invalid field data.');
    // Keep only known state fields; use canonical port geometry rather than file-provided coordinates.
    const clean = createState(s.profileId,s.alliance);
    Object.assign(clean.robot,{x:r.x,z:r.z,heading:r.heading,level:r.level,held:r.held});
    for (let i=0;i<clean.ports.length;i++) { clean.ports[i].hatch=!!s.ports[i].hatch; clean.ports[i].cargo=!!s.ports[i].cargo; }
    clean.pieces=s.pieces.map(p=>({x:p.x,z:p.z,active:!!p.active}));
    clean.score={red:clamp(Number(s.score?.red)||0,0,999),blue:clamp(Number(s.score?.blue)||0,0,999)};
    clean.scored={hatch:clamp(Number(s.scored?.hatch)||0,0,99),cargo:clamp(Number(s.scored?.cargo)||0,0,99)};
    clean.elapsed=frame.time; clean.mode='practice';
    return {time:frame.time,state:clean};
  });
  return {format:'deepspacesim-replay-v1',frames};
}
