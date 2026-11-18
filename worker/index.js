import {createRoomAPI} from '../multiplayer-room.mjs';
import {assetPrefix,assets} from './generated-assets.js';

export function databaseRoomStore(db){
  return {
    async insert(room,expires){
      const now=Date.now();
      await db.prepare('DELETE FROM multiplayer_rooms WHERE expires_at <= ?').bind(now).run();
      const inserted=await db.prepare('INSERT OR IGNORE INTO multiplayer_rooms (code,revision,expires_at,payload) VALUES (?,0,?,?)')
        .bind(room.code,expires,JSON.stringify(room)).run();
      return inserted.meta.changes===1;
    },
    async read(code,now){
      const row=await db.prepare('SELECT revision,payload FROM multiplayer_rooms WHERE code=? AND expires_at>?').bind(code,now).first();
      return row?{revision:row.revision,room:JSON.parse(row.payload)}:null;
    },
    async write(room,revision,expires){
      const updated=await db.prepare('UPDATE multiplayer_rooms SET revision=revision+1, expires_at=?, payload=? WHERE code=? AND revision=?')
        .bind(expires,JSON.stringify(room),room.code,revision).run();
      return updated.meta.changes===1;
    }
  };
}

export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(path==='/api/multiplayer'){
      try{
        if(!env.DB)return Response.json({error:'Room storage is unavailable.'},{status:503});
        return await createRoomAPI(databaseRoomStore(env.DB))(request);
      }catch(err){
        console.error('Multiplayer storage request failed:',err.message);
        return Response.json({error:'Room server is temporarily unavailable.'},{status:503});
      }
    }
    if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405});
    const versioned=path.startsWith(assetPrefix);
    const key=path==='/'?'/index.html':versioned?path.slice(assetPrefix.length-1):path;
    const entry=Object.hasOwn(assets,key)?assets[key]:null;
    if(!entry)return new Response('Not found',{status:404});
    const headers={'Content-Type':entry.type,'Cache-Control':versioned&&key!=='/index.html'?'public, max-age=31536000, immutable':'no-cache','X-Content-Type-Options':'nosniff'};
    if(request.headers.get('If-None-Match')===entry.etag)return new Response(null,{status:304,headers:{...headers,ETag:entry.etag}});
    let bytes=null;
    if(request.method==='GET'){
      const decoded=atob(entry.data);
      bytes=new Uint8Array(decoded.length);
      for(let index=0;index<decoded.length;index++)bytes[index]=decoded.charCodeAt(index);
    }
    return new Response(bytes,{headers:{...headers,ETag:entry.etag}});
  }
};
