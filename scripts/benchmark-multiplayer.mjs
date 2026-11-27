import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const sampleMs=10_000,inputMs=100;
const streamEncoding=process.env.DEEPSIM_BENCH_ENCODING||'gzip';
const profiles=['high-swerve','high-swerve','swerve','swerve','elevator','elevator'];
const actions=['level-2','score','drop','intake','level-1','score'];
const percentile=(values,fraction)=>{
  const sorted=[...values].sort((a,b)=>a-b);
  return sorted.length?Number(sorted[Math.ceil(fraction*sorted.length)-1].toFixed(1)):null;
};

async function benchmark(origin){
  const endpoint=new URL('/api/multiplayer',origin);
  const streams=new AbortController();
  const send=(body,signal=AbortSignal.timeout(5000))=>fetch(endpoint,{
    method:'POST',headers:{'Content-Type':'application/json','Accept-Encoding':streamEncoding},body:JSON.stringify(body),signal
  });
  async function post(body){
    const response=await send(body);
    assert.ok(response.ok,`${body.type} returned HTTP ${response.status}`);
    return response.json();
  }
  const host=await post({type:'create',server:true,profileId:profiles[0],options:{visibility:'private',name:'DeepSim benchmark'}});
  let start;
  try{
    const seats=[host];
    for(const profileId of profiles.slice(1))seats.push(await post({type:'join',code:host.code,server:true,profileId}));
    start=await post({type:'start',code:host.code,token:host.token,useServer:true});
    assert.equal(start.roster.length,6);
    assert.equal(start.push,true,`${origin} did not offer a live match stream`);
    const begin=performance.now()+start.countdown*1000+500,end=begin+sampleMs;
    const timeoutMs=Math.ceil(start.countdown*1000+sampleMs+6000);
    const streamSignal=AbortSignal.any([streams.signal,AbortSignal.timeout(timeoutMs)]);

    const results=await Promise.all(seats.map(async(seat,index)=>{
      const address={code:seat.code,token:seat.token,round:start.round};
      const pending=new Map(),arrivals=[],commandAcks=[],inputRoundTrips=[];
      const response=await send({...address,type:'stream',compactPieces:true},streamSignal);
      assert.ok(response.ok&&response.headers.get('Content-Type')?.startsWith('application/x-ndjson'),
        `Seat ${index+1} did not receive NDJSON snapshots`);

      async function read(){
        let tail='',revision=-1;
        for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
          const lines=(tail+chunk).split('\n');
          tail=lines.pop();
          for(const line of lines){
            const frame=JSON.parse(line),now=performance.now();
            for(const [id,entry] of pending){
              if(id>frame.actionAck)break;
              commandAcks.push(now-entry.sentAt);
              pending.delete(id);
            }
            if(now>=end&&pending.size===0)return;
            if(!frame.state||frame.revision<=revision)continue;
            revision=frame.revision;
            if(now>=begin&&now<end)arrivals.push({
              at:now,revision,processingMs:frame.processingMs,bytes:Buffer.byteLength(line)+1
            });
          }
        }
        throw new Error(`Seat ${index+1} stream closed during the sample`);
      }

      async function drive(){
        await sleep(Math.max(0,begin-performance.now()));
        for(let seq=1,actionId=0;begin+(seq-1)*inputMs<end;seq++){
          const now=performance.now();
          if(now>=end||streams.signal.aborted)return;
          if(seq%8===2&&now<end-500){
            const action=actions[(actionId+index)%actions.length];
            pending.set(++actionId,{action,sentAt:now});
          }
          const commands=[...pending].slice(0,8).map(([id,entry])=>({id,action:entry.action}));
          const forward=seq<30?.85:seq%32<16?.65:-.45;
          const input={forward,strafe:index%3===1?.35:0,turn:seq<30?0:Math.sin(seq/7)*.6,
            referenceHeading:seat.alliance==='red'?Math.PI/2:-Math.PI/2};
          await post({...address,type:'server-sync',mailboxOnly:true,packet:{seq,input,commands}});
          inputRoundTrips.push(performance.now()-now);
          await sleep(Math.max(0,begin+seq*inputMs-performance.now()));
        }
      }

      await Promise.all([read(),drive()]);
      return {arrivals,commandAcks,inputRoundTrips,encoding:response.headers.get('Content-Encoding')||'identity',
        configuredSnapshotHz:Number(response.headers.get('X-DeepSim-Snapshot-Hz'))||null};
    }));
    const gaps=results.flatMap(({arrivals})=>arrivals.slice(1).map(({at},i)=>at-arrivals[i].at));
    const frames=results.flatMap(result=>result.arrivals);
    const inputRoundTrips=results.flatMap(result=>result.inputRoundTrips);
    const acks=results.flatMap(result=>result.commandAcks);
    assert.ok(gaps.length&&acks.length,'No snapshot gaps or command acknowledgments were measured');
    return {
      snapshotsPerSecond:results.map(({arrivals})=>arrivals.length/(sampleMs/1000)),
      serverRevisionsPerSecond:results.map(({arrivals})=>arrivals.length>1?
        Number(((arrivals.at(-1).revision-arrivals[0].revision)*1000/(arrivals.at(-1).at-arrivals[0].at)).toFixed(1)):null),
      encoding:results[0].encoding,
      configuredSnapshotHz:results[0].configuredSnapshotHz,
      decodedSnapshotBytes:{median:percentile(frames.map(frame=>frame.bytes),.5)},
      simulationThroughFrameStartMs:{p95:percentile(frames.map(frame=>frame.processingMs),.95)},
      inputRoundTripMs:{median:percentile(inputRoundTrips,.5),p95:percentile(inputRoundTrips,.95)},
      snapshotGapMs:{median:percentile(gaps,.5),p95:percentile(gaps,.95),p99:percentile(gaps,.99)},
      commandToAckMs:{samples:acks.length,median:percentile(acks,.5),p95:percentile(acks,.95)}
    };
  }finally{
    streams.abort();
    const room={code:host.code,token:host.token};
    if(start)await post({...room,type:'abort',round:start.round}).catch(()=>{});
    await post({...room,type:'leave'}).catch(()=>{});
  }
}

async function benchmarkLocal(snapshotHz){
  const child=spawn(process.execPath,[fileURLToPath(new URL('../server.mjs',import.meta.url))],{
    env:{...process.env,PORT:'0',SIM_OPEN_BROWSER:'0',DEEPSIM_DEFAULT_CONNECTION:'server',DEEPSIM_SNAPSHOT_HZ:String(snapshotHz)},
    stdio:['ignore','pipe','inherit']
  });
  const lines=createInterface({input:child.stdout});
  try{
    for await(const line of lines){
      if(line.startsWith('DeepSim: '))return await benchmark(line.slice('DeepSim: '.length));
    }
    throw new Error('DeepSim closed before it opened a local port');
  }finally{
    lines.close();
    child.kill();
  }
}

const origin=process.argv[2];
if(origin)console.log(JSON.stringify({origin,...await benchmark(origin)},null,2));
else for(const targetHz of [30,60])console.log(JSON.stringify({targetHz,...await benchmarkLocal(targetHz)},null,2));
