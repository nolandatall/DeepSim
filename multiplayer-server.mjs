import {randomBytes} from 'node:crypto';
import {pipeline,Readable} from 'node:stream';
import {constants,createGzip} from 'node:zlib';
import {createMemoryRoomStore,createRoomAPI} from './multiplayer-room.mjs';

export function createMultiplayer({defaultConnection,snapshotHz}={}){
  const handleRoom=createRoomAPI(createMemoryRoomStore(),{push:true,defaultConnection,snapshotHz,randomHex:size=>randomBytes(size).toString('hex')});
  return {async handle(req,res,route){
    if(route!=='/api/multiplayer'){res.writeHead(404);res.end();return;}
    // HTTPS hosts terminate TLS at the proxy before forwarding to Node.
    const protocol=req.headers['x-forwarded-proto']==='https'?'https:':'http:';
    const request=new Request(new URL(req.url,protocol+'//'+req.headers.host),{
      method:req.method,headers:req.headers,
      ...(req.method==='GET'||req.method==='HEAD'?{}:{body:Readable.toWeb(req),duplex:'half'})
    });
    const response=await handleRoom(request);
    const headers=Object.fromEntries(response.headers);
    if(response.headers.get('Content-Type')==='application/x-ndjson'){
      const body=Readable.fromWeb(response.body);
      const gzip=req.headers['accept-encoding']?.split(',').some(value=>{
        const [encoding,quality]=value.trim().split(';');
        return encoding==='gzip'&&(!quality||Number(quality.trim().slice(2))>0);
      });
      headers.vary='Accept-Encoding';
      if(gzip)headers['content-encoding']='gzip';
      res.writeHead(response.status,headers);
      res.flushHeaders();
      // Flush immediately so compression saves bandwidth without batching snapshots.
      const streams=gzip?[body,createGzip({level:1,flush:constants.Z_SYNC_FLUSH}),res]:[body,res];
      pipeline(streams,()=>{});
      return;
    }
    res.writeHead(response.status,headers);
    res.end(await response.text());
  }};
}
