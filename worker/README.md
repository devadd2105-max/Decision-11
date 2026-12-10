# Optional AI commentary proxy

Decision 11 is fully playable without this. Umpiring, scoring, the Laws and the report never depend on an AI model or any outside service.

This folder holds a small Cloudflare Worker. If you deploy it, the game can show one line of AI commentary after each ball. The API key stays in Cloudflare as a secret. It is never in the browser, the game's JavaScript or this repository.

## Deploy

1. Install Wrangler and sign in: `npm install -g wrangler`, then `wrangler login`.
2. In this folder, create `wrangler.toml`:
   ```toml
   name = "d11-commentary"
   main = "commentary-proxy.js"
   compatibility_date = "2026-12-01"
   ```
3. Store the key as a secret (Wrangler asks for it, so it is never typed into a file):
   `wrangler secret put MY_SECRET_API_KEY`
4. Deploy: `wrangler deploy`. Wrangler prints the Worker's URL.
5. In the game, open **Settings → AI commentary** and paste that URL (the URL only, never the key).

## Safety

- `ALLOWED_ORIGINS` in `commentary-proxy.js` limits callers to the GitHub Pages site. Add `http://localhost:8000` only while testing.
- For local testing, put the key in `.dev.vars` (`MY_SECRET_API_KEY=...`). `.dev.vars` and `.env` are in `.gitignore`.
- If a key is ever pasted into a chat, a commit or a public page, revoke it at once and create a new one.
- Prompts are capped at 600 characters and replies at about 25 words to keep usage within free limits.
