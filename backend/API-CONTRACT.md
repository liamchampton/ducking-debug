# n8n Skill Linter API (v1.0)

**Endpoint:** `POST N8N_WEBHOOK_URL` (server-side only; the URL is a secret and never goes in browser code).
**Workflow:** n8n Skill Linter Backend.
**Auth:** n8n Header Auth. Send `X-Skill-Linter-Key: N8N_AUTH_TOKEN`; requests without it get 403.
**CORS:** none. Browsers call the same-origin `/api/grade` proxy, which calls this webhook.
**Response:** HTTP 200 with JSON once authenticated (errors show up as `preflightStatus: "Blocked"`).
**Timing:** about 10-35 s when the AI grades (longer skills take longer), under 1 s when blocked before grading. Use a 90 s client timeout and show a spinner.

## Request

```json
{ "content": "---\nname: my-skill\ndescription: \"Use when ...\"\n---\n\n# Steps ..." }
```
or
```json
{ "githubUrl": "https://github.com/anthropics/skills/tree/main/skills/pdf" }
```

- Send one of the two. If both are sent, `githubUrl` wins.
- `githubUrl` accepts `github.com/<owner>/<repo>`, `.../blob/<branch>/<path>/SKILL.md`, `.../tree/<branch>/<folder>` (adds `/SKILL.md`), or `raw.githubusercontent.com` links. Public repos only.
- Headers: `Content-Type: application/json` and `X-Skill-Linter-Key`.
- The proxy forwards `content` up to 40,000 characters, the size above which AI grading is skipped.

```js
// Server-side only (docker/proxy-core.mjs). Never call the webhook from the browser.
const res = await fetch(env.N8N_WEBHOOK_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Skill-Linter-Key': env.N8N_AUTH_TOKEN },
  body: JSON.stringify({ content })   // or { githubUrl }
});
const report = await res.json();
```

## Response

| Field | Type | Notes |
| :--- | :--- | :--- |
| `ok` | boolean | Always `true` when the workflow ran |
| `version` | string | `"1.0"` |
| `source` | object | `{ type: "content" \| "githubUrl", githubUrl, rawUrl, fetchStatus }` |
| `content` | string | The SKILL.md that was linted (the fetched file for GitHub links, so load it into the editor) |
| `preflightStatus` | `"Passed" \| "Warning" \| "Blocked"` | Skill Sync badge |
| `checks[]` | array | `{ id, severity: "passed" \| "warning" \| "blocked", message, line? }` |
| `frontmatter` | object | `{ valid, name, description, fields }` |
| `stats` | object | `{ totalChars, nameChars, descriptionChars, bodyChars, limits: { description: 1024, body: 65536, name: 64 }, hiddenUnicodeCount, externalLinkCount, scriptReferenceCount }` |
| `aiStatus` | `"ok" \| "skipped" \| "error"` | `skipped` when there is no content or it is over 40,000 chars |
| `aiError` | string \| null | Reason when `aiStatus` is not `ok` |
| `scores` | object \| null | `{ triggerClarity, workflowFit, mcpReadiness, actionability }`, each 1-5 |
| `averageScore` | number \| null | Mean of the 4 scores |
| `overallGrade` | `"A" \| "B" \| "C" \| "D"` \| null | From the average (A >= 4.5, B >= 3.5, C >= 2.5, else D). Capped at C when Blocked |
| `summary` | string \| null | One or two sentences on the biggest fix |
| `findings[]` | array | `{ category: <score key>, severity: "info" \| "warn" \| "fix", issue, suggestion }` |
| `workflowCandidates[]` | array | `{ step, reason, suggestedWorkflowName, inputs[], outputs[] }` for `@workflow` refactors |
| `changes[]` | string[] | What the fixer changed |
| `fixedSkillMd` | string \| null | Ready-to-paste fixed SKILL.md (use for Copy and Show Diff against `content`) |
| `fixedPreflight` | object \| null | Pre-flight re-run on `fixedSkillMd`: `{ preflightStatus, checks (non-passed only), stats }` |
| `durationMs` | number | Server time |

### Check ids
`input`, `github-fetch`, `content-present`, `frontmatter-present`, `frontmatter-yaml`, `name-required`, `name-format`, `name-length`, `description-required`, `description-length`, `body-length`, `body-present`, `hidden-unicode`, `external-links`, `local-scripts`.

### Status rules (mirror Skill Sync)
- **Blocked:** no frontmatter or not closed, invalid YAML, missing `name` or `description`, `name` not lowercase-hyphen, description over 1,024 chars, body over 65,536 chars, empty body, GitHub fetch failed, no input.
- **Warning:** hidden Unicode (zero-width, bidi, tag chars), external `http(s)` links, local script calls (`python scripts/x.py`, `*.sh` paths and so on), name over 64 chars.
- **Passed:** none of the above.

## Live test results (16 Dec 2026)

Recorded before Header Auth was added, when the webhook still answered browsers directly. The CORS row no longer applies.

| Case | preflightStatus | Grade | Fixed SKILL.md |
| :--- | :--- | :--- | :--- |
| Clean skill (samples/clean.md) | Passed | B (5/3/4/3) | Passed |
| Hidden zero-width space + link (samples/warning.md) | Warning | C | Passed |
| Bloated prompt (samples/bloated.md) | Warning (link, script) | D, 3 workflow candidates | Passed |
| Broken frontmatter (samples/broken.md) | Blocked | D | Passed |
| GitHub folder URL (anthropics/skills pdf) | Passed, fetched 200 | D, 10 workflow candidates | Passed |
| GitHub 404 URL | Blocked (`github-fetch`) | skipped | n/a |
| Empty body `{}` | Blocked (`input`) | skipped | n/a |
| OPTIONS preflight from a github.io origin | 204, `access-control-allow-origin: *` | | |

Full sample response: `responses/warning-live.json`.
