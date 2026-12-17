// Cloudflare Pages Function: POST /api/grade
// Server-side proxy to the n8n webhook. N8N_WEBHOOK_URL and N8N_AUTH_TOKEN are encrypted
// Pages secrets read from env at request time; neither is ever sent to the browser.
import {publicConfig,parsePayload,callBackend,readLimited,jsonResponse,MAX_REQUEST_BYTES} from '../../docker/proxy-core.mjs';
export async function onRequestPost({request,env}){
 // Blocks cross-site browser submissions. It does not stop scripted clients: see README, "Before you go public".
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('X-Skill-Linter')!=='local')return jsonResponse(403,{error:'Same-origin requests only'});
 const config=publicConfig(env);
 if(!config)return jsonResponse(503,{error:'AI grading is not configured. Local checks remain available.'});
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))return jsonResponse(415,{error:'JSON required'});
 let text;
 try{text=await readLimited(request.body,MAX_REQUEST_BYTES);}
 catch(e){return e instanceof RangeError?jsonResponse(413,{error:'Request too large'}):jsonResponse(400,{error:'Unreadable request'});}
 let input;try{input=JSON.parse(text);}catch{return jsonResponse(400,{error:'Invalid JSON'});}
 const {payload,error}=parsePayload(input);
 if(error)return jsonResponse(400,{error});
 try{return jsonResponse(200,await callBackend({...config,payload}));}
 catch{return jsonResponse(502,{error:'Grading backend unavailable or returned an error. No retry was sent.'});}
}
export const onRequest=()=>jsonResponse(405,{error:'Method not allowed'},{Allow:'POST'});
