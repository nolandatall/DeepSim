import {randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import {createMemoryRoomStore,createRoomAPI} from './multiplayer-room.mjs';

export function createMultiplayer(){
  const handleRoom=createRoomAPI(createMemoryRoomStore(),{randomHex:size=>randomBytes(size).toString('hex')});
  return {async handle(req,res,route){
    if(route!=='/api/multiplayer'){res.writeHead(404);res.end();return;}
    const request=new Request(new URL(req.url,'http://'+req.headers.host),{
      method:req.method,headers:req.headers,
      ...(req.method==='GET'||req.method==='HEAD'?{}:{body:Readable.toWeb(req),duplex:'half'})
    });
    const response=await handleRoom(request);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(await response.text());
  }};
}
