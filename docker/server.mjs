import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {parseTarget,parsePayload,callBackend,MAX_REQUEST_BYTES} from './proxy-core.mjs';
const root=new URL('./public/',import.meta.url);
const files=new Map(['index.html','app.js','config.js','core.js','presets.js','styles.css','vendor/js-yaml.min.js','vendor/js-yaml.LICENSE'].map(x=>['/'+x,x]));
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8'};
export function createServer({upstream=process.env.N8N_WEBHOOK_URL||'',secret=process.env.N8N_AUTH_TOKEN||'',fetcher=fetch}={}){
 let active=false;
 const target=parseTarget(upstream);
 return http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cache-Control','no-store');
  const json=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  // Reject DNS rebinding and cross-origin browser submissions.
  if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host||''))return json(403,{error:'Localhost only'});
  const path=new URL(req.url,'http://localhost').pathname;
  if(req.method==='GET'&&path==='/api/status')return json(200,{gradingEnabled:!!target});
  if(req.method==='POST'&&path==='/api/grade'){
   if(req.headers.origin!=='http://'+req.headers.host||req.headers['x-skill-linter']!=='local')return json(403,{error:'Same-origin requests only'});
   if(!target)return json(503,{error:'AI grading is not configured. Local checks remain available.'});
   if(active)return json(429,{error:'A grading request is already running.'});
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(415,{error:'JSON required'});
   active=true;
   try{
    let size=0;const chunks=[];
    for await(const chunk of req){size+=chunk.length;if(size>MAX_REQUEST_BYTES){json(413,{error:'Request too large'});req.resume();return;}chunks.push(chunk);}
    let input;try{input=JSON.parse(Buffer.concat(chunks).toString());}catch{return json(400,{error:'Invalid JSON'});}
    const {payload,error}=parsePayload(input);
    if(error)return json(400,{error});
    return json(200,await callBackend({target,secret,payload,fetcher}));
   }catch{return json(502,{error:'Grading backend unavailable or returned an error. No retry was sent.'});}
   finally{active=false;}
  }
  if(req.method!=='GET'&&req.method!=='HEAD')return json(405,{error:'Method not allowed'});
  const file=files.get(path==='/'?'/index.html':path);
  if(!file)return json(404,{error:'Not found'});
  try{const body=await readFile(new URL(file,root));res.writeHead(200,{'Content-Type':types[file.split('.').pop()]||'text/plain; charset=utf-8'});res.end(req.method==='HEAD'?undefined:body);}
  catch{json(500,{error:'Unable to read asset'});}
 });
}
if(process.argv[1]&&import.meta.url===new URL(process.argv[1],'file:').href){
 const server=createServer();
 server.requestTimeout=90000;server.headersTimeout=10000;
 server.listen(Number(process.env.PORT||8080),process.env.HOST||'127.0.0.1',()=>console.log('Ducking Debug local server ready'));
}
