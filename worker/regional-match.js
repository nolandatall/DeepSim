export async function forwardMatchRequest(request,origin){
  const publicURL=new URL(request.url);
  const requestOrigin=request.headers.get('Origin');
  if(requestOrigin&&requestOrigin!==publicURL.origin){
    return Response.json({error:'Open DeepSim from the match site to join.'},{status:403});
  }
  if(request.method!=='GET'&&request.method!=='POST'){
    return Response.json({error:'Method unavailable.'},{status:405});
  }

  const target=new URL(origin);
  if(target.protocol!=='https:'||target.href!==target.origin+'/'){
    throw new Error('DEEPSIM_NODE_ORIGIN must be an HTTPS origin.');
  }
  target.pathname='/api/multiplayer';
  target.search=publicURL.search;
  const headers=new Headers();
  if(requestOrigin)headers.set('Origin',target.origin);
  const contentType=request.headers.get('Content-Type');
  if(contentType)headers.set('Content-Type',contentType);

  // Keep the compressed stream intact so snapshots can pass through as they arrive.
  return fetch(target,{
    method:request.method,headers,redirect:'error',signal:request.signal,
    ...(request.method==='POST'?{body:request.body,duplex:'half'}:{})
  });
}
