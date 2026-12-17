import {config} from './config.js';
import {presets} from './presets.js';
import {preflight,validateResponse,lineDiff} from './core.js';
const $=id=>document.getElementById(id);
let result=null, baseline='', diff=false, controller=null, revision=0;
const node=(tag,text,className)=>{const el=document.createElement(tag);el.textContent=text;if(className)el.className=className;return el;};
const tone=s=>/block|fix|error/i.test(s)?'block':/warn/i.test(s)?'warn':'pass';
function clear(){revision++;controller?.abort();controller=null;result=null;$('remote').hidden=true;$('empty').hidden=false;busy(false);}
function live(){
 clear();const r=preflight($('editor').value,window.jsyaml);
 $('status').textContent=r.status;$('status').className='badge '+tone(r.status);
 $('description-count').textContent='Description '+r.description.length+' / 1,024';
 $('body-count').textContent='Body '+r.body.length+' / 65,536';
 checklist($('checks'),r.checks);
 const lines=$('editor').value.split('\n');$('highlight').replaceChildren();
 lines.forEach((line,i)=>$('highlight').append(node('span',line+'\n',r.end>=0&&i<=r.end?'yaml':'markdown')));
 syncScroll();
}
function checklist(el,checks){el.replaceChildren(...checks.map(c=>node('li',`${c.severity || 'info'} · ${c.message}${c.line?' (line '+c.line+')':''}`,tone(c.severity||'info'))));}
function syncScroll(){$('highlight').scrollTop=$('editor').scrollTop;$('highlight').scrollLeft=$('editor').scrollLeft;}
function busy(value){$('spinner').hidden=!value;$('lint').setAttribute('aria-busy',String(value));$('lint').disabled=value;$('load').disabled=value;$('lint').textContent=value?'Grading…':'Lint with n8n ↗';}
function fixed(){
 $('fixed').replaceChildren();const text=result?.fixedSkillMd||'No suggested fix returned.';
 if(diff&&result?.fixedSkillMd) for(const line of lineDiff(baseline,text)) $('fixed').append(node('span',(line.kind==='added'?'+ ':line.kind==='removed'?'- ':'  ')+line.text+'\n',line.kind));
 else $('fixed').textContent=text;
 $('diff-toggle').setAttribute('aria-pressed',String(diff));$('diff-toggle').textContent=diff?'Show fixed':'Show diff';
}
function render(data){
 result=data;$('remote').hidden=false;$('empty').hidden=true;
 $('remote-status').textContent=data.preflightStatus;$('remote-status').className='badge '+tone(data.preflightStatus);
 checklist($('remote-checks'),data.checks);
 $('grade').textContent=data.overallGrade?'· '+data.overallGrade+(data.averageScore!=null?' · '+data.averageScore+' / 5':''):'';
 $('ai-state').textContent='AI: '+(data.aiStatus||'not supplied')+(data.aiError?' · '+data.aiError:'');
 $('summary').textContent=data.summary||'';
 $('changes').replaceChildren(...(data.changes||[]).map(x=>node('li',x)));
 $('fixed-status').textContent=data.fixedPreflight?'Fixed pre-flight: '+data.fixedPreflight.preflightStatus:'Fixed pre-flight not returned.';
 checklist($('fixed-checks'),data.fixedPreflight?.checks||[]);
 $('metadata').textContent=JSON.stringify({source:data.source,frontmatter:data.frontmatter,stats:data.stats,fixedStats:data.fixedPreflight?.stats,durationMs:data.durationMs},null,2);
 $('scores').replaceChildren();
 const labels={triggerClarity:'Trigger clarity',workflowFit:'Workflow fit',mcpReadiness:'MCP readiness',actionability:'Actionability'};
 if(data.scores) for(const [key,label] of Object.entries(labels)){const el=node('div',label,'score');el.append(node('strong',data.scores[key]+' / 5'));$('scores').append(el);}
 else $('scores').append(node('p','No AI scores returned.'));
 $('findings').replaceChildren(...(data.findings||[]).map(f=>node('p',f.category+' · '+f.severity+' · '+f.issue+' '+f.suggestion,tone(f.severity))));
 $('candidates').replaceChildren(...(data.workflowCandidates||[]).map(x=>node('li',`${x.step}\n${x.reason}\n@workflow ${x.suggestedWorkflowName}\nInputs: ${x.inputs.join(', ')}\nOutputs: ${x.outputs.join(', ')}`)));
 if(!data.workflowCandidates?.length)$('candidates').append(node('li','No workflow candidates returned.'));
 $('copy').disabled=!data.fixedSkillMd;$('copy-diff').disabled=!data.fixedSkillMd;$('diff-toggle').disabled=!data.fixedSkillMd;diff=false;fixed();
}
async function grade(fromUrl){
 clear();const token=revision;
 try{
 const endpoint=new URL($('webhook').value);
 if(endpoint.protocol!=='https:'&&!(endpoint.protocol==='http:'&&['localhost','127.0.0.1'].includes(endpoint.hostname)))throw Error('Use an HTTPS webhook URL.');
 if(endpoint.username||endpoint.password)throw Error('Do not put credentials in the webhook URL.');
 let payload={content:$('editor').value};
 if(fromUrl){const url=new URL($('github').value);if(url.protocol!=='https:'||!['github.com','raw.githubusercontent.com'].includes(url.hostname)||url.username||url.password)throw Error('Use a public HTTPS github.com or raw.githubusercontent.com URL.');payload={githubUrl:url.href};}
 if(!fromUrl&&!payload.content.trim())throw Error('Paste a skill first.');
 if(!fromUrl&&payload.content.length>150000)throw Error('Input exceeds the 150,000-character request cap.');
 baseline=$('editor').value;controller=new AbortController();const active=controller;
 busy(true);$('notice').textContent='Sending to n8n for grading…';
 const timer=setTimeout(()=>active.abort(),config.timeoutMs);
 try{
 const response=await fetch(endpoint.href,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:active.signal,credentials:'omit',redirect:'error'});
 if(!response.ok)throw Error('n8n returned HTTP '+response.status+'. Check the workflow and endpoint.');
 const data=validateResponse(await response.json());if(token!==revision)return;
 if(typeof data.content==='string')baseline=data.content;
 if(fromUrl){if(typeof data.content!=='string')throw Error('URL grading needs the backend to return content to load the source and compare the fix.');
 if(data.content.length>150000)throw Error('Fetched skill exceeds the editor limit.');
 $('editor').value=data.content;live();baseline=data.content;}
 render(data);$('notice').textContent='Backend result received. Review the suggestions before use.';
 }finally{clearTimeout(timer);}
 }catch(e){if(token===revision)$('notice').textContent=e.name==='AbortError'?'Request timed out. No retry was sent.':e instanceof TypeError?'Could not reach n8n. Check the URL, CORS and network connection.':e.message;}
 finally{if(token===revision)busy(false);}
}
$('webhook').value=config.webhookUrl;
$('webhook').addEventListener('input',()=>{clear();$('connection').textContent=$('webhook').value?'Endpoint entered':'Not configured';});
$('connection').textContent=config.webhookUrl?'Endpoint configured':'Not configured';
for(const preset of presets){const b=node('button',preset.name);b.addEventListener('click',()=>{$('editor').value=preset.content;live();$('notice').textContent='Example loaded locally. Click Lint with n8n for AI grading.';});$('presets').append(b);}
$('github').addEventListener('input',()=>{clear();$('notice').textContent='URL changed. Click Load & grade URL to submit.';});
$('editor').addEventListener('input',live);$('editor').addEventListener('scroll',syncScroll);
$('lint').addEventListener('click',()=>grade(false));$('load').addEventListener('click',()=>grade(true));
$('diff-toggle').addEventListener('click',()=>{diff=!diff;fixed();});
$('copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(result.fixedSkillMd);$('notice').textContent='Fixed SKILL.md copied.';}catch{$('notice').textContent='Clipboard unavailable. Select and copy the fixed text manually.';}});
$('copy-diff').addEventListener('click',async()=>{if(!result?.fixedSkillMd)return;const text=lineDiff(baseline,result.fixedSkillMd).map(l=>(l.kind==='added'?'+ ':l.kind==='removed'?'- ':'  ')+l.text).join('\n');try{await navigator.clipboard.writeText(text);$('notice').textContent='Review diff copied (not a git patch).';}catch{$('notice').textContent='Clipboard unavailable. Use Show diff and copy manually.';}});
$('editor').value=presets[0].content;live();
