import {createRoomAPI,SERVER_CLOCK_FAILOVER_MS} from '../multiplayer-room.mjs';
import {assetPrefix,assets} from './generated-assets.js';
import {packRoomPorts,unpackRoomPorts} from '../dist/room-ports.js';
import {packRoomPieces,unpackRoomPieces} from '../dist/room-pieces.js';
import {forwardMatchRequest} from './regional-match.js';

function roomPayload(room){
  const {match}=room;
  return JSON.stringify(match?{...room,match:{...match,field:packRoomPieces(packRoomPorts(match.field))}}:room);
}
function readRoom(payload){
  const room=JSON.parse(payload);
  if(room.match)room.match.field=unpackRoomPieces(unpackRoomPorts(room.match.field));
  return room;
}

export function databaseRoomStore(db){
  return {
    async insert(room,expires){
      const now=Date.now();
      await db.prepare('DELETE FROM multiplayer_rooms WHERE expires_at <= ?').bind(now).run();
      const inserted=await db.prepare('INSERT OR IGNORE INTO multiplayer_rooms (code,revision,expires_at,payload) VALUES (?,0,?,?)')
        .bind(room.code,expires,roomPayload(room)).run();
      return inserted.meta.changes===1;
    },
    async read(code,now){
      const row=await db.prepare('SELECT revision,payload FROM multiplayer_rooms WHERE code=? AND expires_at>?').bind(code,now).first();
      return row?{revision:row.revision,room:readRoom(row.payload)}:null;
    },
    async list(now){
      const {results}=await db.prepare(`SELECT r.payload FROM multiplayer_rooms r
        WHERE expires_at>? AND json_extract(payload,'$.directoryId') IS NOT NULL
          AND json_type(payload,'$.match') IS NULL AND coalesce(json_extract(payload,'$.closed'),0)=0
          AND EXISTS (SELECT 1 FROM json_each(r.payload,'$.players') p
            WHERE json_extract(p.value,'$.id')=json_extract(r.payload,'$.hostId')
              AND json_extract(p.value,'$.seen')>?)
        ORDER BY expires_at DESC LIMIT 30`).bind(now,now-8500).all();
      return results.map(row=>readRoom(row.payload));
    },
    async findPublic(id,now){
      const row=await db.prepare(`SELECT code FROM multiplayer_rooms
        WHERE expires_at>? AND json_extract(payload,'$.directoryId')=?
          AND json_extract(payload,'$.options.visibility')='public'`).bind(now,id).first();
      return row?.code??null;
    },
    async write(room,revision,expires){
      const updated=await db.prepare('UPDATE multiplayer_rooms SET revision=revision+1, expires_at=?, payload=? WHERE code=? AND revision=?')
        .bind(expires,roomPayload(room),room.code,revision).run();
      return updated.meta.changes===1;
    },
    async exchange(code,token,now,packet){
      // Most guest polls only read a committed frame. Load input mailboxes
      // for the clock seat or a guest whose request can take over the clock.
      const read=db.prepare(`SELECT revision,payload,
        CASE WHEN ? - json_extract(r.payload,'$.simulatedAt') >= ?
          OR (? - json_extract(r.payload,'$.simulatedAt') >= 25 AND EXISTS (SELECT 1 FROM json_each(r.payload,'$.players') p
            WHERE json_extract(p.value,'$.id')=json_extract(r.payload,'$.clockSeat')
              AND json_extract(p.value,'$.token')=?))
          THEN (SELECT json_group_array(json_object('id',i.seat_id,'at',i.received_at,'packet',json(i.packet)))
            FROM multiplayer_inputs i WHERE i.room_code=r.code) END AS inbox
        FROM multiplayer_rooms r WHERE r.code=? AND r.expires_at>?`).bind(now,SERVER_CLOCK_FAILOVER_MS,now,token,code,now);
      let row;
      if(packet){
        const input=db.prepare(`INSERT INTO multiplayer_inputs(room_code,seat_id,seq,received_at,packet)
          SELECT r.code,json_extract(p.value,'$.id'),?,?,?
          FROM multiplayer_rooms r,json_each(r.payload,'$.players') p
          WHERE r.code=? AND r.expires_at>? AND json_extract(r.payload,'$.transport')='server'
            AND coalesce(json_extract(r.payload,'$.round'),0)=?
            AND json_extract(p.value,'$.token')=? AND coalesce(json_extract(p.value,'$.left'),0)=0
          ON CONFLICT(room_code,seat_id) DO UPDATE SET seq=excluded.seq,received_at=excluded.received_at,packet=excluded.packet
            WHERE excluded.seq>multiplayer_inputs.seq OR
              coalesce(json_extract(excluded.packet,'$.round'),0)<>coalesce(json_extract(multiplayer_inputs.packet,'$.round'),0)`)
          .bind(packet.seq,now,JSON.stringify(packet),code,now,packet.round,token);
        const [,result]=await db.batch([input,read]);
        [row]=result.results;
      }else row=await read.first();
      return row?{revision:row.revision,room:readRoom(row.payload),inbox:row.inbox&&JSON.parse(row.inbox)}:null;
    }
  };
}

export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(path==='/api/multiplayer'){
      try{
        if(env.DEEPSIM_NODE_ORIGIN)return await forwardMatchRequest(request,env.DEEPSIM_NODE_ORIGIN);
        if(!env.DB)return Response.json({error:'Room storage is unavailable.'},{status:503});
        return await createRoomAPI(databaseRoomStore(env.DB))(request);
      }catch(err){
        console.error('Multiplayer request failed:',err.message);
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
