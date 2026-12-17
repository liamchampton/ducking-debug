const fs=require('fs');const C=require('./src/node-code.js');const pf=fs.readFileSync('src/preflight.js','utf8');
function run(code, input, nodes={}){ const f=new Function('$input','$',code); return f({first:()=>({json:input})}, (n)=>({first:()=>({json:nodes[n]})}))[0].json; }
for (const u of ['https://github.com/anthropics/skills/tree/main/skills/pdf','https://github.com/a/b/blob/main/x/SKILL.md','github.com/a/b','https://raw.githubusercontent.com/a/b/main/x','https://gitlab.com/a/b']) console.log(u,'->',JSON.stringify(run(C.normalizeInput,{body:{githubUrl:u}})));
console.log(run(C.normalizeInput,{body:JSON.stringify({content:'hi'})}));
console.log(run(C.normalizeInput,{body:{}}));
const n=run(C.normalizeInput,{body:{content:fs.readFileSync('samples/broken.md','utf8')}});
const p=run(pf+C.preflightTail,n); console.log(p.preflightStatus,p.gradeWithAi,p.agentPrompt.slice(0,400));
const fe=run(C.applyFetched,{statusCode:404,body:'404: Not Found'},{'Normalize Input':{rawUrl:'https://raw/x',source:'githubUrl'}}); const p2=run(pf+C.preflightTail,fe); console.log(p2.preflightStatus,p2.checks, p2.gradeWithAi);
const b=run(pf+C.buildResponseTail,{output:{scores:{triggerClarity:5,workflowFit:4,mcpReadiness:5,actionability:4},overallGrade:'A',summary:'s',findings:[],workflowCandidates:[],fixedSkillMd:'```markdown\n---\nname: my-cool-skill\ndescription: "Use when x."\n---\n\nDo.\n```',changes:[]}},{'Deterministic Pre-Flight':p});
console.log(JSON.stringify(b.fixedSkillMd), b.fixedPreflight.preflightStatus, b.overallGrade, b.averageScore);
const b2=run(pf+C.buildResponseTail,p2,{'Deterministic Pre-Flight':p2}); console.log(b2.aiStatus,b2.aiError);
