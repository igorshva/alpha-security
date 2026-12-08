# alpha-security

Answer Desk. Drafts answers to security questionnaires from a facts file. It refuses when a fact is missing, and a named person approves every answer before export.

This is a drafting aid with a human in charge. It gives no security guarantees. All company data in this repo is made up.

## Run it

Needs Node 22 or newer. No packages to install.

```bash
cp .env.example .env
```

Add your Claude API key to `.env`, then start the server.

```bash
npm start
```

Open http://127.0.0.1:3000

## Security basics

- The API key lives in `.env`, which git ignores. It never reaches the browser.
- The server listens on 127.0.0.1 only.
