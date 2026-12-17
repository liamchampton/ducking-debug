const fs=require('fs');
eval(fs.readFileSync('src/preflight.js','utf8')+';global.runPreflight=runPreflight');
for (const f of fs.readdirSync('samples')) { const r=runPreflight(fs.readFileSync('samples/'+f,'utf8')); console.log('==',f,r.preflightStatus); r.checks.filter(c=>c.severity!=='passed').forEach(c=>console.log('  ',c.severity,c.id,c.line,c.message)); }
const extra={empty:'', noclose:'---\nname: x\n', colon:'---\nname: a\ndescription: Use when: you need x\n---\nbody', long:'---\nname: a\ndescription: '+'x'.repeat(1100)+'\n---\nbody', folded:'---\nname: a-b\ndescription: >\n  Use when the user\n  wants things.\nmetadata:\n  version: 1\n---\n\nRun node build.js then done.'};
for (const [k,v] of Object.entries(extra)) { const r=runPreflight(v); console.log('==',k,r.preflightStatus, JSON.stringify(r.frontmatter.description).slice(0,60)); r.checks.filter(c=>c.severity!=='passed').forEach(c=>console.log('  ',c.severity,c.id,c.line,c.message.slice(0,140))); }
