import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {spawn} from 'node:child_process';
const root = fileURLToPath(new URL('./dist/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  try {
    const route = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.resolve(root, '.' + (route === '/' ? '/index.html' : route));
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
});
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'Port 4173 is already in use. Close the other DeepSpaceSim server window and try again.':error.message);process.exitCode=1;});
server.listen(Number(process.env.PORT || 4173), '127.0.0.1', () => {
  const url='http://localhost:' + server.address().port;
  console.log('DeepSpaceSim: '+url);
  if(process.env.SIM_OPEN_BROWSER==='1'&&process.platform==='darwin')spawn('open',[url],{stdio:'ignore'});
});
