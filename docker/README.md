# Ducking Debug: app and local Docker edition

This folder holds the app itself: browser assets in `public/`, the localhost server (`server.mjs`), the proxy rules shared with the Cloudflare Pages Functions (`proxy-core.mjs`) and the tests.

See [the repository README](../README.md) for configuration, Cloudflare deployment and security notes.

```sh
docker compose up --build -d
```

Open http://localhost:8080. AI grading and GitHub imports stay off until `.env` is filled in (copy `.env.example`). Stop with `docker compose down`.
