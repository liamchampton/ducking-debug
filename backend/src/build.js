const fs = require('fs');
const path = require('path');
const C = require('./node-code.js');
const preflightFn = fs.readFileSync(path.join(__dirname, 'preflight.js'), 'utf8');

const S = (v) => JSON.stringify(v);

const schema = {
  type: 'object',
  required: ['scores', 'overallGrade', 'summary', 'findings', 'workflowCandidates', 'fixedSkillMd', 'changes'],
  properties: {
    scores: {
      type: 'object',
      required: ['triggerClarity', 'workflowFit', 'mcpReadiness', 'actionability'],
      properties: {
        triggerClarity: { type: 'integer', minimum: 1, maximum: 5 },
        workflowFit: { type: 'integer', minimum: 1, maximum: 5 },
        mcpReadiness: { type: 'integer', minimum: 1, maximum: 5 },
        actionability: { type: 'integer', minimum: 1, maximum: 5 }
      }
    },
    overallGrade: { type: 'string', enum: ['A', 'B', 'C', 'D'] },
    summary: { type: 'string' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['category', 'severity', 'issue', 'suggestion'],
        properties: {
          category: { type: 'string', enum: ['triggerClarity', 'workflowFit', 'mcpReadiness', 'actionability'] },
          severity: { type: 'string', enum: ['info', 'warn', 'fix'] },
          issue: { type: 'string' },
          suggestion: { type: 'string' }
        }
      }
    },
    workflowCandidates: {
      type: 'array',
      items: {
        type: 'object',
        required: ['step', 'reason', 'suggestedWorkflowName'],
        properties: {
          step: { type: 'string' },
          reason: { type: 'string' },
          suggestedWorkflowName: { type: 'string' },
          inputs: { type: 'array', items: { type: 'string' } },
          outputs: { type: 'array', items: { type: 'string' } }
        }
      }
    },
    fixedSkillMd: { type: 'string' },
    changes: { type: 'array', items: { type: 'string' } }
  }
};

const sampleChecks = [{ id: 'frontmatter-present', severity: 'passed', message: 'YAML frontmatter is present and parses.', line: 1 }];

