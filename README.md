# Ducking Debug (n8n Skill Linter)

A rubber duck for your `SKILL.md`. Paste an n8n Agent Skill and Ducking Debug checks the file as you type. It then asks an n8n workflow for an AI grade, a list of fixes and a rewritten `SKILL.md`.

**Runs on:** your machine (Docker or Node) or Cloudflare Pages · **Backend:** an n8n workflow with Claude Sonnet 5.5 · [Run it locally](#run-it-locally)
**Product:** Liam | **Frontend & Docker:** Forge and Pixel | **n8n backend:** Nodesmith

## Watch the demo

[![Ducking Debug demo video on YouTube](https://img.youtube.com/vi/2UObgAZ-Fxg/maxresdefault.jpg)](https://youtu.be/2UObgAZ-Fxg)

Click the image to watch the demo on YouTube.

![Ducking Debug with the Clean skill example loaded: the editor on the left, a green "Good quality" verdict on the right](docs/screenshots/01-overview.png)

## Status: what works and what doesn't yet

| Works today | Not done yet |
| --- | --- |
| File checks in the browser on every keystroke, with no network call | No file picker or `SKILL.md` download; you paste text or a GitHub URL |
| AI review through the n8n workflow: four scores, a grade, findings, `@workflow` candidates, a fixed `SKILL.md` and a diff | Grades come from a model and can vary a little between runs |
| GitHub URL import (public `github.com` and `raw.githubusercontent.com` files only) | No per-user rate limit in code. Cloudflare's free rate limiting rule is the plan; see [Limits](#limits-of-the-security-model) |
| Four built-in examples with saved reviews, which work even when the backend is off | The checks are not yet inside n8n's own skill import screen; this is a standalone prototype |
| Server-side proxy on Cloudflare Pages Functions and in a local Docker image, with the same rules | The Docker image has not been tested on every OS; only the Node server and Workers runtime were tested |
| 26 automated tests, all passing | Tests never call the live n8n workflow or a model |
| Header Auth is wired into the proxy and set in the workflow | The n8n credential must be attached and the workflow published before launch |

If the backend is down or not configured, the page says "Local-only mode". File checks and the examples still work.

## Why it exists

n8n product telemetry shows that about **one in three skill uploads fails** before it reaches an agent. Common causes are a file that isn't named `SKILL.md` and broken YAML frontmatter. People also struggle to write skills that trigger reliably, and to move fixed, repeatable steps out of the prompt and into `@workflow` tools.

Ducking Debug splits the job into two layers. The first could later move straight into n8n:

- **Layer 1, Import gate (rule-based, no AI):** instant checks for frontmatter, naming and size limits. They run in your browser.
- **Layer 2, Skill coach (AI):** a four-part rubric, a grade and a suggested rewrite, run by an n8n workflow.

## A quick tour

**1. Instant file checks.** A broken name blocks the file before any AI call. The duck tells you how to fix it.

![Broken frontmatter example: "File blocked" in red, with the tip "Line 2: Rename the skill. Try bad-skill-name."](docs/screenshots/02-file-blocked.png)

**2. AI scorecard.** The n8n workflow scores four things from 1 to 5 and grades the skill from A to D. This example writes a billing procedure out as prose, so **Workflow fit** gets 1/5.

![Agent scorecard showing grade D, 2/5: Trigger clarity 3, Workflow fit 1, MCP readiness 2, Actionability 2](docs/screenshots/03-ai-scorecard.png)

**3. `@workflow` candidates.** It names each fixed, repeatable step that belongs in an n8n workflow, with suggested inputs and outputs.

![Two workflow candidates: fetch-customer-invoices and build-revenue-report, each with inputs and outputs](docs/screenshots/03b-workflow-candidates.png)

**4. A suggested fix, with a diff.** It returns a rewritten `SKILL.md`, checks that rewrite again, and shows the changes in red and green. Nothing is applied automatically.

![Suggested SKILL.md with a list of changes, "Fixed pre-flight: Passed" and a red and green line diff](docs/screenshots/04-suggested-diff.png)

**5. Works on a phone.**

<img src="docs/screenshots/05-mobile.png" alt="Ducking Debug on a 390-pixel-wide phone screen, with the starter template in the editor" width="300">

These screenshots use the built-in examples, which show saved results from earlier grader runs. The page labels them "Example result, not a live review". A live review looks the same.

## How it works

```mermaid
flowchart LR
    subgraph Browser
      UI[Ducking Debug page]
      LC[File checks in JavaScript]
    end
    subgraph CF[Cloudflare Pages]
      S[Static files<br/>docker/public]
      F[Pages Functions<br/>/api/status, /api/grade]
      SEC[(Encrypted secrets<br/>webhook URL + key)]
    end
    subgraph N8N[n8n Cloud]
      WH[Webhook<br/>Header Auth]
      WF[Skill linter workflow]
    end
    AN[Anthropic API<br/>Claude Sonnet 5.5]
    GH[GitHub raw files]

    UI -- every keystroke --> LC
    UI -- page load --> S
    UI -- "POST /api/grade (same origin)" --> F
    SEC -. read at runtime .-> F
    F -- "POST + X-Skill-Linter-Key" --> WH
    WH --> WF
    WF -- optional --> GH
    WF --> AN
    WF -- JSON report --> F
    F -- cleaned JSON --> UI
```

The browser only ever talks to its own site. Only the Pages Function knows the n8n webhook URL and its key, and it reads both from Cloudflare's encrypted secrets.

### One AI review, step by step

```mermaid
sequenceDiagram
    actor U as User
    participant B as Browser
    participant P as Pages Function /api/grade
    participant N as n8n workflow
    participant C as Claude Sonnet 5.5

    U->>B: Paste SKILL.md
    B->>B: File checks (Passed / Warning / Blocked)
    U->>B: Click "Run AI review"
    B->>P: POST {content}, same Origin, X-Skill-Linter header
    P->>P: Check origin, header, JSON, size (max 40,000 characters)
    P->>N: POST {content} + X-Skill-Linter-Key (secret)
    N->>N: Rule-based pre-flight on the server
    N->>C: Rubric prompt + SKILL.md as data
    C-->>N: Scores, findings, candidates, fixed SKILL.md (JSON schema)
    N->>N: Clamp scores, compute grade, re-check the fixed file
    N-->>P: JSON report
    P->>P: Drop URLs and headers, cap size
    P-->>B: Cleaned report
    B->>U: Verdict, scorecard, fixes, diff
```

## How n8n is used

n8n does all of the AI work. The whole backend is one n8n workflow with a webhook trigger, so there is no other server to run. Its source is in [`backend/`](backend/): `backend/src/build.js` generates `backend/workflow.ts` and the importable `backend/n8n-skill-linter-backend.n8n.json`.

```mermaid
flowchart LR
    A[Lint Skill Webhook<br/>Header Auth] --> B[Normalize Input<br/>Code]
    B --> C{Has GitHub URL?}
    C -- yes --> D[Fetch SKILL.md<br/>HTTP Request] --> E[Apply Fetched Content<br/>Code] --> F
    C -- no --> F[Deterministic Pre-Flight<br/>Code]
    F --> G{Ready for AI Grading?}
    G -- yes --> H[Skill Rubric Grader & Fixer<br/>AI Agent]
    G -- "no: empty or too long" --> I
    M[Claude Sonnet 5.5<br/>chat model] -.-> H
    O[Rubric JSON Parser<br/>structured output] -.-> H
    H --> I[Build Response Payload<br/>Code] --> J[Respond with Lint Report]
```

| Node | What it does |
| --- | --- |
| **Lint Skill Webhook** | Accepts `POST` with `{content}` or `{githubUrl}`. Header Auth rejects any call without the right `X-Skill-Linter-Key`. |
| **Normalize Input** | Validates the body. It turns a GitHub page link into its raw file URL and refuses other hosts. |
| **Fetch SKILL.md** | Downloads the raw file from GitHub, for URL imports only. |
| **Deterministic Pre-Flight** | Runs the same rule checks as the browser, on the server, so a script can't skip them. It builds the AI prompt, with the skill wrapped in `<skill_md>` tags as data. |
| **Ready for AI Grading?** | Skips the AI when the input is empty or over 40,000 characters. |
| **Skill Rubric Grader & Fixer** | An AI Agent node running Claude Sonnet 5.5 (`claude-sonnet-5-5`), with the rubric below as its system message. |
| **Rubric JSON Parser** | Forces the reply into a JSON schema: four integer scores from 1 to 5, a grade, findings, candidates, the fixed file and a list of changes. |
| **Build Response Payload** | Doesn't trust the model's arithmetic. It clamps each score to 1 to 5, works out the average and grade itself, caps a Blocked file at C, and runs the pre-flight again on the fixed `SKILL.md`. |
| **Respond with Lint Report** | Returns one JSON report. See [`backend/API-CONTRACT.md`](backend/API-CONTRACT.md). |

Execution saving is turned off for successes, errors, manual runs and progress, so n8n keeps no copy of submitted skills.

## Grading criteria

### Layer 1: file checks (rule-based, no AI)

These run in the browser as you type, and again in the workflow's pre-flight.

| Rule | Result |
| --- | --- |
| Frontmatter missing or not closed, invalid YAML, or not a key-value mapping | Blocked |
| `name` or `description` missing, empty or not text | Blocked |
| `name` uses anything other than lowercase letters, digits and hyphens | Blocked |
| `description` over 1,024 characters | Blocked |
| Body empty, or over 65,536 characters | Blocked |
| `name` over 64 characters | Warning |
| Hidden Unicode, such as zero-width, bidi or tag characters | Warning |
| External `http(s)` links, or references to local scripts (`scripts/…`, `.py`, `.sh`, `.js`, `.ts`, `.ps1`) | Warning |

A file with no Blocked or Warning results is **Passed**. Counts use UTF-16 code units after line endings are normalised. YAML is parsed with the bundled js-yaml JSON schema, so duplicate keys fail and custom tags are not supported. Script and Unicode detection is a heuristic, not a security scanner.

### Layer 2: the AI rubric

Claude scores each axis from **1 (poor) to 5 (excellent)**. These are the criteria from the grader's system message:

| Axis | The question it answers | 5 looks like | 1 looks like |
| --- | --- | --- | --- |
| **Trigger clarity** (`triggerClarity`) | Does the description clearly say when an n8n Agent or MCP client should use this skill, and when not to? | Starts "Use when…", names the inputs and output, and lists exclusions | Vague filler like "helps with reports" |
| **Workflow fit** (`workflowFit`) | Are fixed, repeatable steps (API calls, data transforms, loops, branching, retries, scoring) written as prompt text when they belong in an embedded n8n workflow called with `@workflow`? | Judgement stays in the prompt and fixed steps are in workflows, or there are none | Mostly hard-coded procedure written as prose |
| **MCP readiness** (`mcpReadiness`) | Can an external MCP client use it on its own, with clear inputs and outputs? | Self-contained, with inputs and outputs stated | Assumes local file paths, local scripts, private UI state or pasted secrets |
| **Actionability** (`actionability`) | Are the instructions ordered, clear, concise and free of conflicting rules? | Numbered steps, one meaning each, no contradictions | Unordered, ambiguous or self-contradicting |

**The grade is worked out in code, not by the model.** It uses the average of the four scores:

| Average score | Grade |
| --- | --- |
| 4.5 or more | **A** |
| 3.5 to 4.49 | **B** |
| 2.5 to 3.49 | **C** |
| below 2.5 | **D** |

If the file checks are **Blocked**, an A or B is lowered to **C**: a file that can't be imported can't get a good grade.

**Findings** each name an axis and a severity: `info` (nice to have), `warn` (should change) or `fix` (must change). Each one quotes the exact text and says what to change.

**The suggested `SKILL.md` must:**
- start its YAML frontmatter on line 1
- use a lowercase, hyphenated name
- put the description in double quotes, under 1,024 characters, starting with "Use when" and saying when not to use the skill
- contain no hidden Unicode and no local script calls
- replace each fixed, repeatable step with `@workflow <name>` and that workflow's inputs and outputs
- fix every Blocked issue

The workflow then re-checks the rewrite. The page shows the result as "Fixed pre-flight".

### The verdict banner

Early testing showed two trust problems. Passing file checks were hiding poor AI grades, and clean skills were still getting minor amber warnings. The banner now follows one fixed order, so a green YAML check never shows over a D grade:

```mermaid
flowchart TD
    R[File checks + AI result] --> B{File Blocked, OR grade D,<br/>OR any score of 2 or less?}
    B -->|Yes| RED[Red: File blocked / Needs major fixes]
    B -->|No| A{File Warning, OR grade C,<br/>OR any warn or fix finding?}
    A -->|Yes| AMB[Amber: Check warnings / Needs improvement]
    A -->|No| GRN[Green: Good quality<br/>Passed + grade A or B + all scores 3 or more + info only]
```

Colour is never the only signal: every state also has a word and a symbol.

**Grader calibration.** The workflow source in this repository uses temperature `0.2`. A stricter version ("v3") was drafted in n8n. It used temperature `0`, only allowed `warn` and `fix` findings on axes scored below 5, and added a server-side response guard (0 failures across 5,000 fuzz cases). In draft runs, clean skills got an A (5/5/5/5) with `info`-only findings, 6 out of 6 times. We haven't yet confirmed that the published workflow includes v3.

## Where it's hosted

| Part | Where | Cost |
| --- | --- | --- |
| Web page (`docker/public/`) | Cloudflare Pages static assets | Free |
| `/api/status`, `/api/grade` (`functions/api/`) | Cloudflare Pages Functions (Workers runtime) | Free up to 100,000 requests a day |
| Webhook URL and key | Cloudflare Pages encrypted secrets | Free |
| Backend workflow | n8n Cloud | Existing n8n plan |
| Model | Anthropic API, called by n8n | About 3 to 6 cents per AI review |

Cloudflare uploads only `docker/public/` (set in `wrangler.toml`). Nothing else in the repository is served: `/README.md`, `/wrangler.toml` and `/docker/.env` all return 404.

## Why it's secure

**The webhook URL and key never reach the browser.**
- They exist only in Cloudflare's encrypted secrets, `.dev.vars` (local Workers) and `docker/.env` (local Docker). Git ignores the last two.
- None of the page's files, and no reply from `/api/status` or `/api/grade`, contains either value. We checked this by scanning every served file and every committable file for the URL, the n8n host and the key; nothing matched.
- `/api/status` returns only `{"gradingEnabled": true|false}`.

**The webhook rejects strangers.** n8n's Header Auth requires `X-Skill-Linter-Key`, so a `POST` without the key gets a 403. Only the Pages Function sends the key.

**The proxy passes on as little as possible** (`docker/proxy-core.mjs`, shared by Cloudflare and Docker):
- Forwards only `{content}` or `{githubUrl}`, never the browser's headers or cookies.
- Requires a same-origin `Origin`, the `X-Skill-Linter: local` header and a JSON body. This stops other websites from submitting through a visitor's browser.
- Caps request bodies at 300,000 bytes, `content` at 40,000 characters, replies at 2 MB and upstream calls at 85 seconds.
- Refuses redirects from upstream. Every upstream failure becomes one generic 502, with no upstream URLs, headers or error text.
- Reduces the report's `source` field to its type, so the fetched raw URL is never echoed back.
- Turns grading off unless the webhook URL is HTTPS and the key is set.

**The page is locked down** (`docker/public/_headers`):
- A strict Content Security Policy: `default-src 'none'`, with scripts, styles and requests limited to the site itself.
- `frame-ancestors 'none'` and `X-Frame-Options: DENY`.
- `nosniff`, `no-referrer`, and a Permissions-Policy that turns off the camera, microphone and location.
- Nothing from a CDN: no fonts, analytics or third-party scripts.
- Every piece of backend text is rendered as text, never as HTML.

**Prompt injection is contained.** The skill goes to Claude inside `<skill_md>` tags, labelled as data to review. The reply must match a JSON schema. The workflow recomputes the scores and grade in code, and the page treats all of it as plain text.

**No retention.**
- Editor text lives only in the open tab and is never written to browser storage.
- **Clear results** cancels any request in flight.
- n8n execution saving is off.
- What remains: n8n holds a skill only while a review runs (about 10 to 35 seconds), and Anthropic keeps API inputs and outputs for up to 30 days by default. Never paste secrets into a skill.

**The local Docker server is tighter still.**
- It listens on `127.0.0.1` only and checks the `Host` header.
- It runs as a non-root user on a read-only filesystem, with all capabilities dropped.
- It serves an allowlist of files and handles one review at a time.

### Limits of the security model

The same-origin checks stop browsers, not scripts. Anyone can call the public `/api/grade` directly, and each call spends model credit. These defences live outside the code:

| Risk | Defence |
| --- | --- |
| Scripted abuse of `/api/grade` | Cloudflare rate limiting rule on `POST /api/grade` (needs a custom domain), or Turnstile on the review button |
| Runaway model spend | Monthly spend limit on the Anthropic key used by n8n |
| An old webhook URL in circulation | Rotate the webhook path. With Header Auth on, an old URL is useless without the key |
| A secret committed by accident | `.gitignore` covers `.env`, `.env.*` and `.dev.vars*`. Check `git status` before each commit |

## Run it locally

You can run Ducking Debug on your own machine in about five minutes. File checks and the four examples work straight away. AI reviews need your own n8n workflow, set up in step 3.

### 1. Get the code

```sh
git clone https://github.com/liamchampton/ducking-debug.git
cd ducking-debug/docker
cp .env.example .env
```

Leave `.env` empty for now. With it empty, the app runs in "Local-only mode": file checks on, AI reviews off.

### 2. Start the app

Choose one.

**With Docker** (Docker Desktop, or Docker Engine with Compose v2; no Node needed):

```sh
docker compose up --build -d
```

**With Node** (Node 22 or newer; no Docker needed):

```sh
npm ci
node --env-file=.env server.mjs
```

Open **http://localhost:8080**. Click an example such as **Bloated prompt** to see a full saved review, or click **+ New skill** and paste your own `SKILL.md`.

Port 8080 taken? With Docker, change the first `8080` in `compose.yaml` and keep the `127.0.0.1:` prefix. With Node, start it with `PORT=8090 node --env-file=.env server.mjs`.

### 3. Turn on AI reviews with your own n8n workflow

You need an n8n instance (n8n Cloud or self-hosted) and an Anthropic API key.

1. **Import the workflow.** In n8n, create a workflow and choose **Import from File**. Pick `backend/n8n-skill-linter-backend.n8n.json`.
2. **Connect Claude.** Open the **Claude Sonnet 5.5** node and create an Anthropic credential with your API key.
3. **Lock the webhook.** Generate a key with `openssl rand -hex 32`. Open the **Lint Skill Webhook** node, keep **Authentication** on **Header Auth**, and create a credential with name `X-Skill-Linter-Key` and your key as its value.
4. **Change the path.** Replace `lint-skill` in the webhook path with something hard to guess.
5. **Stop n8n storing skills (optional).** In **Workflow settings**, set every "Save execution" option to not save.
6. **Publish** the workflow and copy the webhook's **Production URL**.
7. **Fill in `docker/.env`:**

   ```sh
   N8N_WEBHOOK_URL=<the Production URL>
   N8N_AUTH_TOKEN=<your key>
   ```

8. **Restart the app.** With Docker, run `docker compose up -d --force-recreate`. With Node, stop it with Ctrl+C and start it again.

The page should now say AI grading is available, and **Run AI review** should work. To check that the webhook is locked, send a `POST` to it without the header: it must return 403.

If n8n runs on the same machine, use `http://localhost:5678/webhook/...` with Node. Inside Docker, `localhost` means the container itself, so use `http://host.docker.internal:5678/webhook/...` instead.

### Stop it

With Docker, run `docker compose down`. With Node, press Ctrl+C.

### Keep it local

The server only listens on `127.0.0.1`, so other devices on your network can't reach it. Don't change it to `0.0.0.0` or put it behind a tunnel: it has no rate limiting. Never commit `docker/.env`, because it holds your webhook URL and key. `.gitignore` already excludes it.

## Deploy to Cloudflare Pages (optional)

To host your own public copy, finish step 3 above first. Then, from the repository root:

```sh
npx wrangler login
npx wrangler pages project create <project-name> --production-branch main
npx wrangler pages secret put N8N_WEBHOOK_URL --project-name <project-name>
npx wrangler pages secret put N8N_AUTH_TOKEN --project-name <project-name>
npx wrangler pages deploy
```

Each `secret put` command asks for the value, so it never lands in your shell history. Set `name` in `wrangler.toml` to the same project name.

To deploy from GitHub instead, connect the repository in the Cloudflare dashboard. Leave the build command empty and set the output directory to `docker/public`. Add both secrets under **Settings > Variables and Secrets** as **Encrypted**.

Check your deployment:
- `/api/status` on your site returns `{"gradingEnabled":true}`.
- One AI review completes.
- The browser's network tab shows only requests to your own site.

Before you share the link, read [Limits of the security model](#limits-of-the-security-model).

To try the Cloudflare Functions locally: `cp .dev.vars.example .dev.vars`, fill it in, then run `npx wrangler pages dev`.

## Repository layout

| Path | Contents |
| --- | --- |
| `docker/public/` | Everything the browser loads. The only folder Cloudflare serves. |
| `functions/api/` | Cloudflare Pages Functions: `status.js`, `grade.js` |
| `docker/proxy-core.mjs` | Proxy rules shared by Cloudflare and Docker |
| `docker/server.mjs`, `Dockerfile`, `compose.yaml` | Local server, with no runtime npm dependencies |
| `docker/tests/` | Tests for the file checks, the local server and the Pages Functions |
| `backend/` | Source of the n8n workflow, and its API contract |
| `docs/screenshots/` | The images in this README |
| `wrangler.toml` | Pages project name and output folder. No secrets. |

## Tests

Use Node 22 or newer:

```sh
cd docker
npm ci
npm test
```

26 tests cover:
- the file-check rules and the diff
- request validation and blocking of private files
- the `Host` and `Origin` checks
- forwarding of the auth header, and that secrets never leak
- refusal of upstream redirects and oversized replies
- failure handling and the one-review-at-a-time limit

They never call the live workflow or a model, and they are not a full security audit. `node verify-browser.mjs` runs an optional headless-browser check (run `npx playwright install chromium` first).

The Workers runtime was also tested by hand with `wrangler pages dev` against a mock upstream:
- cross-origin requests got 403
- `GET` on `/api/grade` got 405
- oversized content got 400
- redirects and a wrong key got 502
- a missing key got 503

## Next steps

- **Open and save real files.** Add drag-and-drop or a file picker that warns when a file isn't named `SKILL.md`, and a **Download `SKILL.md`** button for the fixed version. Misnamed files are one of the main upload failures.
- **Show problems in the editor.** Underline the exact line each file check and AI finding points to, with the fix on hover, instead of listing them only in Duck's notes.
- **Accept fixes one at a time.** Let people accept or reject each change in the diff, instead of copying the whole suggested file.
- **Grade the fix.** Add a "Review this version" button that sends the suggested `SKILL.md` back through the grader and shows the score change, for example D to A.
- **Turn workflow candidates into workflows.** Export each `@workflow` candidate as an importable n8n workflow stub, with an Execute Workflow Trigger and the suggested inputs and outputs already in place.
- **Steadier grades.** Grade at temperature 0, and when two runs disagree, show the lower score with a note, so the same skill gets the same grade.
- **Review a whole folder.** Accept a GitHub folder or repository and grade every `SKILL.md` in it, with a summary table.
- **Protect the public site.** Add Turnstile to the review button and a daily request cap in the Pages Function, so the service can't be scripted into spending model credit.
- **Bring Layer 1 into n8n.** Run the same file checks inside n8n's skill import screen, so broken files are caught before upload.

## Licensing

Ducking Debug is released under the MIT licence; see [`LICENSE`](LICENSE). The bundled js-yaml keeps its own MIT licence in `docker/public/vendor/js-yaml.LICENSE`.
