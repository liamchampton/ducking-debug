// Shared proxy rules for the localhost server (server.mjs) and the Cloudflare Pages
// Functions (../functions/api). Web-standard APIs only, so it runs on Node 22+ and Workers.
// The webhook URL and token are only ever read from server-side environment variables.
export const AUTH_HEADER='X-Skill-Linter-Key';
export const MAX_CONTENT_CHARS=40000; // the backend skips AI grading above this
export const MAX_REQUEST_BYTES=300000;
export const MAX_RESPONSE_BYTES=2000000;
export const UPSTREAM_TIMEOUT_MS=85000;
const LOOPBACK=['localhost','127.0.0.1'];
const GITHUB_HOSTS=['github.com','raw.githubusercontent.com'];
const SAFE_HEADERS={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};

// Returns null when no backend is set. Throws on a malformed URL.
export function parseTarget(upstream,{requireHttps=false}={}){
 if(!upstream)return null;
 const target=new URL(upstream);
 if(!['http:','https:'].includes(target.protocol)||target.username||target.password)throw Error('Invalid backend URL');
 if(requireHttps&&target.protocol!=='https:'&&!LOOPBACK.includes(target.hostname))throw Error('Backend URL must use HTTPS');
 return target;
}

// Public hosting fails closed: grading is off unless both the webhook URL and the shared secret are set.
export function publicConfig(env){
 try{
  const target=parseTarget(env?.N8N_WEBHOOK_URL,{requireHttps:true});
  const secret=typeof env?.N8N_AUTH_TOKEN==='string'?env.N8N_AUTH_TOKEN.trim():'';
  return target&&secret?{target,secret}:null;
 }catch{return null;}
}

// Only {content} or {githubUrl} is ever forwarded; every other client field is dropped.
export function parsePayload(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return {error:'Invalid payload'};
 if(typeof input.githubUrl==='string'){
  let u;try{u=new URL(input.githubUrl);}catch{return {error:'Invalid GitHub URL'};}
  if(input.githubUrl.length>2000||u.protocol!=='https:'||!GITHUB_HOSTS.includes(u.hostname)||u.username||u.password)return {error:'Public GitHub URLs only'};
  return {payload:{githubUrl:u.href}};
 }
 if(typeof input.content==='string'&&input.content.trim()){
  if(input.content.length>MAX_CONTENT_CHARS)return {error:'AI review accepts up to 40,000 characters.'};
  return {payload:{content:input.content}};
 }
 return {error:'Provide content or a GitHub URL'};
}

// Reads a web stream as text and throws RangeError once it passes max bytes.
export async function readLimited(stream,max){
 if(!stream)return '';
 const reader=stream.getReader(),decoder=new TextDecoder();let total=0,text='';
 while(true){
  const {done,value}=await reader.read();if(done)break;
  total+=value.byteLength;
  if(total>max){await reader.cancel();throw new RangeError('Too large');}
  text+=decoder.decode(value,{stream:true});
 }
 return text+decoder.decode();
}

// One upstream attempt: no retry, no redirects followed, bounded time and size.
// Throws on any failure; callers must reply with a generic error and never relay the reason.
export async function callBackend({target,secret,payload,fetcher=fetch}){
 const response=await fetcher(target,{method:'POST',headers:{'Content-Type':'application/json',...(secret?{[AUTH_HEADER]:secret}:{})},body:JSON.stringify(payload),redirect:'manual',signal:AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)});
 // 'manual' makes a redirect arrive as a 3xx, which is rejected here like any other non-2xx.
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error('Backend error');}
 const data=JSON.parse(await readLimited(response.body,MAX_RESPONSE_BYTES));
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Backend error');
 // Never relay upstream headers, URLs or errors.
 if(data.source)data.source={type:data.source.type};
 return data;
}

export function jsonResponse(status,value,headers={}){
 return new Response(JSON.stringify(value),{status,headers:{...SAFE_HEADERS,...headers}});
}
