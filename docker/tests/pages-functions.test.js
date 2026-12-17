import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as grade from '../../functions/api/grade.js';
import * as status from '../../functions/api/status.js';
const origin='https://ducking-debug.pages.dev';
const env={N8N_WEBHOOK_URL:'https://n8n.example/webhook/private-path',N8N_AUTH_TOKEN:'test-secret'};
const req=(body,headers={},init={})=>new Request(origin+'/api/grade',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Skill-Linter':'local',...headers},body:typeof body==='string'?body:JSON.stringify(body),...init});
const post=(body,headers,e=env)=>grade.onRequestPost({request:req(body,headers),env:e});
function upstream(t,impl){const calls=[];t.mock.method(globalThis,'fetch',async(url,opts)=>{calls.push({url,opts});return impl(url,opts);});return calls;}
test('status reports availability and never the secrets',async()=>{
 for(const [e,want] of [[env,true],[{},false],[{N8N_WEBHOOK_URL:env.N8N_WEBHOOK_URL},false],[{N8N_AUTH_TOKEN:'x'},false],[{...env,N8N_WEBHOOK_URL:'http://n8n.example/webhook'},false],[{...env,N8N_WEBHOOK_URL:'not a url'},false],[{...env,N8N_AUTH_TOKEN:'  '},false]]){
  const r=status.onRequestGet({env:e});const text=await r.text();
  assert.deepEqual(JSON.parse(text),{gradingEnabled:want});assert.ok(!text.includes('n8n.example')&&!text.includes('test-secret'));assert.equal(r.headers.get('cache-control'),'no-store');
 }
 assert.equal(status.onRequest().status,405);assert.equal(grade.onRequest().status,405);
});
test('grade forwards with the auth header and hides upstream details',async t=>{
 const calls=upstream(t,()=>new Response(JSON.stringify({preflightStatus:'Passed',checks:[],source:{type:'content',rawUrl:'https://private.example/x'},content:'skill'}),{headers:{'set-cookie':'private=1','x-n8n':'internal'}}));
 const r=await post({content:'skill',endpoint:'https://evil.example',githubUrlX:'x'});const text=await r.text();
 assert.equal(r.status,200);assert.deepEqual(JSON.parse(text).source,{type:'content'});
 assert.equal(calls.length,1);assert.equal(String(calls[0].url),env.N8N_WEBHOOK_URL);
 assert.equal(calls[0].opts.headers['X-Skill-Linter-Key'],'test-secret');assert.equal(calls[0].opts.redirect,'manual');assert.deepEqual(JSON.parse(calls[0].opts.body),{content:'skill'});
 assert.equal(r.headers.get('set-cookie'),null);assert.equal(r.headers.get('x-n8n'),null);assert.equal(r.headers.get('x-content-type-options'),'nosniff');
 for(const secret of ['n8n.example','private-path','test-secret','private.example'])assert.ok(!text.includes(secret),secret);
});
test('grade is disabled without both secrets and never calls upstream',async t=>{
 const calls=upstream(t,()=>{throw Error('must not call');});
 for(const e of [{},{N8N_WEBHOOK_URL:env.N8N_WEBHOOK_URL},{N8N_AUTH_TOKEN:'x'},{...env,N8N_WEBHOOK_URL:'http://n8n.example/webhook'}])assert.equal((await post({content:'a'},{},e)).status,503);
 assert.equal(calls.length,0);
});
test('grade rejects cross-site, malformed and oversized requests before calling upstream',async t=>{
 const calls=upstream(t,()=>{throw Error('must not call');});
 assert.equal((await post({content:'a'},{Origin:'https://evil.example'})).status,403);
 assert.equal((await post({content:'a'},{'X-Skill-Linter':''})).status,403);
 assert.equal((await grade.onRequestPost({request:new Request(origin+'/api/grade',{method:'POST',headers:{'Content-Type':'application/json','X-Skill-Linter':'local'},body:'{}'}),env})).status,403);
 assert.equal((await post({content:'a'},{'Content-Type':'text/plain'})).status,415);
 assert.equal((await post('{nope')).status,400);
 assert.equal((await post([1])).status,400);
 assert.equal((await post({})).status,400);
 assert.equal((await post({content:'   '})).status,400);
 assert.equal((await post({content:'a'.repeat(40001)})).status,400);
 assert.equal((await post({content:'a'.repeat(300001)})).status,413);
 for(const githubUrl of ['http://github.com/a/b','https://github.com.evil.example/a/b','https://user:pw@github.com/a/b','https://127.0.0.1/private','https://gitlab.com/a/b'])assert.equal((await post({githubUrl})).status,400,githubUrl);
 assert.equal(calls.length,0);
});
test('upstream failures, redirects and bad bodies become one generic 502 with no retry',async t=>{
 for(const impl of [()=>{throw Error('connect ECONNREFUSED https://n8n.example/webhook/private-path');},()=>new Response('Authorization data is wrong!',{status:403}),()=>new Response(null,{status:302,headers:{Location:'https://evil.example/'}}),()=>new Response('<html>not json'),()=>new Response('"text"'),()=>new Response('a'.repeat(2000001))]){
  const calls=upstream(t,impl);const r=await post({githubUrl:'https://github.com/anthropics/skills/tree/main/skills/pdf'});const text=await r.text();
  assert.equal(r.status,502);assert.equal(calls.length,1);assert.ok(!/private-path|n8n\.example|Authorization|ECONN/.test(text),text);
  t.mock.restoreAll();
 }
});
