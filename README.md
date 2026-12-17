# Ducking Debug (n8n Skill Linter)

A rubber duck for your `SKILL.md`. Ducking Debug is a zero-login, split-screen editor that checks an n8n Agent Skill as you type, and can ask an n8n workflow for an AI grade and a suggested rewrite.

**Status:** working prototype. It runs locally in Docker and is prepared for Cloudflare Pages, but **has not been deployed to Cloudflare yet**.
**Product:** Liam | **Frontend & Docker:** Forge and Pixel | **n8n backend:** Nodesmith

## Why it exists

n8n product telemetry shows that roughly **one third of skill upload attempts fail** before reaching an agent, often because the file is not named `SKILL.md` or has broken YAML frontmatter. Users also struggle to write skills that trigger reliably and to separate deterministic steps into embedded `@workflow` tools.

Splitting linting into two layers creates a clear path into n8n itself:

- **Layer 1, Import Gate (deterministic, zero-LLM):** fast checks for frontmatter and size limits that could live directly inside n8n's skill import modal. In this prototype they run in the browser on every keystroke.
- **Layer 2, Skill Coach (AI guidance):** optional four-axis rubric grading and `@workflow` refactor suggestions to improve skill quality after import.

## What it does

- Responsive split-screen editor with frontmatter and Markdown highlighting. It opens on a starter template.
- Passed / Warning / Blocked file checks as you type, with no network request.
- Four example skills (Clean skill, Skill Sync warning, Bloated prompt, Broken frontmatter), each with a saved sample review.
- With a backend connected: a four-axis AI scorecard (`triggerClarity`, `workflowFit`, `mcpReadiness`, `actionability`, each 1 to 5), findings, `@workflow` candidates, GitHub URL import, a copyable fixed `SKILL.md` and a coloured review diff.
- No fonts, analytics or runtime assets fetched from a CDN.

Suggested fixes are never applied automatically, and the diff is not an apply-ready Git patch. AI grades are separate from the file-check status and may vary between runs.

## How it works

```mermaid
flowchart LR
    U[Browser: Ducking Debug UI] -->|Live typing| CF[Local file checks in JS]
    U -->|POST /api/grade, same origin| P[Server-side proxy<br/>Cloudflare Pages Function<br/>or localhost Docker server]
    P -->|Adds webhook URL and X-Skill-Linter-Key<br/>from server-side secrets| W[n8n webhook<br/>Header Auth]
    W -->|Optional| GH[GitHub raw fetcher]
    W --> PF[Deterministic pre-flight]
    PF --> AI[AI agent grader<br/>4-axis rubric + fixer]
    AI --> G[Response guard]
    G -->|JSON report| P
    P -->|Scrubbed JSON| U
```

The browser only ever talks to its own origin. The proxy is the one place that knows the n8n webhook URL and the shared secret, and it reads both from server-side environment variables:

| Variable | Purpose |
| --- | --- |
| `N8N_WEBHOOK_URL` | Production URL of the n8n webhook. Treat it as a secret. |
| `N8N_AUTH_TOKEN` | Shared secret sent to n8n as the `X-Skill-Linter-Key` header. |

Neither value appears in any file under `docker/public/`, in any response from `/api/status` or `/api/grade`, or in this repository.

The proxy runs in two places with the same rules (`docker/proxy-core.mjs`):

| | Cloudflare Pages | Local Docker |
| --- | --- | --- |
| Entry point | `functions/api/grade.js`, `functions/api/status.js` | `docker/server.mjs` |
| Secrets live in | Encrypted Pages secrets | `docker/.env` |
| Grading enabled when | URL **and** token are set, URL is HTTPS | URL is set (token optional) |
| Reachable from | The internet | `127.0.0.1` only |

## Repository layout

| Path | Contents |
| --- | --- |
| `docker/public/` | All browser assets. This is the only folder Cloudflare Pages uploads. |
| `docker/proxy-core.mjs` | Proxy rules shared by both runtimes: input validation, the upstream call, response scrubbing. |
| `docker/server.mjs` | Localhost server for Docker, with no runtime npm dependencies. |
| `docker/tests/` | Node tests for the checks, the local server and the Pages Functions. |
| `functions/api/` | Cloudflare Pages Functions for `/api/status` and `/api/grade`. |
| `wrangler.toml` | Pages project name and output folder. Contains no secrets. |
| `backend/` | Source snapshot of the n8n workflow. Not a running backend; see its README. |

## Secure the n8n webhook first

The webhook must reject callers that do not know the shared secret. Do this before any public deployment; a proxy cannot make an unauthenticated public webhook private.

