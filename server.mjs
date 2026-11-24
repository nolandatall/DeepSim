import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {networkInterfaces} from 'node:os';
import {createMultiplayer} from './multiplayer-server.mjs';
const multiplayer=createMultiplayer({
  defaultConnection:process.env.DEEPSIM_DEFAULT_CONNECTION,
  snapshotHz:process.env.DEEPSIM_SNAPSHOT_HZ==='60'?60:30
});
const root = path.resolve(fileURLToPath(new URL('./dist/', import.meta.url)));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.ttf': 'font/ttf' };
const server = http.createServer(async (req, res) => {
  try {
    const route = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if(route.startsWith('/api/')){await multiplayer.handle(req,res,route);return;}
    const file = path.resolve(root, '.' + (route === '/' ? '/index.html' : route));
    if (!file.startsWith(root+path.sep)) { res.writeHead(403); res.end(); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
});
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'Port 4173 is already in use. Close the other DeepSim server window and try again.':error.message);process.exitCode=1;});
const network=process.argv.includes('--lan');
server.listen(Number(process.env.PORT || 4173),network?'0.0.0.0':'127.0.0.1', () => {
  const url='http://localhost:' + server.address().port;
  console.log('DeepSim: '+url);
  if(network)for(const entries of Object.values(networkInterfaces()))for(const entry of entries||[]){
    if(entry.family==='IPv4'&&!entry.internal)console.log('LAN: http://'+entry.address+':'+server.address().port);
  }
  if(process.env.SIM_OPEN_BROWSER==='1'&&process.platform==='darwin')spawn('open',[url],{stdio:'ignore'});
});
