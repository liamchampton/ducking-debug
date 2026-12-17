import {config} from './config.js';
import {presets,samples,starter} from './presets.js';
import {preflight,validateResponse,lineDiff} from './core.js';
const $=id=>document.getElementById(id);
let result=null, baseline='', diff=false, controller=null, revision=0, gradingEnabled=false;
const node=(tag,text,className)=>{const el=document.createElement(tag);el.textContent=text;if(className)el.className=className;return el;};
const tone=s=>/block|fix|error/i.test(s)?'block':/warn/i.test(s)?'warn':'pass';
const labels={triggerClarity:'Trigger clarity',workflowFit:'Workflow fit',mcpReadiness:'MCP readiness',actionability:'Actionability'};
const banner=node('h3','');banner.id='verdict';banner.setAttribute('aria-live','polite');document.querySelector('.advice').before(banner);
let localStatus,localTip;
function verdict(data){
 const ok=data?.aiStatus==='ok', grade=ok?data.overallGrade:null;
 const lowest=ok?Object.entries(data.scores||{}).sort((a,b)=>a[1]-b[1])[0]:null;
 const file=[localStatus,data?.preflightStatus];
 const [v,title]=file.includes('Blocked')?['bad','File blocked']:grade==='D'?['bad','Needs major fixes']:lowest?.[1]<=2?['bad','Fix '+labels[lowest[0]].toLowerCase()]:file.includes('Warning')?['mid','Check file warnings']:grade==='C'?['mid','Needs improvement']:ok&&data.findings?.some(f=>['warn','fix'].includes(f.severity))?['mid','Review suggested improvements']:['A','B'].includes(grade)?['good','Good quality']:['neutral',data?'Quality not rated':'Quality not reviewed'];
 const icon={bad:'!',mid:'△',good:'✓',neutral:'○'}[v];banner.textContent=icon+'  '+title;banner.dataset.level=v;
 const mobile=$('mobile-status');mobile.dataset.level=v;mobile.textContent=banner.textContent+(grade?' · Grade '+grade:'');
 if(file.includes('Blocked')||(file.includes('Warning')&&title==='Check file warnings')){$('tip').textContent=(localStatus===(file.includes('Blocked')?'Blocked':'Warning')?localTip:null)||data?.checks?.find(c=>tone(c.severity)===(file.includes('Blocked')?'block':'warn'))?.message||'Review the backend file checks below.';}
 else if(lowest?.[1]<=2){const f=data.findings?.find(f=>f.category===lowest[0]&&f.suggestion);$('tip').textContent=labels[lowest[0]]+' · '+lowest[1]+'/5\n'+(f?.suggestion||'Revise this part of the instructions and run the review again.');}
}
function clear(){revision++;controller?.abort();controller=null;result=null;$('quality').textContent='AI quality: not reviewed.';$('rewrite').hidden=true;$('remote').hidden=true;$('empty').hidden=false;busy(false);}
// Keep the panel heading and reset button available even after repeated clears.
const noteViews=document.querySelectorAll('.results > :not(.panelhead):not(#notes-hint), #status, #mobile-status');
// New skill: keep Duck's notes quiet while typing; notes appear only after the user asks for a review.
let reviewed=false;
const HINT_START='Edit the starter or paste your full SKILL.md, then click Run AI review.',HINT_EDITED='You changed the skill. Click Run AI review again to update Duck’s notes.';
function hint(text){$('notes-hint').textContent=text||'';$('notes-hint').hidden=!text;}
function showNotes(show){for(const view of noteViews)view.style.display=show?'':'none';}
// Remove the old built-in preset flags; never write run state.
for(const {name} of presets){try{sessionStorage.removeItem('duck-debug:cleared:'+name);}catch{}}
let custom=false,revealing=false;
function revealLocal(){revealing=true;try{live();}finally{revealing=false;}hint('');}
const sampleViews=document.querySelectorAll('.sample-label');
function sampleMode(on){for(const el of sampleViews)el.hidden=!on;$('lint').hidden=on;$('try-own').hidden=!on;}
function wipe(){
 clear();baseline='';diff=false;localStatus=localTip=null;
 for(const id of ['status','mobile-status','verdict','tip','quality','issues','passed','checks','grade','scores','findings','summary','ai-state','changes','candidates','fixed','fixed-status','fixed-checks','metadata','remote-status','remote-checks'])$(id).replaceChildren();
 sampleMode(false);if(!custom)$('lint').hidden=true;
 $('diff-toggle').setAttribute('aria-pressed','false');
 for(const id of ['copy','copy-diff','diff-toggle'])$(id).disabled=true;
 showNotes(false);
}
function clearResults(){
 setMode(true);$('editor').value=starter;$('github').value='';live();wipe();
 $('notice').textContent='Cleared. The starter template is back.';
}
function live(){
 wipe();showNotes(true);const r=preflight($('editor').value,window.jsyaml);
 $('status').textContent='File checks: '+r.status;$('status').className='badge '+tone(r.status);
 $('description-count').textContent='Description '+r.description.length+' / 1,024';
 $('body-count').textContent='Body '+r.body.length+' / 65,536';
 const source=$('editor').value, lines=source.split('\n');
 const issues=r.checks.filter(c=>c.severity!=='pass').sort((a,b)=>Number(b.severity==='block')-Number(a.severity==='block')||Number(b.id==='name-format')-Number(a.id==='name-format'));
 const passed=r.checks.filter(c=>c.severity==='pass');
 const first=issues[0];
 let line=first?.line;
 let advice=first?.message||'File structure looks good. Run AI review to check the instructions.';
 if(first?.id==='name-format'){
   const i=lines.slice(1,r.end).findIndex(s=>/^name\s*:/.test(s));line=i<0?undefined:i+2;
   const slug=String(window.jsyaml.load(lines.slice(1,r.end).join('\n'),{schema:window.jsyaml.JSON_SCHEMA}).name).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
   advice='Rename the skill.'+(slug?'\nTry '+slug+'.':' Use lowercase letters, numbers and hyphens.');
 }
 const describe=c=>c.id==='description'?'Add a description saying when to use this skill.':c.message;
 $('tip').textContent=(line?'Line '+line+': ':'')+(first?.id==='description'?describe(first):advice);
 $('issues').replaceChildren(...issues.slice(1).map(c=>node('li',describe(c),tone(c.severity))));
 $('passed').textContent='Show '+passed.length+' passed checks';checklist($('checks'),passed);
 $('mobile-status').textContent='File checks: '+r.status+' / '+issues.length+' issue'+(issues.length===1?'':'s');$('mobile-status').className='';localStatus=r.status;localTip=$('tip').textContent;verdict(null);
 const active=custom?-1:presets.findIndex(p=>p.content===source);$('mobile-presets').value=String(active);[...$('presets').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)));$('notice').textContent='';
 $('highlight').replaceChildren();
 $('gutter').textContent=lines.map((_,i)=>String(i+1)).join('\n');
 lines.forEach((line,i)=>$('highlight').append(node('span',line+'\n',(r.end>=0&&i<=r.end?'yaml':'markdown')+(i+1===line?' flag':''))));
 syncScroll();
 if(!source.trim())wipe();
 if(custom&&!revealing){showNotes(false);hint(reviewed&&source.trim()?HINT_EDITED:HINT_START);}else hint('');
}
function checklist(el,checks){el.replaceChildren(...checks.map(c=>node('li',`${c.severity || 'info'} · ${c.message}${c.line?' (line '+c.line+')':''}`,tone(c.severity||'info'))));}
function syncScroll(){$('gutter').scrollTop=$('editor').scrollTop;$('highlight').scrollTop=$('editor').scrollTop;$('highlight').scrollLeft=$('editor').scrollLeft;}
function busy(value){$('spinner').hidden=!value;$('lint').setAttribute('aria-busy',String(value));$('lint').disabled=value||!$('editor').value.trim();$('load').disabled=value||!gradingEnabled;$('lint').textContent=value?'Grading…':gradingEnabled?'Run AI review':'Check file';}
function fixed(){
 $('fixed').replaceChildren();const text=result?.fixedSkillMd||'No suggested fix returned.';
 if(diff&&result?.fixedSkillMd) for(const line of lineDiff(baseline,text)) $('fixed').append(node('span',(line.kind==='added'?'+ ':line.kind==='removed'?'- ':'  ')+line.text+'\n',line.kind));
 else $('fixed').textContent=text;
 $('diff-toggle').setAttribute('aria-pressed',String(diff));$('diff-toggle').textContent=diff?'Show fixed':'Show diff';
}
function render(data){
 const ordered=[...(data.findings||[])].sort((a,b)=>({fix:0,warn:1,info:2}[a.severity]??3)-({fix:0,warn:1,info:2}[b.severity]??3));
 const quality=data.aiStatus==='ok'?'AI quality: '+(data.overallGrade||'grade not returned')+(data.averageScore!=null?' · '+data.averageScore+'/5':''):'AI review: '+(data.aiStatus||'unavailable');
 $('quality').textContent=quality+(!data.fixedSkillMd?' · No suggested SKILL.md returned.':'');$('mobile-status').textContent+=' · '+quality;
 if(data.aiStatus==='ok'&&ordered.length){$('tip').textContent=ordered[0].suggestion||ordered[0].issue;}else if($('status').textContent.endsWith('Passed')){$('tip').textContent=data.aiStatus==='ok'?(data.summary||'No specific findings returned.'):(data.aiError||'No quality verdict was returned.');}
 verdict(data);$('rewrite').hidden=!data.fixedSkillMd;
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
 if(data.aiStatus==='ok'&&data.scores) for(const [key,label] of Object.entries(labels)){const el=node('div',label,'score');const n=data.scores[key];el.dataset.level=n<=2?'bad':n===3?'mid':'good';el.append(node('strong',n+' / 5'),node('small',n<=2?'Needs work':n===3?'Fair':'Good'));$('scores').append(el);}
 else $('scores').append(node('p','No AI scores returned.'));
 $('findings').replaceChildren(...ordered.map(f=>node('p',f.category+' · '+f.severity+' · '+f.issue+' '+f.suggestion,tone(f.severity))));
 $('candidates').replaceChildren(...(data.workflowCandidates||[]).map(x=>node('li',`${x.step}\n${x.reason}\n@workflow ${x.suggestedWorkflowName}\nInputs: ${x.inputs.join(', ')}\nOutputs: ${x.outputs.join(', ')}`)));
 if(!data.workflowCandidates?.length)$('candidates').append(node('li','No workflow candidates returned.'));
 $('copy').disabled=!data.fixedSkillMd;$('copy-diff').disabled=!data.fixedSkillMd;$('diff-toggle').disabled=!data.fixedSkillMd;diff=false;fixed();
}
async function grade(fromUrl){
 if(!fromUrl&&!custom)return;
 if(!fromUrl&&!$('editor').value.trim()){$('notice').textContent='Paste a skill first.';return;}
 if(!fromUrl&&!gradingEnabled){revealLocal();$('notice').textContent='File checks only. AI grading is off in local-only mode.';return;}
 wipe();const token=revision;if(custom)hint('Duck is reading your skill…');
 try{
 if(!gradingEnabled)throw Error('AI grading is not configured. Local checks work without it.');
 const endpoint=new URL(config.webhookUrl,location.origin);
 if(endpoint.protocol!=='https:'&&!(endpoint.protocol==='http:'&&['localhost','127.0.0.1'].includes(endpoint.hostname)))throw Error('Use an HTTPS webhook URL.');
 if(endpoint.username||endpoint.password)throw Error('Do not put credentials in the webhook URL.');
 let payload={content:$('editor').value};
 if(fromUrl){const url=new URL($('github').value);if(url.protocol!=='https:'||!['github.com','raw.githubusercontent.com'].includes(url.hostname)||url.username||url.password)throw Error('Use a public HTTPS github.com or raw.githubusercontent.com URL.');payload={githubUrl:url.href};}
 if(!fromUrl&&!payload.content.trim())throw Error('Paste a skill first.');
 if(!fromUrl&&payload.content.length>40000)throw Error('AI review accepts up to 40,000 characters. Local file checks still apply.');
 baseline=$('editor').value;controller=new AbortController();const active=controller;
 busy(true);$('quality').textContent='AI review in progress…';$('notice').textContent='Sending to n8n for grading…';
 const timer=setTimeout(()=>active.abort(),config.timeoutMs);
 try{
 const response=await fetch(endpoint.href,{method:'POST',headers:{'Content-Type':'application/json','X-Skill-Linter':'local'},body:JSON.stringify(payload),signal:active.signal,cache:'no-store',credentials:'omit',redirect:'error'});
 if(!response.ok)throw Error((await response.json().catch(()=>({}))).error||'Grading request failed.');
 const data=validateResponse(await response.json());if(token!==revision)return;
 if(typeof data.content==='string')baseline=data.content;
 if(fromUrl){if(typeof data.content!=='string')throw Error('URL grading needs the backend to return content to load the source and compare the fix.');
 if(data.content.length>150000)throw Error('Fetched skill exceeds the editor limit.');
 setMode(false);$('editor').value=data.content;}
 const original=baseline;revealLocal();baseline=original;showNotes(true);render(data);if(custom)reviewed=true;$('notice').textContent='Backend result received. Review the suggestions before use.';
 }finally{clearTimeout(timer);}
 }catch(e){if(token!==revision)return;const msg=e.name==='AbortError'?'Request timed out. No retry was sent.':e instanceof TypeError?'Could not reach the grading service. Check your network connection.':e.message;if(custom&&!fromUrl)revealLocal();$('quality').textContent='AI review failed. No quality verdict.';$('notice').textContent=msg;busy(false);}
 finally{if(token===revision)busy(false);}
}
fetch('/api/status').then(r=>r.json()).then(s=>{gradingEnabled=s.gradingEnabled===true;$('connection').textContent=gradingEnabled?'Optional backend configured. Grading sends content to that backend and its model.':'Local-only mode. AI grading and GitHub imports are off.';busy(false);}).catch(()=>{$('connection').textContent='Local checks ready; backend status unavailable.';});
function setMode(on){
 custom=on;baseline='';diff=false;reviewed=false;
 $('new-skill').setAttribute('aria-pressed',String(on));
 $('editor').placeholder=on?'Paste your SKILL.md here…':'';$('editor').readOnly=!on;$('lint').hidden=!on;
 $('editor-help').textContent=on?'Starter template: edit it or paste over it. Not saved. Switching examples or refreshing resets it.':'Example skills are read-only. Use + New skill to grade your own.';
 $('mobile-presets').options[0].text=on?'Your skill':'Select example';
}
function showSample(i){
 const preset=presets[i],data=samples[preset.name];if(!data)return;
 render(data);baseline=preset.content;fixed();sampleMode(true);
 $('mobile-status').textContent='Example · '+$('mobile-status').textContent;
 $('notice').textContent='Example loaded. Showing a saved sample result, not a live review.';
}
function openExample(i){setMode(false);$('editor').value=presets[i].content;$('github').value='';document.querySelector('.import').open=false;live();showSample(i);}
function openNewSkill(){
 setMode(true);$('editor').value=starter;$('github').value='';document.querySelector('.import').open=false;live();
}
// Put the cursor on the name value so it can be typed over straight away.
function selectName(){const ed=$('editor'),at=ed.value.indexOf('my-skill-name');ed.focus();if(at>=0){ed.setSelectionRange(at,at+'my-skill-name'.length);ed.scrollTop=0;ed.scrollLeft=0;syncScroll();}}
$('new-skill').addEventListener('click',()=>{
 openNewSkill();
 selectName();
});
$('mobile-presets').append(new Option('Select example','-1'));$('mobile-presets').options[0].disabled=true;
$('mobile-presets').addEventListener('change',()=>openExample(Number($('mobile-presets').value)));
for(const [i,preset] of presets.entries()){ $('mobile-presets').append(new Option(preset.name,String(i)));const b=node('button',preset.name);b.addEventListener('click',()=>openExample(i));$('presets').append(b);}
$('github').addEventListener('input',()=>{live();$('notice').textContent='URL changed. Click Load & grade URL to submit.';});
$('editor').addEventListener('input',()=>{live();});$('editor').addEventListener('scroll',syncScroll);
$('lint').addEventListener('click',()=>grade(false));$('try-own').addEventListener('click',()=>{openNewSkill();$('notice').textContent='Edit the starter or paste your SKILL.md, then click Run AI review.';selectName();});$('load').addEventListener('click',()=>grade(true));
$('diff-toggle').addEventListener('click',()=>{diff=!diff;fixed();});
$('copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(result.fixedSkillMd);$('notice').textContent='Fixed SKILL.md copied.';}catch{$('notice').textContent='Clipboard unavailable. Select and copy the fixed text manually.';}});
$('copy-diff').addEventListener('click',async()=>{if(!result?.fixedSkillMd)return;const text=lineDiff(baseline,result.fixedSkillMd).map(l=>(l.kind==='added'?'+ ':l.kind==='removed'?'- ':'  ')+l.text).join('\n');try{await navigator.clipboard.writeText(text);$('notice').textContent='Review diff copied (not a git patch).';}catch{$('notice').textContent='Clipboard unavailable. Use Show diff and copy manually.';}});
$('clear-results').addEventListener('click',()=>{clearResults();selectName();});
for(const id of ['github','editor'])$(id).autocomplete='off';
addEventListener('pagehide',clearResults);
addEventListener('pageshow',e=>{if(e.persisted)clearResults();});
openNewSkill();
if(matchMedia('(pointer:fine)').matches)selectName();
