import test from 'node:test';
import assert from 'node:assert/strict';
import {forwardMatchRequest} from '../worker/regional-match.js';

const publicOrigin='https://deepsim.example',regionalOrigin='https://matches.example';

test('the public match route forwards only needed headers and returns the same live stream',async t=>{
  const controller=new AbortController();
  const request=new Request(publicOrigin+'/api/multiplayer?test=1',{
    method:'POST',body:JSON.stringify({type:'stream'}),signal:controller.signal,
    headers:{'Content-Type':'application/json',Origin:publicOrigin,Cookie:'site=secret','X-Forwarded-Host':'wrong.example'}
  });
  const upstream=new Response('snapshot\n',{headers:{'Content-Type':'application/x-ndjson','Content-Encoding':'gzip'}});
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url.href,regionalOrigin+'/api/multiplayer?test=1');
    assert.equal(options.method,'POST');
    assert.equal(options.body,request.body);
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.get('Origin'),regionalOrigin);
    assert.equal(options.headers.get('Content-Type'),'application/json');
    assert.equal(options.headers.has('Cookie'),false);
    assert.equal(options.headers.has('X-Forwarded-Host'),false);
    assert.equal(options.signal,request.signal);
    return upstream;
  });
  assert.equal(await forwardMatchRequest(request,regionalOrigin),upstream);
  assert.equal(upstream.bodyUsed,false);
});

test('the regional match route preserves the site origin check and requires an HTTPS origin',async()=>{
  const foreign=new Request(publicOrigin+'/api/multiplayer',{headers:{Origin:'https://other.example'}});
  assert.equal((await forwardMatchRequest(foreign,regionalOrigin)).status,403);
  const request=new Request(publicOrigin+'/api/multiplayer');
  await assert.rejects(forwardMatchRequest(request,'http://matches.example'),/HTTPS origin/);
  await assert.rejects(forwardMatchRequest(request,regionalOrigin+'/path'),/HTTPS origin/);
});
