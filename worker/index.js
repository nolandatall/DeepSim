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
    },
    async exchange(code,token,now,packet){
      const read=db.prepare(`SELECT revision,payload,
        (SELECT json_group_array(json_object('id',i.seat_id,'at',i.received_at,'packet',json(i.packet)))
         FROM multiplayer_inputs i WHERE i.room_code=r.code) AS inbox
        FROM multiplayer_rooms r WHERE r.code=? AND r.expires_at>?`).bind(code,now);
      let row;
      if(packet){
        const input=db.prepare(`INSERT INTO multiplayer_inputs(room_code,seat_id,seq,received_at,packet)
          SELECT r.code,json_extract(p.value,'$.id'),?,?,?
          FROM multiplayer_rooms r,json_each(r.payload,'$.players') p
          WHERE r.code=? AND r.expires_at>? AND json_extract(r.payload,'$.transport')='server'
            AND json_extract(p.value,'$.token')=? AND coalesce(json_extract(p.value,'$.left'),0)=0
          ON CONFLICT(room_code,seat_id) DO UPDATE SET seq=excluded.seq,received_at=excluded.received_at,packet=excluded.packet
            WHERE excluded.seq>multiplayer_inputs.seq`).bind(packet.seq,now,JSON.stringify(packet),code,now,token);
        const [,result]=await db.batch([input,read]);
        [row]=result.results;
      }else row=await read.first();
      return row?{revision:row.revision,room:JSON.parse(row.payload),inbox:JSON.parse(row.inbox)}:null;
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
