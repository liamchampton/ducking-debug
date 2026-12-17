import test from 'node:test';
import assert from 'node:assert/strict';
import yaml from 'js-yaml';
import {preflight,validateResponse} from '../public/core.js';
const skill=name=>'---\nname: '+name+'\ndescription: Use for notes.\n---\nRead notes.';
test('name length 64 passes and 65 warns',()=>{assert.equal(preflight(skill('a'.repeat(64)),yaml).status,'Passed');assert.equal(preflight(skill('a'.repeat(65)),yaml).status,'Warning');});
test('Unicode tag characters warn',()=>assert.equal(preflight(skill('notes')+'\u{E0061}',yaml).status,'Warning'));
test('structured workflow candidates and fixed preflight validate',()=>{const data={preflightStatus:'Warning',checks:[],aiStatus:'ok',changes:[],workflowCandidates:[{step:'Fetch',reason:'Retries',suggestedWorkflowName:'fetch',inputs:['id'],outputs:['record']}],fixedPreflight:{preflightStatus:'Blocked',checks:[{message:'Missing name'}]}};assert.equal(validateResponse(data),data);assert.throws(()=>validateResponse({...data,workflowCandidates:['old contract']}));assert.throws(()=>validateResponse({...data,fixedPreflight:{}}));});