1. Pick the secret. `docker/.env` already holds a generated `N8N_AUTH_TOKEN`; reuse it or create your own with `openssl rand -hex 32`.
2. In n8n, create a **Header Auth** credential: name `X-Skill-Linter-Key`, value the secret.
3. Open the workflow's Webhook node. **Authentication** is already set to **Header Auth** in the unpublished draft; select the credential you just created.
4. Confirm the node does not allow `*` as an origin and that the Respond to Webhook node sends no `Access-Control-Allow-*` headers. Browsers no longer call the webhook, so it needs no CORS.
5. Change the webhook path to a new unguessable value. Earlier paths were written into documents and a public site.
6. Publish the workflow, then put the new URL in `docker/.env` and, later, in the Cloudflare secrets.
7. Check it: a `POST` to the webhook without the header must return 403.

## Run locally with Docker

Prerequisites: Docker Desktop, or Docker Engine with the Compose v2 plugin. Node and npm are not needed on the host.

```sh
cd docker
cp .env.example .env   # skip if .env already exists
docker compose up --build -d
```

Open **http://localhost:8080**. With an empty `.env`, AI grading and GitHub imports are off and everything else works. Fill in `N8N_WEBHOOK_URL` and `N8N_AUTH_TOKEN` to enable them, then apply the change with `docker compose up -d --force-recreate`.

```sh
docker compose down            # stop and remove the container
docker compose up -d           # start again from the existing image
docker compose up --build -d   # rebuild after changing application files
docker compose logs --tail=50  # startup messages
```

The port is bound to **127.0.0.1:8080**, not your network interfaces. Do not change it to `0.0.0.0` or expose this server through a tunnel: it has no public-service protections. Use the Cloudflare deployment for anything public. If port 8080 is taken, change only the host port in `docker/compose.yaml` and keep the `127.0.0.1` prefix.

For a backend in another Docker container, put both services on a shared private Docker network and use its service name. `localhost` inside the container refers to the container itself.

## Deploy to Cloudflare Pages

Not done yet. The repository is ready for it: `wrangler.toml` names `docker/public` as the output folder, so nothing else in the repository is uploaded, and `functions/` becomes the `/api` routes.

1. Finish "Secure the n8n webhook first".
2. Create the project and store the secrets. Each command prompts for the value, so it never lands in shell history or a file:

   ```sh
   npx wrangler login
   npx wrangler pages project create ducking-debug --production-branch main
   npx wrangler pages secret put N8N_WEBHOOK_URL --project-name ducking-debug
   npx wrangler pages secret put N8N_AUTH_TOKEN --project-name ducking-debug
   ```

3. Deploy from the repository root:

   ```sh
   npx wrangler pages deploy
   ```

   If you connect the Git repository in the Cloudflare dashboard instead, leave the build command empty and set the build output directory to `docker/public`. Add the two secrets under **Settings > Variables and Secrets** and choose **Encrypt**.

4. Check the result:
   - `https://<project>.pages.dev/api/status` returns `{"gradingEnabled":true}` and nothing else.
   - Run one AI review from the page.
   - View the page source and network tab: only same-origin requests, no n8n host anywhere.

If either secret is missing, or the URL is not HTTPS, the Functions report `gradingEnabled: false` and refuse to proxy. The page then offers file checks only.

To run the Functions locally in the Workers runtime:

```sh
cp .dev.vars.example .dev.vars   # fill in; never commit
npx wrangler pages dev
```

The project name in `wrangler.toml` is `ducking-debug`. Change it there and in the commands above if you use a different name.

## Security and privacy

**Secrets**

- The webhook URL and token exist only in `docker/.env`, `.dev.vars` and Cloudflare's encrypted secrets. `.gitignore` excludes the first two. Never put either value in `docker/public/`, `wrangler.toml`, a document or a commit.
- The proxy forwards only `{ content }` or `{ githubUrl }`. It never relays upstream headers, URLs or error text, and it reduces the response's `source` field to its type.
- Any upstream failure, redirect or malformed reply becomes one generic 502. There is no retry.

**Request controls (both runtimes)**

- `POST /api/grade` requires a same-origin `Origin`, the `X-Skill-Linter` header and a JSON body. This blocks other websites from submitting through a visitor's browser.
- Request bodies are capped at 300,000 bytes and `content` at 40,000 characters, the size above which the backend skips AI grading. Responses are capped at 2 MB and upstream calls at 85 seconds.
- GitHub imports accept only `https://github.com` and `https://raw.githubusercontent.com` URLs.
- Pages sends a strict Content Security Policy, `X-Frame-Options: DENY`, `nosniff` and `no-referrer` (`docker/public/_headers`). All backend text is rendered as text, never as HTML.
- The Docker server additionally checks the `Host` header, runs as a non-root user on a read-only filesystem with dropped capabilities, serves an allowlist of files and allows one grading request at a time.

**No retention**