const code = `import { workflow, node, trigger, sticky, ifElse, languageModel, outputParser, expr } from '@n8n/workflow-sdk';

const lintWebhook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2.3,
  config: {
    name: 'Lint Skill Webhook',
    parameters: {
      httpMethod: 'POST',
      path: 'lint-skill',
      authentication: 'headerAuth',
      responseMode: 'responseNode',
      options: {}
    },
    position: [0, 300]
  },
  output: [{ body: { content: '---\\nname: demo\\ndescription: Use when testing.\\n---\\n\\nDo it.' }, headers: {}, query: {}, params: {} }]
});

const normalizeInput = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Normalize Input',
    parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${S(C.normalizeInput.trim())} },
    position: [220, 300]
  },
  output: [{ content: '', githubUrl: 'https://github.com/acme/skills/tree/main/demo', rawUrl: 'https://raw.githubusercontent.com/acme/skills/main/demo/SKILL.md', inputError: '', source: 'githubUrl', startedAt: 1765900000000 }]
});

const hasGithubUrl = ifElse({
  version: 2.2,
  config: {
    name: 'Has GitHub URL?',
    parameters: {
      conditions: {
        combinator: 'and',
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
        conditions: [{ leftValue: expr('{{ $json.rawUrl }}'), rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }]
      }
    },
    position: [440, 300]
  }
});

const fetchSkill = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.3,
  config: {
    name: 'Fetch SKILL.md',
    parameters: {
      method: 'GET',
      url: expr('{{ $json.rawUrl }}'),
      options: {
        response: { response: { fullResponse: true, neverError: true, responseFormat: 'text' } },
        redirect: { redirect: { followRedirects: true, maxRedirects: 3 } },
        timeout: 15000
      }
    },
    onError: 'continueRegularOutput',
    position: [660, 180]
  },
  output: [{ body: '---\\nname: demo\\ndescription: Use when testing.\\n---\\n\\nDo it.', headers: {}, statusCode: 200, statusMessage: 'OK' }]
});

const applyFetched = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Apply Fetched Content',
    parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${S(C.applyFetched.trim())} },
    position: [880, 180]
  },
  output: [{ content: '---\\nname: demo\\ndescription: Use when testing.\\n---\\n\\nDo it.', githubUrl: 'https://github.com/acme/skills/tree/main/demo', rawUrl: 'https://raw.githubusercontent.com/acme/skills/main/demo/SKILL.md', inputError: '', source: 'githubUrl', fetchStatus: 200, startedAt: 1765900000000 }]
});

const preflight = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Deterministic Pre-Flight',
    parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${S(preflightFn.trim() + '\n\n' + C.preflightTail.trim())} },
    position: [1100, 300]
  },
  output: [{ source: 'content', githubUrl: null, rawUrl: null, fetchStatus: null, content: '---\\nname: demo\\n---', startedAt: 1765900000000, preflightStatus: 'Passed', checks: ${S(sampleChecks)}, frontmatter: { valid: true, name: 'demo', description: 'Use when testing.', fields: {} }, stats: { totalChars: 10 }, gradeWithAi: true, aiSkipReason: '', agentPrompt: 'Grade and fix the SKILL.md below.' }]
});

const readyForAi = ifElse({
  version: 2.2,
  config: {
    name: 'Ready for AI Grading?',
    parameters: {
      conditions: {
        combinator: 'and',
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
        conditions: [{ leftValue: expr('{{ $json.gradeWithAi }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }]
      }
    },
    position: [1320, 300]
  }
});

const claudeModel = languageModel({
  type: '@n8n/n8n-nodes-langchain.lmChatAnthropic',
  version: 1.6,
  config: {
    name: 'Claude Sonnet 5.5',
    parameters: {
      model: { __rl: true, mode: 'list', value: 'claude-sonnet-5-5', cachedResultName: 'Claude Sonnet 5.5' },
      options: { maxTokensToSample: 16000, temperature: 0.2 }
    },

    position: [1460, 560]
  }
});

const gradeParser = outputParser({
  type: '@n8n/n8n-nodes-langchain.outputParserStructured',
  version: 1.3,
  config: {
    name: 'Rubric JSON Parser',
    parameters: { schemaType: 'manual', inputSchema: ${S(JSON.stringify(schema, null, 2))} },
    position: [1680, 560]
  }
});

const graderAgent = node({
  type: '@n8n/n8n-nodes-langchain.agent',
  version: 3.1,
  config: {
    name: 'Skill Rubric Grader & Fixer',
    parameters: {
      promptType: 'define',
      text: expr('{{ $json.agentPrompt }}'),
      hasOutputParser: true,
      options: { systemMessage: ${S(C.systemMessage)}, maxIterations: 3 }
    },
    subnodes: { model: claudeModel, outputParser: gradeParser },
    onError: 'continueRegularOutput',
    position: [1540, 200]
  },
  output: [{ output: { scores: { triggerClarity: 5, workflowFit: 5, mcpReadiness: 5, actionability: 5 }, overallGrade: 'A', summary: 'Looks good.', findings: [], workflowCandidates: [], fixedSkillMd: '---\\nname: demo\\n---', changes: [] } }]
});

const buildResponse = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Build Response Payload',
    parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${S(preflightFn.trim() + '\n\n' + C.buildResponseTail.trim())} },
    position: [1900, 300]
  },
  output: [{ ok: true, version: '1.0', preflightStatus: 'Passed', checks: [], aiStatus: 'ok', scores: { triggerClarity: 5, workflowFit: 5, mcpReadiness: 5, actionability: 5 }, overallGrade: 'A', fixedSkillMd: '' }]
});

const respond = node({
  type: 'n8n-nodes-base.respondToWebhook',
  version: 1.5,
  config: {
    name: 'Respond with Lint Report',
    parameters: {
      respondWith: 'firstIncomingItem',
      options: {
        responseCode: 200,
        responseHeaders: { entries: [
          { name: 'Cache-Control', value: 'no-store' }
        ] }
      }
    },
    position: [2120, 300]
  }
});

const overview = sticky('## n8n Skill Linter Backend\\nPOST /webhook/lint-skill with header X-Skill-Linter-Key (Header Auth credential) and { "content": "<SKILL.md>" } or { "githubUrl": "https://github.com/..." }.\\n1. Normalize input and turn GitHub links into raw SKILL.md URLs.\\n2. Deterministic Skill Sync pre-flight (Passed / Warning / Blocked).\\n3. Claude grades 4 rubric axes and writes a fixed SKILL.md.\\n4. One JSON report goes back to the server-side proxy. Browsers never call this webhook directly.', [lintWebhook, normalizeInput, hasGithubUrl], { color: 4, position: [-40, -40], width: 700, height: 220 });

export default workflow('n8n-skill-linter-backend', 'n8n Skill Linter Backend')
  .add(lintWebhook)
  .to(normalizeInput)
  .to(hasGithubUrl
    .onTrue(fetchSkill.to(applyFetched.to(preflight)))
    .onFalse(preflight))
  .add(preflight)
  .to(readyForAi
    .onTrue(graderAgent.to(buildResponse))
    .onFalse(buildResponse))
  .add(buildResponse)
  .to(respond)
  .add(overview);
`;

fs.writeFileSync(path.join(__dirname, '..', 'workflow.ts'), code);
console.log('wrote workflow.ts', code.length, 'chars');
