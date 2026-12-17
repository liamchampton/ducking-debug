export function preflight(content, yaml) {
 const checks=[]; const add=(id,severity,message,line)=>checks.push({id,severity,message,...(line?{line}:{})});
 const normal=content.replace(/\r\n/g,'\n'); const lines=normal.split('\n');
 let end=-1, metadata={}, body=normal;
 if(lines[0]==='---') end=lines.findIndex((s,i)=>i>0&&s==='---');
 if(end<1) add('frontmatter','block','Start with --- and close YAML with another --- on its own line.',1);
 else {
 body=lines.slice(end+1).join('\n');
 try {metadata=yaml.load(lines.slice(1,end).join('\n'),{schema:yaml.JSON_SCHEMA});
 if(!metadata||typeof metadata!=='object'||Array.isArray(metadata)) throw Error('Expected a YAML mapping');
 add('frontmatter','pass','Valid YAML frontmatter.');
 } catch(e){metadata={};add('frontmatter','block','Invalid YAML: '+e.message, e.mark?e.mark.line+2:1);}
 }
 for(const key of ['name','description']) if(typeof metadata[key]!=='string'||!metadata[key].trim()) add(key,'block',key+' must be a non-empty string.');
 if(typeof metadata.name==='string'&&metadata.name.trim()) add('name-format',/^[a-z0-9-]+$/.test(metadata.name)?'pass':'block','Name uses lowercase letters, numbers and hyphens only.');
 if(typeof metadata.name==='string'&&metadata.name.length>64) add('name-length','warn','Name exceeds 64 characters.');
 const description=typeof metadata.description==='string'?metadata.description:'';
 add('description-length',description.length<=1024?'pass':'block',`Description: ${description.length} / 1,024 characters.`);
 add('body-length',body.length<=65536?'pass':'block',`Body: ${body.length} / 65,536 characters.`);
 add('body',body.trim()?'pass':'block',body.trim()?'Instructions are present.':'Add instructions below the frontmatter.');
 const hidden=/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u{E0000}-\u{E007F}]/u;
 const hiddenLine=lines.findIndex(s=>hidden.test(s));
 add('unicode',hiddenLine<0?'pass':'warn',hiddenLine<0?'No hidden Unicode detected.':'Hidden or directional Unicode detected.',hiddenLine+1);
 add('links',/https?:\/\//i.test(content)?'warn':'pass',/https?:\/\//i.test(content)?'External URLs require review.':'No external URLs detected.');
 const scripts=/(?:scripts\/[^\s]+|\b[\w.-]+\.(?:py|sh|js|ts|ps1)\b)/i.test(body);
 add('scripts',scripts?'warn':'pass',scripts?'Local script reference: n8n does not execute skill scripts.':'No local script references detected.');
 return {checks,description,body,end,status:checks.some(c=>c.severity==='block')?'Blocked':checks.some(c=>c.severity==='warn')?'Warning':'Passed'};
}
export function validateResponse(data){
 if(!data||!['Passed','Warning','Blocked'].includes(data.preflightStatus)||!Array.isArray(data.checks)) throw Error('Unexpected backend response: missing preflightStatus or checks.');
 if(!data.checks.every(c=>c&&typeof c.message==='string')) throw Error('Invalid backend checks.');
 if(data.scores!=null) for(const k of ['triggerClarity','workflowFit','mcpReadiness','actionability']) if(!Number.isInteger(data.scores[k])||data.scores[k]<1||data.scores[k]>5) throw Error('Invalid scorecard from backend.');
 if(data.fixedSkillMd!=null&&typeof data.fixedSkillMd!=='string') throw Error('Invalid fixed SKILL.md from backend.');
 if(data.fixedSkillMd?.length>150000) throw Error('Backend fix is too large.');
 if(data.findings!=null&&(!Array.isArray(data.findings)||!data.findings.every(f=>f&&typeof f.issue==='string'&&typeof f.suggestion==='string'))) throw Error('Invalid findings from backend.');
 if(data.workflowCandidates!=null&&(!Array.isArray(data.workflowCandidates)||!data.workflowCandidates.every(x=>x&&['step','reason','suggestedWorkflowName'].every(k=>typeof x[k]==='string')&&['inputs','outputs'].every(k=>Array.isArray(x[k])&&x[k].every(v=>typeof v==='string'))))) throw Error('Invalid workflow candidates from backend.');
 if(data.aiStatus!=null&&!['ok','skipped','error'].includes(data.aiStatus)) throw Error('Invalid AI status.');
 if(data.changes!=null&&(!Array.isArray(data.changes)||!data.changes.every(x=>typeof x==='string'))) throw Error('Invalid changes.');
 if(data.fixedPreflight!=null&&(!['Passed','Warning','Blocked'].includes(data.fixedPreflight.preflightStatus)||!Array.isArray(data.fixedPreflight.checks)||!data.fixedPreflight.checks.every(c=>c&&typeof c.message==='string'))) throw Error('Invalid fixed pre-flight.');
 return data;
}
// Bounded replacement diff: keep shared prefix/suffix; show changed middle as a hunk.
export function lineDiff(before,after){
 const a=before.split('\n'),b=after.split('\n');let start=0,end=0;
 while(start<a.length&&start<b.length&&a[start]===b[start])start++;
 while(end<a.length-start&&end<b.length-start&&a[a.length-1-end]===b[b.length-1-end])end++;
 return [...a.slice(0,start).map(text=>({kind:'same',text})),...a.slice(start,a.length-end).map(text=>({kind:'removed',text})),...b.slice(start,b.length-end).map(text=>({kind:'added',text})),...a.slice(a.length-end).map(text=>({kind:'same',text}))];
}
