# Backend source snapshot

Copy of the n8n workflow behind Ducking Debug, not a running backend. Credential references and cloud workflow metadata are removed, and the JSON snapshot is inactive.

The snapshot differs from the original in one deliberate way: the webhook node requires **Header Auth** and no longer sends open CORS headers. It will not activate until you attach a Header Auth credential (name `X-Skill-Linter-Key`, value your `N8N_AUTH_TOKEN`). See "Secure the n8n webhook" in the [repository README](../README.md). The path in the snapshot (`lint-skill`) is a placeholder: set your own unguessable path after import and keep the full URL out of the repository.

Neither the Docker service nor the Cloudflare Pages deployment runs this workflow. Import the JSON into your own n8n instance, choose a model credential and attach the Header Auth credential before publishing. This import has not been tested.

`workflow.ts` is SDK source; `node src/build.js` regenerates it. The workflow SDK dependency is not bundled. `node test-local.js` and `node test-nodes.js` run local code checks from this directory; they do not call AI. The nested package metadata keeps these CommonJS scripts separate from the ES module code in `docker/`.