- Editor text stays in tab memory. **Clear results** and edits abort in-flight requests, discard scores and ignore late replies. Nothing is written to browser storage.
- The n8n workflow has execution saving turned off for successes, errors, manual runs and progress.
- Remaining limits: n8n holds the payload while a run is active (about 10 to 35 seconds), and Anthropic retains API inputs and outputs for up to 30 days by default. Never submit confidential content without checking the backend's and model provider's policies. Never paste secrets into a skill.

### Before you go public

The same-origin checks stop browsers, not scripts. Once the site is public, anyone can call `/api/grade` directly and each call can spend model credits. These are not solved in code:

| Risk | Action |
| --- | --- |
| Scripted abuse of `/api/grade` | Put the site on a custom domain and add a Cloudflare rate limiting rule for `POST /api/grade`, or add Turnstile to the review button. |
| Runaway model spend | Set a monthly spend limit on the Anthropic key the workflow uses. |
| Old webhook URLs in circulation | Rotate the webhook path (step 5 above) and keep the new one out of documents. |
| Secrets committed by accident | Check `git status` before the first commit. `docker/.env` and `.dev.vars` must not be listed. |

## Reading the verdict

Early testing showed two trust problems: passing file checks hid poor AI grades, and clean skills still received minor amber warnings. The verdict banner now follows one priority order, so a passing YAML check never shows green over a `D` grade or a score of 2 or below.

```mermaid
flowchart TD
    R[File checks + AI result] --> B{Blocked file OR<br/>Grade D OR any score <= 2?}
    B -->|Yes| RED[Red: File blocked / Needs major fixes]
    B -->|No| A{File warning OR Grade C OR<br/>any warn/fix finding?}
    A -->|Yes| AMB[Amber: Check warnings / Needs improvement]
    A -->|No| GRN[Green: Good quality<br/>Passed + Grade A/B + all scores >= 3 + info only]
```

**Grader tightening (draft v3):** model temperature lowered from `0.2` to `0`, `warn` and `fix` findings restricted to axes scored below `5`, and a server-side response guard added (0 failures across 5,000 fuzz cases). In draft runs, clean skills returned `A` (`5/5/5/5`) with `info`-only findings and an unchanged `fixedSkillMd` (`6/6`).

## Local rules and limits

Local checks are advisory implementations of the supplied contract, not a guarantee that every n8n importer behaves identically.

| Rule | Result |
| --- | --- |
| Missing or unclosed frontmatter, invalid YAML or mapping | Blocked |
| Missing, empty or non-string name or description | Blocked |
| Name outside lowercase letters, digits and hyphens | Blocked |
| Description above 1,024 characters | Blocked |
| Body above 65,536 characters or empty body | Blocked |
| Name above 64 characters | Warning |
| Hidden Unicode, including bidi and tag characters in detected ranges | Warning |
| External HTTP(S) links or local script references | Warning |

GitHub-fetch failures and no-input errors are backend checks; blank submissions are stopped locally. YAML uses the bundled js-yaml JSON schema: duplicate keys fail, dates remain strings and custom tags are unsupported. Counts use UTF-16 code units after CRLF normalisation. Script and Unicode detection is heuristic, not a security scanner.

AI review accepts up to 40,000 characters. Fetched sources and suggested fixes are capped at 150,000 characters. The line comparison keeps the common prefix and suffix and replaces the changed middle; it is a review diff, not a minimal patch.

## Development and tests

Use Node 22 or newer and run from `docker/`:

```sh
npm ci
npm test    # file checks, local server and Pages Functions
npm start   # localhost server on 127.0.0.1:8080
```

No test calls a live backend or AI model. They cover frontend validation and diff behaviour, request validation, private-file blocking, Host and Origin restrictions, auth-header forwarding, secret non-disclosure, redirect refusal, failure handling and the local concurrency limit. They are not a full security audit.

Optional browser check:

```sh
npx playwright install chromium
node verify-browser.mjs
```

It writes a local preview image, which `.gitignore` excludes.

## Open gaps and next steps

| Area | Current gap | Next action |
| --- | --- | --- |
| **Webhook auth** | Header Auth is wired into the proxy and set in the workflow's unpublished draft; the published version still accepts unauthenticated calls | Attach the credential and publish: "Secure the n8n webhook first" |
| **Cloudflare** | Prepared and tested locally in the Workers runtime; not deployed | Follow "Deploy to Cloudflare Pages", then "Before you go public" |
| **Grader** | v3 calibration was drafted separately from the published workflow | Review Nodesmith's results and confirm the published version includes it |
| **Local runtime** | Docker image build and container health check not yet verified on a Mac | Run `docker compose up --build -d` with `docker/.env` |
| **Telemetry fix** | UI only accepts pasted text or a GitHub URL | Add a file picker (with a `SKILL.md` filename check) and a **Download `SKILL.md`** export |

## Licensing

The bundled js-yaml keeps its MIT licence in `docker/public/vendor/js-yaml.LICENSE`. No licence has been selected for the original application code.
