import {createHash} from 'node:crypto';
import {mkdir,readFile,readdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {build} from 'esbuild';

const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json','.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const dist=resolve('dist');
const assets={};
async function addFiles(directory,prefix=''){
  for(const file of await readdir(directory,{withFileTypes:true})){
    if(file.name.startsWith('.')||file.name==='server')continue;
    const path=resolve(directory,file.name),url=prefix+'/'+file.name;
    if(file.isDirectory())await addFiles(path,url);
    else if(file.isFile()){
      const bytes=await readFile(path);
      assets[url]={type:types[extname(path)]||'application/octet-stream',data:bytes.toString('base64'),
        etag:'"'+createHash('sha256').update(bytes).digest('hex').slice(0,20)+'"'};
    }
  }
}
await addFiles(dist);
await mkdir('dist/server',{recursive:true});
await build({
  entryPoints:['worker/index.js'],outfile:'dist/server/index.js',bundle:true,format:'esm',target:'es2022',minify:true,
  plugins:[{name:'browser-assets',setup(api){
    api.onResolve({filter:/generated-assets\.js$/},()=>({path:'deep-sim-assets',namespace:'deep-sim'}));
    api.onLoad({filter:/.*/,namespace:'deep-sim'},()=>({contents:'export const assets='+JSON.stringify(assets)}));
  }}]
});
